import assert from "node:assert/strict";
import * as THREE from "three";
import {
  animationProfileFor, appearanceForId, haircutForId, inheritedAppearanceForId,
  outfitForId, proportionsForAge, visualSignatureFor,
  type Appearance,
} from "../../../shared/life";
import {
  buildingDetailForId, crosswalkPositions, houseDetailForId, houseKitDetailForId,
  hydrantPositions, treeSpeciesForSpot,
} from "../../../shared/cityDetail";
import {
  auditClothingClearance, clearSharedGeometries, frameBudgetCheck,
  lodForDistance, sharedGeometryCount, trianglesForLod,
} from "../../../client/src/workers/parts";
import { createWorker } from "../../../client/src/workers/createWorker";
import {
  createBuildingFacade, createCrosswalk, createHydrant, createRoof,
  createSpeciesTree,
} from "../../../client/src/city/houseKit";
import { createWorld, tickWorld } from "./world";
import { MIN_PAIR_DISTANCE_M } from "../../../shared/navigation";

// Testes de aceitação da Fase E (PLANO-FINAL.md §8, v1.3.0): boneco
// articulado com roupa de verdade (sem clipping), kit combinatório com
// herança, identidade visual, casas/prédios com identidade, LOD e
// orçamento de performance. O teste longo (30 dias) re-audita a
// sobreposição em movimento com o boneco novo em cena (a separação é a
// da Fase B; aqui o que muda é o visual — o teste garante que nada
// regrediu).

// Proporções por idade: alturas e proporções diferentes, não só scale.y.
{
  const child = proportionsForAge(8);
  const teen = proportionsForAge(15);
  const adult = proportionsForAge(34);
  const elder = proportionsForAge(72);
  assert.ok(child.height < teen.height, "criança mais baixa que adolescente");
  assert.ok(teen.height < adult.height, "adolescente mais baixo que adulto");
  assert.ok(elder.height < adult.height, "idoso um pouco mais baixo que adulto");
  assert.ok(child.height >= 1.0 && child.height <= 1.35, "criança com altura realista");
  assert.ok(adult.height >= 1.55 && adult.height <= 1.9, "adulto com altura realista");
  // Cabeça proporcionalmente maior na criança.
  assert.ok(child.headRadius / child.height > adult.headRadius / adult.height,
    "criança tem cabeça proporcionalmente maior");
  assert.ok(child.legLength / child.height < adult.legLength / adult.height,
    "criança tem pernas proporcionalmente mais curtas");
  // Porte muda a largura do tronco, não a altura.
  assert.ok(proportionsForAge(34, "forte").torsoHalfWidth > proportionsForAge(34, "magro").torsoHalfWidth,
    "porte forte é mais largo que magro");
  assert.equal(proportionsForAge(34, "forte").height, proportionsForAge(34, "magro").height,
    "porte não muda a altura");
  // Cabelo: 60+ é grisalho; criança nunca é careca.
  assert.equal(haircutForId("resident-1", 70), "grisalho", "60+ tem cabelo grisalho");
  assert.notEqual(haircutForId("resident-1", 8), "careca", "criança não é careca");
  assert.equal(haircutForId("resident-1", 8), haircutForId("resident-1", 8), "corte é determinístico");
}

