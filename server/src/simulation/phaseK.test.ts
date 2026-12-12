import assert from "node:assert/strict";
import {
  buildingIdentityFor, crosswalkPositions, houseWearForCondition,
  plazaTreePositions, type BuildingFunction,
} from "../../../shared/cityDetail";
import {
  cloudShadowOpacityFor, puddleOpacityFor, windAmplitudeFor,
  type DayWeather,
} from "../../../shared/weather";
import { appearanceForId, silhouetteSignatureFor } from "../../../shared/life";
import {
  labelEligibleForView, labelHeightForView, MAX_VISIBLE_LABELS,
  selectVisibleLabels, type LabelKind,
} from "../../../client/src/ui/label";
import { auditClothingClearance } from "../../../client/src/workers/parts";
import { createWorld } from "./world";

// Testes de aceitação da Fase K (PLANO-HUD §6/§8, v1.9.0): gráficos da
// cidade e dos personagens. Regras puras que o cliente desenha —
// identidade de função, desgaste da casa, clima com presença, silhueta
// distinguível sem nome, orçamento de rótulos e clipping de roupa.

const weather = (kind: DayWeather["kind"], intensity: number): DayWeather =>
  ({ kind, intensity } as DayWeather);

// Identidade de função: cada prédio principal tem conjunto de peças
// próprio e não vazio — reconhecível pela forma, não só pela cor/nome.
{
  const functions: BuildingFunction[] = [
    "padaria", "mercado", "escola", "posto", "usina", "oficina",
    "fazenda", "mata", "pedreira", "hospital", "prefeitura",
    "faculdade", "templo", "delegacia", "bombeiros",
  ];
  const featureSets = new Set<string>();
  for (const fn of functions) {
    const identity = buildingIdentityFor(fn);
    assert.equal(identity.fn, fn, `${fn} resolve para a própria identidade`);
    assert.ok(identity.features.length >= 2,
      `${fn} tem pelo menos duas peças de identidade`);
    featureSets.add([...identity.features].sort().join(","));
  }
  assert.equal(featureSets.size, functions.length,
    "nenhuma função repete o conjunto de peças de outra");
  // Id desconhecido cai no genérico, nunca quebra.
  assert.equal(buildingIdentityFor("qualquer-coisa").fn, "generico");
}

// Desgaste da casa: condição 100 sem desgaste; pior condição, mais
// cinza/mancha, de forma monotônica e com teto (legível, não destruída).
{
  const nova = houseWearForCondition(100);
  assert.equal(nova.wallLerp, 0, "casa nova não acinzenta a parede");
  assert.equal(nova.roofLerp, 0, "casa nova não acinzenta o telhado");
  assert.equal(nova.stainOpacity, 0, "casa nova não tem mancha");
  let previous = nova;
  for (const condition of [85, 75, 65, 50, 35, 20, 0]) {
    const wear = houseWearForCondition(condition);
    assert.ok(wear.wallLerp >= previous.wallLerp, "parede acinzenta monotonicamente");
    assert.ok(wear.roofLerp >= previous.roofLerp, "telhado acinzenta monotonicamente");
    assert.ok(wear.stainOpacity >= previous.stainOpacity, "mancha cresce monotonicamente");
    previous = wear;
  }
  const pior = houseWearForCondition(0);
  assert.ok(pior.wallLerp > 0.55,
    "desgaste máximo passa da dessaturação antiga (0,55) — lê de longe");
  assert.ok(pior.wallLerp <= 0.85 && pior.roofLerp <= 0.7 && pior.stainOpacity <= 0.55,
    "desgaste tem teto: casa gasta, não casa destruída");
  assert.equal(houseWearForCondition(74).stainOpacity > 0, true,
    "mancha aparece abaixo de 75 de condição");
  assert.equal(houseWearForCondition(Number.NaN).amount, 0,
    "condição inválida trata como casa nova");
}

// Clima com presença: poça só na chuva; nuvem/vento com teto e leitura
// crescente conforme o tempo fecha — nunca escondendo informação.
{
  assert.equal(puddleOpacityFor(weather("clear", 1)), 0, "sem poça em dia limpo");
  assert.equal(puddleOpacityFor(weather("cloudy", 1)), 0, "sem poça só nublado");
  assert.equal(puddleOpacityFor(weather("fog", 1)), 0, "sem poça na neblina");
  assert.ok(puddleOpacityFor(weather("rain", 0.2)) > 0, "chuva fraca já tem poça");
  assert.ok(puddleOpacityFor(weather("rain", 1)) <= 0.75, "poça tem teto de opacidade");
  assert.ok(cloudShadowOpacityFor(weather("rain", 1))
    > cloudShadowOpacityFor(weather("cloudy", 1)),
    "sombra de nuvem mais presente na chuva que no nublado");
  assert.ok(cloudShadowOpacityFor(weather("cloudy", 1))
    > cloudShadowOpacityFor(weather("clear", 1)),
    "sombra de nuvem mais presente no nublado que no limpo");
  assert.ok(cloudShadowOpacityFor(weather("rain", 1)) <= 0.34,
    "sombra de nuvem nunca vira mancha que esconde a cidade");
  assert.ok(windAmplitudeFor(weather("rain", 1)) > windAmplitudeFor(weather("clear", 0)),
    "vento nas árvores mais forte na chuva");
  assert.ok(windAmplitudeFor(weather("rain", 1)) <= 0.08,
    "balanço das copas tem teto (não vira desenho animado)");
}

