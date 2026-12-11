import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createConnection } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check");
const pollMs = Number(process.env.CITY_UPDATE_INTERVAL_MS || 30_000);
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
let child;
let stopping = false;
let updating = false;

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    // No Windows, npm é um arquivo .cmd e o Node exige shell para executá-lo.
    shell: process.platform === "win32" && command.endsWith(".cmd"),
    stdio: options.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  })?.trim();
}

function git(args, options) {
  return run("git", args, options);
}

function currentBranch() {
  return git(["branch", "--show-current"]) || "main";
}

function assertGitRepository() {
  git(["rev-parse", "--is-inside-work-tree"]);
  git(["remote", "get-url", "origin"]);
}

function modifiedTrackedFiles() {
  // Saída com -z (NUL) e SEM trim: o trim comia o espaço inicial do status e a
  // primeira letra do primeiro arquivo (ex.: "ackage-lock.json"), travando o auto-update.
  const raw = execFileSync("git", ["status", "--porcelain", "-z", "--untracked-files=no"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const files = [];
  const entries = raw.split("\0").filter(Boolean);
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    // Formato -z: "XY <caminho>"; em renomeação vem um campo extra com a origem.
    files.push(entry.slice(3));
    if (entry[0] === "R" || entry[0] === "C") index += 1;
  }
  return files;
}

/** Porta ocupada? (checagem de instância única antes de subir Vite/servidor) */
function portInUse(port) {
  return new Promise((resolvePort) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const done = (value) => { socket.destroy(); resolvePort(value); };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(400, () => done(false));
  });
}

async function assertSingleInstance() {
  const busy = [];
  for (const port of [5173, 2567]) {
    if (await portInUse(port)) busy.push(port);
  }
  if (busy.length > 0) {
    console.error(
      `[cidade] a Cidade Menor já está rodando (porta(s) ocupada(s): ${busy.join(", ")}). ` +
      "Feche a janela/terminal anterior ou rode uma instância só de cada vez — nada foi iniciado de novo.",
    );
    process.exit(0);
  }
}

function workingTreeIsClean() {
  // npm pode reescrever o lockfile no Windows; isso não é edição do Isaac.
  return modifiedTrackedFiles().every((file) => file === "package-lock.json");
}

function installDependencies() {
  console.log("[cidade] instalando dependências…");
  const hasLockfile = existsSync(resolve(root, "package-lock.json"));
  run(npmCommand, [hasLockfile ? "ci" : "install"], { inherit: true });
}

function startCity() {
  if (child || stopping) return;
  console.log("[cidade] iniciando cliente + servidor em http://127.0.0.1:5173");
  child = spawn(npmCommand, ["run", "dev"], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    detached: process.platform !== "win32",
  });
  child.on("exit", (code, signal) => {
    child = undefined;
    if (!stopping && !updating) {
      console.log(`[cidade] processo encerrou (${signal || code}); reiniciando em 3s…`);
      setTimeout(startCity, 3000);
    }
  });
}

async function stopCity() {
  if (!child) return;
  const processToStop = child;
  child = undefined;
  await new Promise((resolveStop) => {
    let finished = false;
    const done = () => {
      if (!finished) {
        finished = true;
        resolveStop();
      }
    };
    processToStop.once("exit", done);
    try {
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/pid", String(processToStop.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        process.kill(-processToStop.pid, "SIGTERM");
      }
    } catch {
      try { processToStop.kill("SIGTERM"); } catch {}
    }
    setTimeout(done, 5000);
  });
}

function restartSupervisor() {
  console.log("[cidade] o atualizador mudou; reiniciando o supervisor…");
  const next = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
    cwd: root,
    stdio: "inherit",
    detached: false,
    env: { ...process.env, CITY_SUPERVISOR_RESTARTED: "1" },
  });
  next.on("exit", (code) => process.exit(code ?? 0));
}

async function checkForUpdates() {
  if (updating || stopping) return;
  updating = true;
  try {
    const branch = currentBranch();
    git(["fetch", "origin", branch]);
    const local = git(["rev-parse", "HEAD"]);
    const remote = git(["rev-parse", `origin/${branch}`]);
    if (local === remote) return;

    const behind = Number(git(["rev-list", "--count", `HEAD..origin/${branch}`]));
    const ahead = Number(git(["rev-list", "--count", `origin/${branch}..HEAD`]));
    if (behind === 0) return;
    if (ahead > 0) {
      console.log("[cidade] atualização ignorada: existem commits locais ainda não enviados.");
      return;
    }
    if (!workingTreeIsClean()) {
      console.log(`[cidade] atualização aguardando: arquivos modificados neste PC: ${modifiedTrackedFiles().join(", ")}`);
      return;
    }
    if (modifiedTrackedFiles().includes("package-lock.json")) {
      git(["restore", "package-lock.json"]);
    }

    const changedFiles = git(["diff", "--name-only", `HEAD..origin/${branch}`]).split("\n").filter(Boolean);
    console.log(`[cidade] atualização encontrada (${behind} commit(s)); baixando…`);
    await stopCity();
    git(["pull", "--ff-only", "origin", branch], { inherit: true });

    if (changedFiles.includes("package.json") || changedFiles.includes("package-lock.json")) {
      installDependencies();
    }
    if (changedFiles.includes("scripts/run-city.mjs")) {
      restartSupervisor();
      return;
    }
    console.log("[cidade] atualização aplicada; carregando código novo…");
    startCity();
  } catch (error) {
    console.error("[cidade] não consegui verificar/aplicar atualização:", error.message);
    if (!child && !stopping) startCity();
  } finally {
    updating = false;
  }
}

async function shutdown() {
  stopping = true;
  await stopCity();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

try {
  try {
    assertGitRepository();
  } catch {
    console.error("[cidade] rode isto dentro do clone do repositório Cidade-Menor.");
    process.exit(1);
  }
  const branch = currentBranch();
  console.log(`[cidade] repositório: ${git(["remote", "get-url", "origin"])} (${branch})`);
  if (checkOnly) {
    console.log(`[cidade] árvore limpa: ${workingTreeIsClean() ? "sim" : "não"}`);
    process.exit(0);
  }
  await assertSingleInstance();
  if (!existsSync(resolve(root, "node_modules"))) installDependencies();
  startCity();
  await checkForUpdates();
  setInterval(checkForUpdates, pollMs);
  console.log(`[cidade] verificando GitHub a cada ${Math.round(pollMs / 1000)}s. Ctrl+C para parar.`);
} catch (error) {
  console.error("[cidade] falha ao iniciar:", error.message);
  process.exit(1);
}
