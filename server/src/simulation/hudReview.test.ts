import assert from "node:assert/strict";
import {
  ATLAS_CELLS_PER_PAGE, ATLAS_COLS, ATLAS_ROWS, LabelAtlasAllocator,
} from "../../../client/src/ui/label";
import { classifyEvent, severityForEvent } from "../../../client/src/ui/events";
import { sparklineDomain, sparklineSvg } from "../../../client/src/ui/series";
import { decisionFor } from "../../../client/src/ui/inspector";
import { buildWorldIndex } from "../../../client/src/ui/worldIndex";
import { MAX_VIEW_SIZE, MIN_VIEW_SIZE, zoomLevelForViewSize } from "../../../shared/terrain";
import { findPath, isRouteWalkable, isWalkablePoint } from "../../../shared/navigation";
import { createWorld, migrateWorld } from "./world";

// Testes da revisão independente pós-Fase L (v2.0.0, pré-publicação):
// cada achado corrigido ganha uma amostra executável aqui.

// --- Atlas de rótulos: matemática inteira, >60 textos, nunca reusa ---
{
  assert.equal(ATLAS_COLS, 4, "atlas: 4 colunas inteiras");
  assert.equal(ATLAS_ROWS, 10, "atlas: 10 linhas inteiras (não 10,666)");
  assert.equal(ATLAS_CELLS_PER_PAGE, 40, "atlas: 40 células por página");
  const allocator = new LabelAtlasAllocator();
  const seen = new Set<string>();
  for (let index = 0; index < 75; index += 1) {
    const cell = allocator.allocate(`texto-único-${index}`);
    assert.equal(cell.created, true, `texto ${index} ganha célula nova`);
    assert.ok(Number.isInteger(cell.col) && Number.isInteger(cell.row),
      "coluna/linha sempre inteiras");
    const key = `${cell.page}:${cell.col}:${cell.row}`;
    assert.ok(!seen.has(key), `célula ${key} nunca é reusada por outro texto`);
    seen.add(key);
  }
  assert.equal(allocator.size, 75);
  assert.equal(allocator.pageCount, 2, "75 textos = 2 páginas (40+35)");
  const again = allocator.allocate("texto-único-0");
  assert.equal(again.created, false, "mesmo texto reusa a própria célula");
  assert.equal(again.index, 0);
  const fortyFirst = allocator.allocate("texto-único-40");
  assert.equal(fortyFirst.page, 1, "41º texto abre a página 2, não sobrescreve a 1");
}

// --- Classificação de eventos: formatos reais de log da simulação ---
{
  const samples: Array<[string, string]> = [
    ["Usina vendeu 2 energia para a cidade por R$ 26.", "economia"],
    ["Mercado vendeu 5 comida para a cidade por R$ 35.", "economia"],
    ["Pedreira vendeu 2 pedra para a cidade por R$ 22.", "economia"],
    ["Oficina comprou 2 energia de Usina por R$ 26 (R$ 13/un).", "economia"],
    ["Otavio entregou 5 comida na Mercado.", "economia"],
    ["Mercado importou 10 comida de fora por R$ 90.", "economia"],
    ["Chegaram 10 comida importadas de fora.", "economia"],
    ["Sofia comprou roupa nova (R$ 45).", "economia"],
    ["Padaria sem comida — a Fazenda tem 2, mas ninguém transportou", "escassez"],
    ["Fazenda sem estoque — ninguém trouxe comida de lá", "escassez"],
    ["Padaria parada — falta comida (Padaria sem comida — a Fazenda tem 2, mas ninguém transportou).", "escassez"],
    ["Prateleira vazia: Padaria sem pão para vender.", "escassez"],
    ["Iris desistiu da fila — prateleira vazia.", "escassez"],
    ["Padaria voltou a produzir — comida reposto.", "escassez"],
    // Moradia não pode virar economia só porque tem "vendeu/comprou".
    ["Ana vendeu a casa 3 por R$ 9000 (taxa R$ 450) e recebeu R$ 8550 — segue morando de aluguel.", "moradia"],
    ["Bruno comprou a casa 2 por R$ 8000 — casa própria, sem aluguel.", "moradia"],
    ["Nasceu Helena, filho(a) de Ana e Bruno.", "nascimento"],
    ["Carlos morreu aos 82 anos (velhice).", "morte"],
    ["Obra parada: casa 5 — sem madeira.", "obra"],
    ["Dora passou na prova e foi contratado(a) pela Oficina.", "trabalho"],
    ["Eva se matriculou na faculdade (engenharia).", "estudo"],
    ["Marco da cidade: 30 moradores vivendo na cidade.", "cidade"],
  ];
  for (const [message, expected] of samples) {
    assert.equal(classifyEvent(message), expected, `"${message}" → ${expected}`);
  }
  assert.equal(
    severityForEvent("Padaria sem comida — a Fazenda tem 2, mas ninguém transportou"),
    "alerta", "causa de escassez é alerta");
}

