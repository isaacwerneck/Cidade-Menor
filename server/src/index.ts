import { createServer } from "node:http";
import { createWorld, loadWorld, saveWorld, tickWorld } from "./simulation/world";
import type { WorldState } from "../../shared/types";

const port = 2567;
let world = loadWorld();

setInterval(() => {
  const steps = world.paused ? 0 : world.speed;
  for (let index = 0; index < steps; index += 1) tickWorld(world);
  if (world.tick % 80 === 0) saveWorld(world);
}, 250);

const server = createServer((request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  if (request.method === "GET" && request.url === "/api/world") {
    response.end(JSON.stringify(world));
    return;
  }
  if (request.method === "POST" && request.url === "/api/control") {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      try {
        const control = JSON.parse(body || "{}") as { action?: string; speed?: number; confirm?: boolean };
        if (control.action === "pause") world.paused = true;
        if (control.action === "resume") world.paused = false;
        if (control.action === "speed") world.speed = ([1, 2, 4, 6].includes(Number(control.speed)) ? Number(control.speed) : 1) as WorldState["speed"];
        // Reset (correção pós-revisão da Fase F): recriar o mundo apaga o
        // save — exige confirmação explícita (`{"action":"reset",
        // "confirm":true}`). Sem ela, rejeita com 400 e NÃO reseta.
        // Não há autenticação (servidor local, 127.0.0.1); a confirmação
        // existe para impedir reset acidental por um POST solto.
        if (control.action === "reset") {
          if (control.confirm !== true) {
            response.statusCode = 400;
            response.end(JSON.stringify({ error: "reset requires confirm: true" }));
            return;
          }
          world = createWorld();
        }
        saveWorld(world);
        response.end(JSON.stringify(world));
      } catch {
        response.statusCode = 400;
        response.end(JSON.stringify({ error: "invalid control" }));
      }
    });
    return;
  }
  response.statusCode = 404;
  response.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[server] mundo rodando em http://127.0.0.1:${port}`);
  console.log(`[server] dia ${world.day}, tick ${world.tick}`);
});