// Kit de roupa estendido: peças × cores × estampas × 3 qualidades.
{
  const outfit = outfitForId("resident-7", 0, { ageYears: 30, hasJob: true });
  assert.equal(outfit.style, "trabalho", "quem trabalha usa roupa de trabalho");
  assert.equal(outfit.topKind, "uniforme", "trabalho usa uniforme");
  assert.ok(["camiseta", "camisa", "vestido", "uniforme", "moletom"].includes(outfit.topKind), "peça de cima do kit");
  assert.ok(["calca", "shorts", "saia", "jeans"].includes(outfit.bottomKind), "peça de baixo do kit");
  assert.ok(["tenis", "sapato", "bota", "sandália"].includes(outfit.shoeKind), "sapato do kit");
  assert.ok(["nenhum", "jaqueta", "casaco", "colete"].includes(outfit.coat), "casaco do kit");
  assert.ok(["nenhum", "bone", "chapeu", "touca"].includes(outfit.hat), "chapéu do kit");
  assert.ok(["liso", "listras", "xadrez", "bolinhas"].includes(outfit.pattern), "estampa do kit");
  assert.equal(outfitForId("resident-7", 0, { ageYears: 30, hasJob: true }).topKind, outfit.topKind,
    "kit é determinístico por pessoa+geração");
  assert.equal(outfitForId("resident-7", 0, { ageYears: 10, hasJob: false }).style, "escolar",
    "6–17 anos usa roupa escolar");
  // O kit combina: 20 pessoas do kit inicial usam pelo menos 10
  // combinações diferentes de peça de cima/baixo.
  const world = createWorld(20261211);
  const combos = new Set(world.residents.map((r) => `${r.outfit.topKind}/${r.outfit.bottomKind}/${r.outfit.top}/${r.outfit.bottom}`));
  assert.ok(combos.size >= 10, `kit combina: ${combos.size} combinações de cima/baixo em 20 pessoas`);
}

// Herança de traços: filho herda pele/cabelo dos pais com variação.
{
  const mother: Appearance = { skinTone: 1, hairColor: 1, accessory: 0, heightScale: 1, haircut: "longo", build: "medio" };
  const father: Appearance = { skinTone: 3, hairColor: 4, accessory: 0, heightScale: 1, haircut: "curto", build: "forte" };
  const child = inheritedAppearanceForId("resident-99", 0, [mother, father]);
  assert.ok(child.skinTone >= 1 && child.skinTone <= 3, "pele do filho fica entre os pais ±1");
  assert.ok(child.hairColor >= 0 && child.hairColor <= 5, "cabelo do filho dentro da paleta");
  assert.ok(["medio", "forte"].includes(child.build), "porte do filho vem de um dos pais");
  assert.equal(
    inheritedAppearanceForId("resident-99", 0, [mother, father]).skinTone, child.skinTone,
    "herança é determinística para o mesmo filho",
  );
  assert.equal(
    inheritedAppearanceForId("resident-99", 0, []).skinTone, appearanceForId("resident-99").skinTone,
    "sem pais conhecidos, cai na aparência do id",
  );
}

// Teste de identidade (§8.5): 20 pessoas lado a lado, todas distinguíveis
// sem ler o nome — a assinatura visual é única para cada morador do kit.
{
  const world = createWorld(20261211);
  const signatures = world.residents.map((r) =>
    visualSignatureFor(r.appearance ?? appearanceForId(r.id), r.outfit, r.ageYears));
  assert.equal(new Set(signatures).size, 20, "20 moradores do kit têm 20 assinaturas visuais distintas");
}

// Teste de clipping (§8.5): peça × pose extrema, por amostragem de
// vértices — nenhuma malha de roupa intersecta malha de corpo.
{
  for (const age of [7, 15, 30, 70]) {
    for (const build of ["magro", "medio", "forte"] as const) {
      const violations = auditClothingClearance(age, build);
      assert.deepEqual(violations, [], `sem clipping aos ${age} anos, porte ${build}`);
    }
  }
  console.log(JSON.stringify({ phaseEClipping: { ages: [7, 15, 30, 70], pieces: 5, poses: 4, violations: 0, minClearanceM: 0.015 } }));
}

// Animação por idade e estado: criança anda mais rápido, carregar é mais
// lento com braços à frente, cansado cai os ombros.
{
  const child = animationProfileFor(8, "andar", 80);
  const adult = animationProfileFor(34, "andar", 80);
  const elder = animationProfileFor(72, "andar", 80);
  assert.ok(child.stepFrequency > adult.stepFrequency, "criança tem passo mais rápido");
  assert.ok(elder.stepFrequency < adult.stepFrequency, "idoso anda mais devagar");
  const carrying = animationProfileFor(34, "carregar", 80);
  assert.ok(carrying.stepFrequency < adult.stepFrequency, "carregar é mais lento");
  assert.ok(carrying.armForward > 0.9, "carregar leva os braços à frente");
  const tired = animationProfileFor(34, "andar", 20);
  assert.ok(tired.droop > 0.1, "cansado tem ombros caídos");
  assert.equal(animationProfileFor(34, "trabalhar", 80).gesture, "geral", "ajudante tem gesto geral");
  assert.equal(animationProfileFor(34, "trabalhar", 80, "pedreiro").gesture, "martelar", "pedreiro martela");
}