// --- Nível de leitura: teto, piso e fronteiras ---
{
  assert.equal(zoomLevelForViewSize(MAX_VIEW_SIZE).id, "cidade",
    "teto absoluto (340) é cidade, não pessoa");
  assert.equal(zoomLevelForViewSize(340).id, "cidade");
  assert.equal(zoomLevelForViewSize(314).id, "cidade");
  assert.equal(zoomLevelForViewSize(1000).id, "cidade", "acima do teto clampado = cidade");
  assert.equal(zoomLevelForViewSize(60).id, "cidade", "piso da cidade incluso");
  assert.equal(zoomLevelForViewSize(59.9).id, "bairro");
  assert.equal(zoomLevelForViewSize(25).id, "bairro");
  assert.equal(zoomLevelForViewSize(24.9).id, "rua");
  assert.equal(zoomLevelForViewSize(10).id, "rua");
  assert.equal(zoomLevelForViewSize(9.9).id, "pessoa");
  assert.equal(zoomLevelForViewSize(MIN_VIEW_SIZE).id, "pessoa", "piso absoluto = pessoa");
  assert.equal(zoomLevelForViewSize(0).id, "pessoa");
}

// --- Sparkline: escala mínima + rótulo min–max ---
{
  const domain = sparklineDomain([60, 61, 62]);
  assert.ok(domain.max - domain.min >= 12,
    `variação 60–62 não ocupa o gráfico inteiro (domínio ${domain.min}–${domain.max})`);
  const wide = sparklineDomain([10, 90]);
  assert.equal(wide.max - wide.min, 80, "variação grande mantém a escala real");
  const svg = sparklineSvg([60, 62]);
  assert.ok(svg.includes("60–62"), "sparkline rotula min–max da série");
  assert.ok(svg.includes("<line"), "sparkline tem eixo de base");
}

// --- Save pausado continua pausado na migração ---
{
  const world = createWorld(20261211);
  const rawPaused = JSON.parse(JSON.stringify({ ...world, paused: true })) as unknown;
  assert.equal(migrateWorld(rawPaused)?.paused, true,
    "restart não despausa o mundo do observador");
  const rawRunning = JSON.parse(JSON.stringify({ ...world, paused: false })) as unknown;
  assert.equal(migrateWorld(rawRunning)?.paused, false);
}

// --- Segmento exato: corte de canto do cruzamento não é caminho ---
{
  // Entalhe fora de caminho entre Rua do Comércio (x=26) e Rua da
  // Praça Sul (z=21): corredor de 5,5 m → x>31,5 e z<15,5 é fora.
  assert.equal(isWalkablePoint(31.58, 15.46), false, "entalhe do canto não é caminhável");
  assert.equal(
    isRouteWalkable({ x: 26, z: 10 }, [{ x: 38, z: 21 }]), false,
    "diagonal cortando o entalhe é recusada (amostragem antiga aceitava)");
  assert.equal(
    isRouteWalkable({ x: 26, z: 10 }, [{ x: 26, z: 21 }, { x: 40, z: 21 }]), true,
    "rota pelos corredores continua válida");
  const route = findPath({ x: 26, z: 8 }, { x: 48, z: 21 });
  assert.ok(route.length > 0, "rota ao redor do canto existe");
  assert.ok(isRouteWalkable({ x: 26, z: 8 }, route),
    "rota suavizada ao redor do canto é caminhável ponto a ponto");
  for (const point of route) {
    assert.ok(isWalkablePoint(point.x, point.z),
      `waypoint (${point.x},${point.z}) caminhável`);
  }
}

// --- Decisão explicada: sem presumir loja, hora formatada ---
{
  const world = createWorld(20261211);
  const index = buildWorldIndex(world);
  const resident = world.residents.find((entry) => entry.alive)!;
  resident.thought = "desistiu da fila — prateleira vazia";
  resident.queueBuildingId = undefined;
  const decision = decisionFor(world, index, resident);
  assert.ok(!decision.explanation.includes("Padaria"),
    `prateleira vazia sem fila não afirma Padaria: ${decision.explanation}`);
  assert.ok(decision.explanation.includes("A loja"),
    "frase neutra quando a loja é desconhecida");
  resident.thought = "dormindo";
  resident.state = "sleeping";
  resident.personality.wakeHour = 6.5833333;
  const sleeping = decisionFor(world, index, resident);
  assert.ok(sleeping.explanation.includes("6h35"),
    `hora de acordar formatada, não float cru: ${sleeping.explanation}`);
  assert.ok(!sleeping.explanation.includes("6.583"), "sem float cru na explicação");
}

console.log("hud review test passed");