// Praça desenhada e faixas: árvores da praça fora da quadra/parquinho;
// faixas de pedestre nas frentes e cruzamentos da praça.
{
  const trees = plazaTreePositions();
  assert.equal(trees.length, 8, "praça tem oito árvores desenhadas");
  for (const tree of trees) {
    assert.ok(Math.abs(tree.x) <= 20 && Math.abs(tree.z) <= 15,
      "árvore da praça dentro da praça");
    const inCourt = Math.abs(tree.x + 11.5) < 7.5 && Math.abs(tree.z) < 5;
    const inPlayground = Math.abs(tree.x - 11.5) < 6.5 && Math.abs(tree.z) < 5;
    assert.ok(!inCourt && !inPlayground,
      "árvore da praça fora da quadra e do parquinho");
  }
  const crosswalks = crosswalkPositions();
  assert.ok(crosswalks.length >= 8, "faixas nos cruzamentos e frentes principais");
}

// Silhueta do bairro: os 20 moradores do kit são distinguíveis sem
// nome (porte/altura, cabelo, cor de cima e de baixo, chapéu).
{
  const world = createWorld(20261211);
  assert.equal(world.residents.length, 20, "kit inicial tem 20 moradores");
  const signatures = world.residents.map((resident) => silhouetteSignatureFor(
    resident.appearance ?? appearanceForId(resident.id),
    resident.outfit,
    resident.ageYears,
  ));
  assert.equal(new Set(signatures).size, 20,
    "20 silhuetas distintas no nível bairro, sem depender do nome");
}

// Rótulos com orçamento: teto de visíveis, prioridade do selecionado,
// pessoa só quando habilitada e elegibilidade por nível de leitura.
{
  const entries: Array<{ kind: LabelKind; enabled: boolean }> = [
    ...Array.from({ length: 30 }, () => ({ kind: "predio" as LabelKind, enabled: true })),
    { kind: "pessoa", enabled: true },
    { kind: "alerta", enabled: true },
    { kind: "pessoa", enabled: false },
  ];
  const visible = selectVisibleLabels(entries, 40);
  assert.equal(visible.size, MAX_VISIBLE_LABELS, "orçamento corta no teto");
  assert.ok(visible.has(30), "selecionado tem prioridade máxima");
  assert.ok(visible.has(31), "alerta entra antes de prédio comum");
  assert.ok(!visible.has(32), "pessoa não selecionada não entra no orçamento");
  assert.equal(labelEligibleForView("fila", 40, true), false,
    "fila não aparece no nível bairro");
  assert.equal(labelEligibleForView("fila", 18, true), true,
    "fila aparece no nível rua");
  assert.equal(labelEligibleForView("obra", 96, true), false,
    "obra não aparece no nível cidade");
  assert.equal(labelEligibleForView("predio", 96, true), true,
    "prédio é elegível em qualquer nível (sujeito ao orçamento)");
  assert.equal(labelEligibleForView("predio", 18, false), false,
    "camada de nomes desligada esconde tudo");
  // Escala compensando o zoom: cresce com a vista até o teto, com piso.
  assert.ok(labelHeightForView(40, 0.82) > labelHeightForView(18, 0.82),
    "rótulo compensa o zoom para leitura constante");
  assert.equal(labelHeightForView(400, 0.82), 3.4, "altura do rótulo tem teto");
  assert.equal(labelHeightForView(2, 0.82), 0.34, "altura do rótulo tem piso");
  assert.ok(labelHeightForView(40, 0.48) < labelHeightForView(40, 0.82),
    "pessoa selecionada tem rótulo menor que prédio");
}

// Clipping de roupa continua verde depois do alargamento visual da
// Fase K (camisa/manga/calça mais largas = mais folga, nunca menos).
{
  for (const age of [7, 14, 30, 55, 75]) {
    for (const build of ["magro", "medio", "forte"] as const) {
      const violations = auditClothingClearance(age, build);
      assert.deepEqual(violations, [],
        `sem clipping aos ${age} anos, porte ${build}`);
    }
  }
}

console.log("phaseK: identidade, desgaste, clima, silhueta, rótulos e clipping ok");