// Boneco articulado: cria, anima em todos os modos e compartilha geometria.
{
  clearSharedGeometries();
  const before = sharedGeometryCount();
  const workers = [];
  const world = createWorld(20261211);
  const buildStart = Date.now();
  for (const resident of world.residents) {
    const visual = createWorker(0xffcc80, "", resident.appearance ?? appearanceForId(resident.id), resident.outfit,
      { ageYears: resident.ageYears, profession: resident.profession });
    workers.push(visual);
  }
  const buildMs = Date.now() - buildStart;
  const afterFirst = sharedGeometryCount();
  assert.ok(afterFirst > before, "boneco usa geometrias compartilhadas");
  // Um segundo boneco idêntico não cria geometria nova.
  createWorker(0xffcc80, "", world.residents[0].appearance ?? appearanceForId(world.residents[0].id),
    world.residents[0].outfit, { ageYears: world.residents[0].ageYears, profession: world.residents[0].profession });
  assert.equal(sharedGeometryCount(), afterFirst, "geometria idêntica é reutilizada, não recriada");
  assert.ok(sharedGeometryCount() < 20 * 19, "geometrias compartilhadas: menos que 19 por boneco × 20");
  const animateStart = Date.now();
  for (const visual of workers) {
    for (const mode of ["parado", "andar", "carregar", "trabalhar", "cansado"] as const) {
      visual.setAnimationState(mode, { tired: mode === "cansado", profession: "pedreiro" });
      visual.animate(1000, mode === "andar" || mode === "carregar");
    }
    visual.setLod("silhouette");
    visual.animate(1000, false);
    visual.setLod("full");
    visual.setOutfitFull(world.residents[0].outfit);
    visual.setSenior(true);
    visual.setSenior(false);
    visual.setHappiness(42);
  }
  const animateMs = Date.now() - animateStart;
  console.log(JSON.stringify({
    phaseEWorkerPerf: {
      workers: workers.length, buildMs, animateMs,
      animateCalls: workers.length * 7,
      sharedGeometries: sharedGeometryCount(),
      trianglesFull: trianglesForLod("full"),
      trianglesSilhouette: trianglesForLod("silhouette"),
    },
  }));
  assert.ok(buildMs < 5000, `20 bonecos montados em ${buildMs} ms`);
}

// Casas/prédios com identidade: kit modular varia telhado/varanda/cerca/
// quintal; nenhuma casa do kit é clone da outra no conjunto.
{
  const kits = ["casa-1", "casa-2", "casa-3", "casa-4", "casa-5", "casa-6", "casa-7"].map((id) => {
    const detail = houseDetailForId(id);
    const kit = houseKitDetailForId(id);
    return `${kit.roofKind}|${kit.porchKind}|${kit.fenceKind}|${kit.yardKind}|${detail.wallColor}|${detail.roofColor}`;
  });
  assert.ok(new Set(kits).size >= 6, `casas do kit: ${new Set(kits).size}/7 combinações distintas`);
  const roofs = new Set(["casa-1", "casa-2", "casa-3", "casa-4", "casa-5", "casa-6", "casa-7"]
    .map((id) => houseKitDetailForId(id).roofKind));
  assert.ok(roofs.size >= 3, `telhados do kit cobrem ${roofs.size} tipos`);
  for (const id of ["usina", "padaria", "mercado", "escola"]) {
    const detail = buildingDetailForId(id, id);
    assert.ok(detail.floors >= 1, "prédio tem andares legíveis");
    assert.equal(detail.litUnits.length, detail.floors * 2, "uma janela acesa por unidade");
    assert.ok(detail.namePlate.length > 0, "prédio tem placa com nome");
  }
  // Rua com vida: hidrantes fora de footprint e faixas nos cruzamentos.
  assert.ok(hydrantPositions().length >= 3, "hidrantes por quarteirão");
  assert.ok(crosswalkPositions().length >= 4, "faixas de pedestre nos cruzamentos");
  assert.ok(["ipe", "jacaranda", "palmeira", "pinheiro", "redonda"].includes(treeSpeciesForSpot(0, 0)),
    "árvore por espécie");
}

// Kit de casa/prédio monta sem lançar: 4 telhados, 5 espécies, fachada.
{
  for (const kind of ["duas-aguas", "quatro-aguas", "plano", "mansarda"] as const) {
    const roof = createRoof(kind, 8, 10, 3.2, 0xc0392b);
    assert.ok(roof.children.length > 0, `telhado ${kind} monta`);
  }
  for (const species of ["ipe", "jacaranda", "palmeira", "pinheiro", "redonda"] as const) {
    assert.ok(createSpeciesTree(species).children.length > 0, `árvore ${species} monta`);
  }
  assert.ok(createHydrant().children.length > 0, "hidrante monta");
  assert.ok(createCrosswalk("x").children.length > 0, "faixa de pedestre monta");
  const facade = createBuildingFacade({
    width: 12, depth: 10, floors: 3, floorHeight: 3, color: 0xdfe8f5, name: "Prédio Teste",
    balconies: 2, litUnits: [true, false, true, false, true, false],
    hasWaterTank: true, hasAntenna: true,
    litWindowMaterial: new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84d }),
  });
  assert.ok(facade.children.length >= 10, "fachada de 3 andares monta com janelas/sacadas/placa");
}

// LOD e orçamento de performance (§8.4).
{
  assert.equal(lodForDistance(5, "alto"), "full", "perto: boneco completo");
  assert.equal(lodForDistance(40, "alto"), "silhouette", "média distância: silhueta + cor");
  assert.equal(lodForDistance(100, "alto"), "point", "longe: ponto agregado");
  assert.equal(lodForDistance(15, "baixo"), "silhouette", "qualidade baixa encurta o boneco completo");
  const budget200 = frameBudgetCheck(200, "alto");
  const budget500 = frameBudgetCheck(500, "baixo");
  assert.ok(budget200.withinBudget, `200 pessoas em qualidade alta cabem no orçamento (${budget200.triangles} triângulos)`);
  assert.ok(budget500.withinBudget, `500 pessoas em qualidade baixa cabem no orçamento (${budget500.triangles} triângulos)`);
  console.log(JSON.stringify({ phaseEFrameBudget: { budget200, budget500 } }));
}

// Sobreposição em movimento — 30 dias simulados, zero pares no mesmo
// ponto (critério §8.5; a separação é a da Fase B, re-auditada aqui).
{
  const world = createWorld(20261211);
  let minPair = Infinity;
  let minPairDetail = "";
  let maxTickMs = 0;
  for (let tick = 0; tick < 5760 * 30; tick += 1) {
    const started = Date.now();
    tickWorld(world);
    const tickMs = Date.now() - started;
    if (tickMs > maxTickMs) maxTickMs = tickMs;
    if (tick % 10 !== 0) continue;
    const outdoor = world.residents.filter((r) => r.alive && (r.location === "city" || r.location === "plaza"));
    for (let i = 0; i < outdoor.length; i += 1) {
      for (let j = i + 1; j < outdoor.length; j += 1) {
        const distance = Math.hypot(
          outdoor[i].position.x - outdoor[j].position.x,
          outdoor[i].position.z - outdoor[j].position.z,
        );
        if (distance < minPair) {
          minPair = distance;
          minPairDetail = `${outdoor[i].name} x ${outdoor[j].name} no tick ${world.tick}`;
        }
      }
    }
  }
  assert.ok(minPair >= MIN_PAIR_DISTANCE_M,
    `30 dias: menor distância foi ${minPair.toFixed(3)} m (${minPairDetail})`);
  console.log(JSON.stringify({
    phaseE30d: {
      minPairMeters: Math.round(minPair * 1000) / 1000,
      maxTickMs,
      day: world.day,
      alive: world.residents.filter((r) => r.alive).length,
    },
  }));
}

console.log("phase E test passed");
