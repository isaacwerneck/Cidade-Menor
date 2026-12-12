# Cidade Menor — Relatório do modelo final

Relatório por fase do recomeço do zero (docs/PLANO-FINAL.md). O mundo v0.x era
protótipo de teste; o modelo final recomeça com save v1, escala única
1u = 1 m e kit inicial de 20 pessoas. Versão do documento: Fases A–F
(v1.4.0) — cobre até a Fase F. Decisão final de numeração (correção
pós-revisão): **1.2.0 nunca existiu** — a Fase E subiu primeiro (1.3.0),
a Fase D manteve 1.3.0 (não baixada) e a Fase F é 1.4.0; o `package.json`
está em 1.4.0 (ver nota de versionamento na seção da Fase D).

---

## Fase A — Fundação técnica do modelo final (v0.66.0)

**Data:** 2026-12-11. **Versão:** 0.66.0 (base técnica; o 1.0.0 chega na
Fase B). **Save:** v1 — saves v3–v44 não migram (são saves de teste; o Isaac
autorizou descartar o mundo; `data/` estava vazio, sem arquivo para apagar
ou arquivar).

### O que entrou

1. **Escala única (§2.4):** 1 unidade = 1 m na cidade (`METERS_PER_UNIT = 1`
   em `shared/terrain.ts`); a conversão antiga (1u = 100 m) foi removida do
   código da cidade. A grade da ilha/mapa-múndi fica separada em quilômetros
   (`MACRO_METERS_PER_UNIT = 100`, 36×26 km). Zoom reescalado para metros:
   prédio 4–8, rua 8–20, bairro 20–50, cidade 50–120, ilha 120–200,
   arquipélago 200–260 m de largura visível. O cliente desenha a cidade em
   metros (laje "terreno" de 400×300 m) e o HUD mostra "(1 unidade = 1 m)".
2. **Novo layout em grade de ruas (`shared/layout.ts` reescrito):** 12 ruas
   nomeadas (norte–sul: Palmeiras, Ipês, Matriz, Comércio, Acácias,
   Jacarandás; leste–oeste: Norte, Flores, Praça Norte, Praça Sul, Sul,
   Hortênsias), 7 casas de 14×20 m (footprint 8×10 m) com número e frente
   para a Rua da Praça Norte/Sul, 10 edifícios do kit (usina, padaria,
   mercado, escola de 1 sala, posto de saúde, oficina, fazenda, mata,
   pedreira e praça), 6 lotes vazios como reserva para a Fase D e 3 sítios
   de recurso fora do núcleo. Lote é dado: `Lot { id, street, number, x, z,
   w, d, use }`. `lotsOverlap()` vazio; `doorForLot`/`factoryDoor` com a
   porta real de cada lote, inclusive os sítios de recurso (1 m fora da
   borda voltada ao centro).
3. **Novo gerador de mundo (`createWorld` reescrito):** gera só o kit inicial
   (§3) a partir da seed. 20 pessoas em 7 famílias, 17 trabalhadores + 3
   crianças, cada pessoa com no máximo 2–3 habilidades e escolaridade
   coerente com a profissão. Família↔casa, nomes e dinheiro variam por seed
   (shuffle com RNG com seed); dinheiro por família R$ 300–600, crianças
   R$ 25 cada. Escola com 1 sala só (correção do §3.2: 17 postos para 17
   trabalhadores, nenhum posto vago). Matrícula automática no superior
   travada (a faculdade só chega na Fase D).
4. **Save v1:** `WorldState.version = 1`; `migrateWorld` só aceita v1
   (valida residentes/fábricas/procedural/seed); save rejeitado vai para
   `data/world-v<versão>-backup.json` e o servidor avisa e cria mundo novo.
5. **Docs:** `docs/REQUISITOS.md` (RF-01/RF-23/RF-25 reescritos para o
   modelo final), `docs/BACKLOG.md` (novo quadro do modelo final no topo;
   o quadro v0.x fica como histórico), `docs/MUNDO-E-ESCALA.md` (escala
   única e grade de ruas) e este relatório.

### Composição das famílias (proposta desta fase — pendente de confirmação do Isaac)

O plano §11.2 deixava a composição em aberto. Definida nesta fase:

- F1 (4): pedreiro M 34, padeira F 32, escolar F 9, escolar M 7.
- F2 (3): operador usina M 29, atendente padaria F 27, criança pequena F 4.
- F3 (3): professor M 41, enfermeira F 38, vendedor mercado M 19.
- F4 (3): médico M 45, cozinheira F 43, estoquista mercado M 21.
- F5 (3): operador usina M 36, lenhadora F 33, lenhador M 18.
- F6 (2): fazendeiro M 52, artesã F 49.
- F7 (2): pedreiro M 38, operadora usina F 35 (casal sem filhos).

Todos os casais têm filhos em casa (F3/F4/F5 com filhos adultos). Elenco
confere exatamente com a tabela do plano §3.1 (3 na usina, 2 na padaria,
1 professor, 2 escolares, médico + enfermeira, vendedor + estoquista,
2 pedreiros, 2 lenhadores/extratores, fazendeiro, cozinheiro, artesão,
1 criança pequena — a padaria soma 3 contando o cozinheiro, linha separada
da tabela).

### Arquivos alterados/criados

- **Shared:** `shared/terrain.ts` (escala única + camada macro),
  `shared/types.ts` (save v1, `ItemId` com madeira/pedra/comida/pao,
  `SkillId`, `Lot`, `Street`, `ResourceSite`, `StarterKit`, `skills` no
  residente), `shared/layout.ts` (reescrito — grade de ruas, lotes, kit),
  `shared/procedural.ts` (reescrito — recursos em metros),
  `shared/navigation.ts` (custo por rua, raio 12),
  `shared/cityDetail.ts` (guarita ao lado da porta, vegetação em metros,
  postes/bancos/lixeiras/quadra/parquinho/placas na grade; `pierLayout`
  removido), `shared/mapLayers.ts` (zonas por lote, 13 azulejos de preço,
  10 lugares de foco, transporte com as 12 ruas), `shared/boat.ts`
  (âncora do píer em (220, −100), nordeste, fora da grade),
  `shared/secondCity.ts` (pesos de demanda do kit),
  `shared/trade.ts` (preços-base do kit).
- **Servidor:** `server/src/factories/factories.ts` (reescrito — receitas do
  kit, 9 fábricas, 17 postos), `server/src/economy/market.ts` (preços,
  produtores, reserva e restock do mercado do kit),
  `server/src/agents/residents.ts` (`createResidents` do kit, 5 km/h,
  múltiplos waypoints por tick, sem faculdade),
  `server/src/simulation/world.ts` (`createWorld` do kit, `migrateWorld`
  v1, `advanceConstruction` como no-op documentado).
- **Cliente:** `client/src/city/createCity.ts` (fábricas com tamanho real
  do lote e rotação por `facing`, sítios de recurso, casas 8×10 m, 12 ruas
  com calçadas/faixa/rótulo, praça 40×30 m com fonte; sem faculdade,
  píer, prédios, vilas ou condomínios), `client/src/main.ts` (sem
  faculdade, lotes livres dos vazios, HUD "(1 unidade = 1 m)").
- **Testes:** `server/src/simulation/world.test.ts` (seção de aceitação da
  Fase A + 29 blocos de migração/cadeia/construção/comércio reescritos),
  `settlementWorks.test.ts`, `settlementServices.test.ts`,
  `settlementFounding.test.ts`, `factoryReputation.test.ts`,
  `specializationTransition.test.ts`, `balanceSweep.test.ts` (fábricas do
  kit, contagens 20/26, comércio do kit).
- **Docs:** `docs/REQUISITOS.md`, `docs/BACKLOG.md`,
  `docs/MUNDO-E-ESCALA.md`, `docs/RELATORIO-MODELO-FINAL.md` (este arquivo).
- **Versão:** `package.json` 0.65.0 → 0.66.0.

### Testes executados e resultados

- `npm run typecheck`: **0 erros**.
- `npm test`: **10/10 arquivos passam** — simulation, settlement works,
  specialization transition, settlement services, settlement festival,
  settlement road, settlement festival bonus, balance sweep, factory
  reputation, settlement founding.
- `npm run build`: **passa** (aviso pré-existente de chunk > 500 kB).
- **Testes de aceitação da Fase A** (`world.test.ts`, seção própria):
  `createWorld(seed)` gera 20 residentes, 7 famílias (distinct `homeId`),
  7 casas, 9 fábricas, 10 edifícios do kit (`STARTER_KIT.buildings`),
  zero faculdade/hospital/prefeitura; 17 adultos + 3 crianças; ≤3
  habilidades por pessoa; 17 empregados; mesma seed → mesmo kit (nomes,
  casas, empregos, skills); `lotsOverlap()` vazio; toda casa com a porta
  na calçada (`isOnSidewalk`); 6 lotes vazios; `migrateWorld` de save v1
  retorna version 1; saves v3–v44 rejeitados (null).
- **Servidor real:** `GET /api/world` responde `version: 1` (HTTP 200); o
  save v1 persiste em `data/world.json` (version 1, seed 20261211, 20
  residentes) e **carrega após reiniciar** — verificado pelo tick: antes do
  save tick 112, após o reinício o servidor responde tick 112 (não 0),
  mesmo seed e mesmo mundo.
- **Varredura de balanceamento** (`balanceSweep.test.ts`):
  - Variante A (driver diário, 2 anos, 5 seeds): 25 vivos, 8 nascimentos,
    0 mortes, 17 empregados / 0 desempregados, 7 casas, sem povoado
    (ocupação ~57% fica abaixo dos 85% que disparam a pressão), sem
    viagens de comércio, sem violação de invariante.
  - Variante B (povoado fundado, 800 dias, 2 seeds): 25 viagens de barco,
    594 unidades exportadas, receita R$ 67.661 (seed 20261211); povoado com
    16 moradores, tesouraria R$ 40, 0 obras; sem violação de invariante.
  - Variante C (30 dias por ticks): dinheiro dos moradores de R$ 3.540
    para R$ 25.953, fábricas com produção e vendas > 0, aluguel sem atraso,
    sem violação de invariante.
- **Reputação de fábrica** (kit): equipe nota 90 sobe +3 no dia 1º (usina
  50 → 53); faixa cruza para excelente (oficina 69 → 72, 1 evento);
  prova com reputação 90 aprova nota 57 na escola (dia 7) e com reputação
  50 reprova a mesma nota (limiar 60); técnico da usina troca para a
  escola (reputação 90) e não para o posto (50).
- **Comércio (integração com o kit):** industrial, usina com 20 de energia:
  exporta 14 × R$ 11 = R$ 154 − R$ 15 de tarifa = **receita R$ 139**;
  turística, oficina com 20 gadgets: exporta 14 × R$ 150 = R$ 2.100 −
  R$ 210 = **receita R$ 1.890**.

### Bugs reais corrigidos nesta fase

- `factoryDoor` caía no fallback `{x, z+1}` para os sítios de recurso
  (fazenda/mata/pedreira), colocando a porta **dentro** do sítio. Agora a
  porta fica 1 m fora da borda voltada ao centro: fazenda (140, 129), mata
  (−140, −129), pedreira (140, −129).
- `factoryGatehousePosition` colocava a guarita **dentro** do sítio de
  recurso. Agora fica ao lado da porta do sítio (`factoryDoor` + 2,9 m em x).

### Limitações honestas

- **Reforma de casas não funciona no kit:** sem fundição/componentes, o
  material (metal/componentes) não existe — as casas decaem até o piso 10
  e ficam; o invariante de condição [10, 100] se mantém. O fluxo completo
  só existe com fábricas injetadas no teste. Material de reforma é tema da
  economia da Fase C.
- **Comércio entre cidades não parte na economia viva do kit:** o mercado
  local vende a energia da usina até o nível "keep 4" e os gadgets da
  oficina até "keep 1", abaixo da reserva de comércio (6) — o barco só
  parte com excedente manual. Questão de calibragem para a Fase C: alinhar
  a reserva de comércio com o "keep" do mercado para os itens exportáveis.
- **Obras do povoado não começam no kit:** a tesouraria do povoado só
  recebe o imposto (R$ 15/morador/mês) e os serviços a drenam antes dos
  R$ 150 do poço — sem a perna de importação (nenhuma fábrica do kit
  consome minério/carvão), não há receita de comércio para as obras.
  Também é tema da Fase C.
- **Escola/posto são "fábricas" com receita vazia** no motor econômico
  atual (a economia real é Fase C); os salários saem do caixa inicial e
  podem atrasar quando o caixa zerar — comportamento previsto no plano
  §3.3 ("se não venderem, atrasam — e isso aparece"), mas sem
  financiamento público ainda.
- **Variação por seed na Fase A:** família↔casa, nomes, dinheiro,
  personalidades. A posição das casas na rua é fixa nesta fase; a variação
  de posição de casas/quarteirão do §3.4 fica para depois.
- **Zoom "ilha"/"arquipélago"** agora cobre a cidade e o entorno (até
  260 m); o mapa-múndi em km é camada futura.
- `advanceSecondCity`/`advanceTrade` estão **desligados de verdade** no
  modelo final (correção pós-revisão): `SECOND_CITY_ENABLED = false` em
  `shared/secondCity.ts` (PLANO-FINAL §2.2/§13) e o `advanceDay` não chama
  nenhum dos 7 avanços do povoado — antes, o relatório afirmava que
  estavam dormentes, mas as chamadas rodavam em todo `advanceDay`. O
  código continua inteiro e testado (as funções são chamadas diretamente
  nos testes; a varredura liga a flag só na variante B). O píer/barco não
  tem representação visual na cidade nesta fase. A âncora do barco
  (220, −100) é placeholder até o porto existir.
- O povoado funda como **agrícola** na seed padrão (a vocação inicial vem
  do terreno, `specializationForIsland`); o catálogo agrícola compra
  gadgets, não energia — por isso a variante B do balanceamento semeia
  móveis na oficina para exercitar o barco.

### Pendente para a próxima fase (Fase B) — concluída; ver seção abaixo

- Ruas/calçadas como dados no A* (sem atalho por dentro de lote); colisão
  pessoa–pessoa; entrar/sair pela porta; pontos de espera e encontro.
- Conferência visual do Isaac antes da próxima fase (regra do plano §12).
- Decisões do Isaac pendentes (§11): composição das famílias (proposta
  acima), tamanho do mapa, escala 1u = 1 m e recomeço em 1.0.0/save v1 —
  a Fase A prosseguiu com as propostas do plano, aguardando a confirmação
  dele; se ele ajustar algum número, a Fase A é revisitada.
- Calibragem do comércio (reserva × "keep" do mercado) e material de
  reforma ficam para a Fase C, junto com a economia visível.

---

## Fase E — Personagens, roupas e cidade bonita (v1.3.0)

**Data:** 2026-12-11. **Versão:** 1.3.0 (plano §10: a Fase E é 1.3.0 mesmo
sendo entregue antes da Fase D, que será 1.2.0 — a numeração do plano foi
mantida como instruído; quando a Fase D chegar, a versão voltará para
1.2.0 e depois avançará — registrar a volta no relatório da Fase D).
**Save:** v1 — sem migração destrutiva: o campo novo `appearance` é
opcional e preenchido na migração (`migrateWorld`) para saves v1 da
Fase A/B sem ele. **Paralelo:** a Fase C estava sendo implementada ao
mesmo tempo por outro agente nos arquivos de economia
(`shared/economy.ts`, `server/src/economy/`, `server/src/factories/`,
`shared/balance.ts`); esta fase não tocou nesses arquivos.

### O que entrou

1. **Novo boneco articulado (`client/src/workers/createWorker.ts`
   reescrito, `client/src/workers/parts.ts` novo):** esqueleto com pivôs
   nos ombros, cotovelos, quadris e joelhos; tronco, cabeça, braços
   (superior + antebraço + mão) e pernas (coxa + canela + pé) como
   segmentos separados. O braço nasce **fora** do tronco (ombro =
   meia-largura + raio + 5 mm) e a perna nasce no quadril — nada
   embutido no tronco como antes.
2. **Proporções por idade (`proportionsForAge` em `shared/life.ts`):**
   criança 1,15 m (cabeça proporcionalmente maior, pernas mais curtas),
   adolescente 1,55 m, adulto 1,72 m, idoso 1,64 m (ombro 3 cm mais
   baixo, curvado); porte magro/médio/forte alarga/estreita o tronco em
   ±15% sem mudar a altura. Não é só `scale.y`.
3. **Roupa como camada, não tinta:** cada peça é malha própria, 1,5 cm
   maior que o corpo e deslocada para fora (`CLOTHING_OFFSET_M = 0,015
   m`), com costura e bainha na camisa; calça por segmento (coxa e
   canela); sapato é volume no pé com o topo 5 mm abaixo do tornozelo;
   casaco é camada extra com offset dobrado. A regra de ouro é
   verificada por amostragem de vértices (`auditClothingClearance` em
   `parts.ts`): 5 peças × 4 poses extremas × 4 idades × 3 portes, zero
   violações, folga mínima 0,015 m.
4. **Cabelo como capacete:** meia-esfera por corte (curto, médio, longo
   com painel traseiro, coque, careca, grisalho aos 60+) que veste o
   crânio por fora (raio +2 cm, centro 5 mm acima); chapéu/boné/touca
   como acessórios com encaixe medido sobre o cabelo, nunca no mesmo
   centro da cabeça; óculos como armação fora da pele.
5. **Kit combinatório estendido (`outfitForId`):** peças (cima: camiseta/
   camisa/vestido/uniforme/moletom; baixo: calça/shorts/saia/jeans;
   sapato: tênis/sapato/bota/sandália) × 8/8/6 cores × estampa
   (liso/listras/xadrez/bolinhas) × casaco (nenhum/jaqueta/casaco/colete)
   × chapéu (nenhum/boné/chapéu/touca) × 3 qualidades. Trabalho usa
   uniforme, escolar usa camiseta+calça, festa pode usar vestido/saia.
   O kit inicial combina ≥10 combinações de cima/baixo em 20 pessoas.
6. **Herança de traços:** `inheritedAppearanceForId` — o bebê herda pele
   e cabelo dos pais com variação ±1 e porte de um dos pais; a aparência
   passou a ser campo persistente do morador (`Resident.appearance`,
   opcional; kit e migrante ganham a derivada do id; nascimento usa a
   herança). O cliente usa `resident.appearance ?? appearanceForId(id)`.
7. **Animação por idade e estado (`animationProfileFor` + `setAnimationState`):**
   andar (criança passo curto e rápido, 2,6 passos/s; idoso 1,4),
   carregar (mais lento, braços à frente, detectado pelo pensamento
   "voltando com N item"), trabalhar (gesto por profissão: pedreiro
   martela, especialista ensina, técnico opera), cansado (energia < 30:
   ombros caídos, passo curto), parado respira. Sem boneco rígido
   deslizando. O `main.ts` liga o modo ao estado da simulação a cada
   frame e mostra o kit (peças/casaco/chapéu/estampa) na ficha da pessoa.
8. **Casas modulares (`client/src/city/houseKit.ts` novo,
   `houseKitDetailForId` em `shared/cityDetail.ts`):** telhado em 4 tipos
   (duas águas, quatro águas, plano, mansarda), varanda em 4 estilos,
   cerca em 4 (madeira/branca/viva/nenhuma), quintal em 4 (grama/flores/
   horta/pedras), por paleta. As 7 casas do kit têm ≥6 combinações
   distintas (telhado+varanda+cerca+quintal+parede+telhado) e os telhados
   cobrem ≥3 tipos — nenhuma é clone da outra.
9. **Prédio com cara de prédio (`buildingDetailForId`,
   `createBuildingFacade`):** andares legíveis (faixa por andar), sacadas,
   janelas acesas à noite por unidade, placa com nome na fachada, caixa
   d'água e antena. Os edifícios do kit ganham placa, caixa d'água e
   antena; a fachada de 3 andares está pronta para os prédios da Fase D.
10. **Rua com vida:** hidrantes por quarteirão, faixas de pedestre nos
    cruzamentos da grade, árvores por espécie (ipê florido amarelo,
    jacarandá roxo, palmeira, pinheiro, redonda — com pétalas no chão
    para ipê/jacarandá), além do que já existia (postes, bancos,
    lixeiras, placas, parquinho, quadra, fonte).
11. **Performance (§8.4):** geometria compartilhada por peça
    (`sharedGeometry` em `parts.ts` — 20 bonecos do kit usam 34
    geometrias distintas, e um segundo boneco idêntico não cria nenhuma
    nova); LOD por distância/qualidade (`lodForDistance`: perto boneco
    completo, média silhueta + cor, longe ponto agregado; qualidade
    baixa encurta os limites); sombras e vegetação por qualidade já
    existiam e continuam valendo. Orçamento por triângulos: 200 pessoas
    em qualidade alta = 354.720 triângulos (dentro do teto de 2 M);
    500 em qualidade baixa = 487.400 (dentro do teto de 1,2 M).

### Arquivos alterados/criados

- **Shared:** `shared/life.ts` (`proportionsForAge`, `ageGroupForAge`,
  `haircutForId`, `inheritedAppearanceForId`, `Appearance` com corte e
  porte, `Outfit` com peças/casaco/chapéu/estampa, `animationProfileFor`,
  `workGestureForProfession`, `visualSignatureFor`),
  `shared/types.ts` (`Resident.appearance?`, campo novo opcional),
  `shared/cityDetail.ts` (`houseKitDetailForId`, `buildingDetailForId`,
  `treeSpeciesForSpot`, `hydrantPositions`, `crosswalkPositions`).
- **Cliente:** `client/src/workers/createWorker.ts` (reescrito — rig
  articulado, roupa como camada, cabelo-capacete, animação por estado,
  LOD), `client/src/workers/parts.ts` (novo — kit, auditoria de clipping,
  geometria compartilhada, LOD, orçamento),
  `client/src/city/houseKit.ts` (novo — telhados, varanda, cerca,
  quintal, árvore por espécie, hidrante, faixa, fachada de prédio),
  `client/src/city/createCity.ts` (casas montadas com o kit, árvores por
  espécie, hidrantes, faixas, placa/caixa d'água/antena nas fábricas),
  `client/src/main.ts` (boneco com idade/profissão, `setOutfitFull`,
  animação por estado/pensamento, LOD por distância, kit na ficha).
- **Servidor:** `server/src/agents/residents.ts` (aparência do kit),
  `server/src/simulation/world.ts` (aparência do bebê herdada, do
  migrante, preenchimento na migração),
  `server/src/simulation/phaseE.test.ts` (novo — testes de aceitação).
- **Docs:** `docs/REQUISITOS.md` (RF-28/RF-29/RF-31/RF-32/RNF-01),
  `docs/BACKLOG.md` (Fase E marcada), este relatório.
- **Versão:** `package.json` 1.0.0 → **1.3.0**; script `test` inclui
  `phaseE.test.ts` (12 arquivos).

### Testes executados e resultados

- `npm run typecheck`: **0 erros** (ao fim da fase; durante a fase, o
  typecheck chegou a acusar 2 erros em arquivos da Fase C em edição
  paralela — `Factory` sem import em `residents.ts` e `cut` possivelmente
  indefinido em `factories.ts` — que sumiram quando o outro agente
  terminou aquele trecho; não eram desta fase).
- `npm run build`: **passa** (aviso pré-existente de chunk > 500 kB).
- **Testes de aceitação da Fase E** (`phaseE.test.ts`, novos):
  - Clipping: 5 peças × 4 poses × 4 idades × 3 portes = **0 violações**,
    folga mínima **0,015 m**.
  - Identidade: **20/20 assinaturas visuais distintas** no kit.
  - Kit: ≥10 combinações de cima/baixo em 20 pessoas; herança
    determinística, pele do filho entre os pais ±1.
  - Boneco: 20 bonecos montados em **25 ms**, 140 chamadas de `animate`
    em **2 ms** (só matemática de pose, sem renderização), **34
    geometrias compartilhadas** para 20 bonecos.
  - Orçamento: 200 pessoas/alta = **354.720 triângulos** (dentro);
    500/baixa = **487.400** (dentro).
  - Sobreposição em movimento (30 dias, 172.800 ticks): menor distância
    **0,785 m** (mínimo 0,7 m); tick mais lento **84 ms**; 20/20 vivos
    no dia 31.
- **Servidor real:** `GET /api/world` HTTP 200, `version: 1`, seed
  20261211, 20 residentes; save v1 persiste (tick 160 após a verificação).
- **Suíte completa (`npm test`, 12 arquivos): NÃO passou inteira nesta
  sessão — 3 arquivos falham por mudanças da Fase C em andamento no
  mesmo momento (não desta fase, arquivos que esta fase não tocou):
  - `world.test.ts:4018` — o barco de comércio agora parte em 8 dias
    (a Fase C calibrou reserva × "keep" do mercado; o teste da Fase A
    esperava 0 viagens).
  - `settlementServices.test.ts:231` — a Fase C reservou o custo da
    próxima obra antes dos serviços (`advanceSecondCityServices`, com
    comentário "Calibragem da Fase C"); com R$ 180 e reserva de R$ 150
    do poço, a festa de R$ 170 não cabe mais.
  - `balanceSweep.test.ts` — preço dinâmico do pão R$ 12 sobre base
    R$ 9 (+33%, acima do teto de ±30% da Fase C).
  - Passam: `phaseE`, `phaseB` (30 dias: menor distância 0,782 m,
    0 dentro de footprint, tick mais lento 72 ms), `settlementWorks`,
    `specializationTransition`, `settlementFestival`,
    `settlementFestivalBonus`, `settlementRoad`, `factoryReputation`,
    `settlementFounding`. A coordenadora deve re-rodar a suíte quando a
    Fase C fechar — os 3 testes acima são dela, não desta fase.

### Limitações honestas

- **Performance medida, não achada — parcialmente.** O que foi medido
  localmente: montagem (25 ms/20 bonecos), animação (2 ms/140 poses),
  tick do servidor (máx. 84 ms em 30 dias) e triângulos do modelo de
  orçamento. **Não foi medido o tempo de frame em navegador no PC de
  referência (GTX 1650):** não há navegador/GPU confiável nesta sessão,
  então o critério "≥ 50 fps em qualidade alta com 200 pessoas" **não
  está verificado** — o modelo de triângulos diz que cabe (354 mil de
  2 M), mas o Isaac precisa conferir no PC dele. Declarado como
  pendente, não como passado.
- **Conferência visual por screenshot não feita:** o teste de clipping é
  por amostragem de vértices (automatizado, passou); a conferência
  visual do Isaac (ele aproxima até a rua e reconhece cada morador)
  segue pendente — regra do plano §12.
- **Chapéu do kit:** o tipo de chapéu é fixo por pessoa (determinístico);
  trocar de geração só liga/desliga o grupo — trocar o tipo exigiria
  reconstruir o chapéu, fora desta fase.
- **Cabelo longo/coque:** o painel traseiro e o coque são volumes
  simples; não há física de cabelo.
- **Prédio de vários andares:** a fachada existe e monta, mas nenhum
  prédio de 2+ andares existe no kit — só aparece com a Fase D.
- **Dia/noite e clima** já existiam (temas, janelas acesas, chuva) e
  ganharam só as janelas por unidade; nada novo de clima nesta fase.
- **Versão 1.3.0 antes da 1.2.0:** conforme o plano §10 e a instrução
  da tarefa; a Fase D (1.2.0) precisará registrar a volta da versão.
- **Push:** NÃO feito (instrução da tarefa — push final único pela
  coordenadora no fim de todas as fases). Item goal_205ece661fdb segue
  fechado; registro apenas no checkpoint.

### Pendente para a próxima fase (Fase D)

- Medição de frame real no PC do Isaac (≥ 50 fps, 200 pessoas, qualidade
  alta) e conferência visual dele antes da próxima fase (regra §12).
- Decisões do Isaac pendentes (§11): composição das famílias, tamanho do
  mapa, escala 1u = 1 m e recomeço em 1.0.0/save v1 — a Fase E prosseguiu
  com as propostas do plano, aguardando a confirmação dele.
- Os 3 testes da Fase C acima precisam voltar a passar quando a Fase C
  fechar (a coordenadora re-roda a suíte).

## Fase D — Crescimento por demanda (versão mantida: 1.3.0)

**Data:** 2026-12-11. **Versão:** **1.3.0 — mantida, não baixada para
1.2.0.** A seção da Fase E acima previa que a versão voltaria para 1.2.0
quando a Fase D chegasse; a tarefa desta fase determinou o contrário
(plano §10: a Fase E foi entregue antes da D, a 1.4.0 é da Fase F) — o
`package.json` segue em **1.3.0** e a coordenadora resolve a numeração
final no push único. **Save:** v1 — sem migração destrutiva: o campo
novo `growth` é obrigatório no estado, mas `migrateWorld` preenche o
estado inicial para saves v1 sem ele (e descarta `growth` inválido sem
rejeitar o save).

### O que entrou

1. **Demanda que vira projeto (`shared/housing.ts`, `advanceConstruction`
   em `server/src/simulation/world.ts`):** a necessidade é registrada
   todo dia e aparece no HUD — moradia (casal/solteiro elegível para sair
   da casa dos pais sem casa com vaga; nascimento bloqueado por casa
   cheia), segunda sala da escola (alunos > salas × 12), segundo
   professor (alunos > professores × 12), hospital (doentes com saúde
   < 45 acima dos 2 leitos do posto, ou população ≥ 40), prefeitura
   (população ≥ 50), faculdade (≥ 1 professor elegível e ≥ 1 aluno
   elegível desempregado), templo (≥ 8 adultos com ≥ R$ 100 e população
   ≥ 25), delegacia (≥ 1 ocorrência — morte registrada) e bombeiros
   (≥ 2 ocorrências). Deduplicação por chave enquanto a demanda estiver
   "aguardando" ou "em-obra"; prédio único não se re-registra depois de
   entregue. Invariante de 90 dias: `housingNeedSince` (chave → dia da
   primeira necessidade) e `housingNeedsWithoutDemand` — nenhuma família
   fica sem casa por mais de 90 dias sem demanda registrada.
2. **Obra por etapas com material e pedreiro de verdade (`PROJECT_SPECS`
   em `shared/housing.ts`):** Fundação → paredes → telhado → acabamento.
   Casa 12 madeira/8 pedra, 9 dias, R$ 401; sala-escola 7/4, 5 dias,
   R$ 221; faculdade 20/20, 15 dias, R$ 735; hospital 25/25, 19 dias;
   prefeitura 30/30, 20 dias; templo 15/15, 12 dias; delegacia 15/15,
   12 dias; bombeiros 18/18, 14 dias. Material comprado no início de
   cada etapa, do estoque do produtor (mata/pedreira), pago ao
   preço-base pelo patrocinador (família que precisa da casa; prédio
   público: família mais rica, se puder pagar o custo total — senão a
   demanda espera "aguardando financiamento"); sem estoque, a obra para
   com motivo ("falta madeira"/"falta pedra"), sem consumir parcial.
   Mão de obra R$ 25/dia, paga ao pedreiro (adulto com `alvenaria`,
   preferindo pedreiro formal, depois desempregado, depois menor
   salário — mesmo critério da reforma); sem pedreiro ou sem dinheiro,
   a obra para com o motivo registrado no projeto e no HUD, e o log só
   registra quando o motivo muda. Um pedreiro por projeto por vez, com
   rotina visível no canteiro (estado `"building"`, na calçada ao lado
   da porta do lote). O registro da casa nasce na encomenda com
   progresso 0 (não decai, não cobra aluguel, não se compra) e vira 100
   na entrega; o andaime fica visível enquanto a obra não entrega.
3. **Novos lotes pela grade de ruas (`shared/layout.ts`):** a cidade
   cresce ocupando os 6 lotes vazios reservados; quando enchem,
   `openNewBlock()` abre até 6 lotes novos nas bandas z = −87,5 / −36,5 /
   36,5 / 87,5, de frente para ruas que já existem — rua e calçada antes
   da primeira casa, por construção. O mapa **não** cresce para fora do
   núcleo 400×300 m (a grade A* é fixa e `isWalkablePoint` rejeita
   |x|>200). O lote vazio é renomeado para o id da construção na
   encomenda (casa-8, casa-9…; prédio de serviço usa o id do tipo) e
   `rebuildNavigationGrid()` (`shared/navigation.ts`) recalcula a grade
   A* quando o uso de um lote muda — sem isso o A* não enxergaria as
   casas novas.
4. **Escola que cresce:** `SCHOOL_ROOM_CAPACITY = 12` alunos por sala;
   capacidade de frequência = min(salas, professores) × 12. A segunda
   sala é uma obra (entrega adiciona máquina à fábrica `escola`). A
   fila bloqueia a entrada na escola lotada (frente espera com o
   pensamento "turma lotada — esperando vaga") e `arrive()` também
   checa a capacidade. O mercado de trabalho passou a exigir habilidade
   na contratação — escola → `ensino`, posto/hospital → `saude` (só na
   contratação, sem demitir quem já trabalha; o kit já tem as
   habilidades).
5. **Faculdade com blindagem (`shared/life.ts`):** 5 matérias —
   matemática, língua, ciências, história, técnica/ofício. Professor =
   adulto com habilidade `ensino` + faculdade concluída
   (`higherDays >= 1460`); `assignCollegeSubjects` dá um professor por
   matéria, sem repetir professor nem matéria; matéria sem professor
   **não abre** e o HUD mostra "aguardando professor de X" — nunca se
   inventa professor. A faculdade precisa de prédio: o projeto é
   encomendado quando há ≥ 1 professor e ≥ 1 aluno elegível; as
   matérias só abrem depois da entrega. O professor da escola do kit
   pode dar aula à tarde (escola 8–12h, faculdade 13–17h, sem conflito).
   Matrícula: 18–24 anos com médio concluído, na matéria aberta com
   menos alunos; frequência conta `higherDays` 1×/dia; formatura exige
   `higherDays >= 1460` **e** matéria aberta — se a matéria fechou, o
   aluno espera (registrado uma vez, sem spam). A faculdade é prédio +
   estado em `growth.college` (não é `Factory` com máquinas — o mercado
   contrataria especialistas sem habilidade de ensino para os postos).
   Trava do dia 1: a demanda de faculdade exige aluno elegível
   **desempregado** — os 3 jovens do kit são todos empregados, então o
   kit fresco não dispara demanda no dia 1.
6. **Novos serviços por demanda:** hospital, prefeitura, templo,
   delegacia e bombeiros são `Factory` reais (máquinas + profissão
   exigida — hospital técnico, prefeitura técnico, resto ajudante) e
   entram no mapa como prédios; templo/delegacia/bombeiros são cascas
   mínimas (prédio + postos) — rituais, patrulhas e resposta a
   emergências ficam para depois da 1.4.0 (plano §13). Prefeitura como
   prédio e serviço básico; eleição e política ficam para depois da
   1.4.0.
7. **Catálogo maior de profissões (`shared/life.ts`):** `professionFor`
   **não foi reescrito** — ele deriva só o nível (ajudante/operador/
   técnico/especialista/pedreiro), que move mercado de trabalho, provas
   e salários; reescrever o retorno quebraria `PROFESSION_TIERS`,
   `examThresholdFor`, os multiplicadores e todos os testes do mercado.
   O catálogo maior vive como camada aditiva `namedProfessionFor`
   (ofício pela habilidade principal + escolaridade), usada para vagas
   que exigem o ofício e para o HUD: professor, médico, enfermeiro,
   fazendeiro, lenhador, padeiro, vendedor, cozinheiro, artesão,
   engenheiro, contador — cada um com habilidade + escolaridade
   exigidas (ex.: médico: `saude` + médio concluído + faculdade;
   enfermeiro: `saude` + concluído + técnico; professor: `ensino` +
   concluído).
8. **Cliente (`client/src/city/createCity.ts`,
   `client/src/main.ts`):** `applyGrowthBuildings(scene, world)`,
   chamado a cada `syncWorld` — casa nova nasce na cena na encomenda
   (via `createHouse`, com andaime pelo progresso da obra) e prédio de
   serviço na entrega (via `createFactory`, com cor por tipo); o grupo
   é criado só uma vez, sem recriar a cena. HUD com seção
   "Crescimento": famílias aguardando moradia, demandas, obras (etapa +
   motivo de parada), escola (salas/alunos/esperando), faculdade por
   matéria ("aguardando professor de X") e novos serviços. A linha
   "Faculdade/técnico: ainda não existe no kit inicial — chega na Fase
   D" foi substituída por essa seção.

### Arquivos alterados/criados

- **Shared:** `shared/life.ts` (escola que cresce, faculdade blindada,
  catálogo de profissões nomeadas; `professionFor` intacto),
  `shared/housing.ts` (`ProjectKind`/`ProjectStage`/`ConstructionProject`/
  `HousingDemand`/`GrowthState`/`ServiceBuilding`/`CollegeState`,
  `PROJECT_SPECS`, `pickProjectBuilder`, `growthSummaryFor`),
  `shared/types.ts` (`Resident.higherSubject?`, `WorldState.growth`,
  `DestinationKind` += `"college"`), `shared/layout.ts`
  (`openNewBlock`, `freeBlockSlots`, `nextEmptyLotForProject`,
  `renameLotForConstruction`), `shared/navigation.ts`
  (`rebuildNavigationGrid`), `shared/balance.ts` (resumo e violações
  de crescimento: obra acima da especificação, material pago negativo,
  etapa fora de 0–4, tipo desconhecido, demanda "em-obra" sem projeto).
- **Servidor:** `server/src/simulation/world.ts` (`advanceConstruction`
  reescrito, `advanceDay` com faculdade — matrícula/frequência/
  formatura, `refreshCollegeTeachers` diário, `killResident` registra
  ocorrência, `advanceJobMarket` com filtro de habilidade),
  `server/src/agents/residents.ts` (canteiro generalizado, rotina da
  faculdade 13–17h, capacidade da escola na fila e na chegada,
  `"college"` fora do cheque de falta), `server/src/factories/
  factories.ts` (`factorySkillRequirements`, `createServiceFactory`,
  requisitos de hospital/prefeitura/templo/delegacia/bombeiros),
  `server/src/simulation/phaseD.test.ts` (novo — testes de aceitação).
- **Cliente:** `client/src/city/createCity.ts`
  (`applyGrowthBuildings`), `client/src/main.ts` (seção "Crescimento"
  no HUD, chamada em `syncWorld`).
- **Testes existentes atualizados** (mudança de comportamento legítima,
  como a Fase C fez com o teste do barco): `world.test.ts` (candidatos
  do mercado ganham `ensino`; asserções de layout viram invariantes —
  testes anteriores já encomendam casas no estado global de lotes),
  `balanceSweep.test.ts` (variante A: casas 7 → 7–13), `factoryReputation.test.ts`
  (candidata da escola ganha `ensino`; técnico ganha `ensino`/`saude`).
- **Docs:** este relatório, `docs/REQUISITOS.md` (RF-07/RF-08/RF-09/
  RF-10/RF-11/RF-15/RF-16), `docs/BACKLOG.md` (Fase D marcada).
- **Versão:** `package.json` segue em **1.3.0**; script `test` inclui
  `phaseD.test.ts` (14 arquivos).

### Testes executados e resultados

- `npm run typecheck`: **0 erros** (ao fim da fase; durante a fase, 2
  erros corrigidos: import de `WorldState` no cliente e `Set` de ids de
  casas do kit com tipo literal).
- `npm run build`: **passa** (aviso pré-existente de chunk > 500 kB).
- **Testes de aceitação da Fase D** (`phaseD.test.ts`, novo, 12 seções):
  - Profissões nomeadas (puro): ofício pela habilidade principal +
    escolaridade; `namedProfessionFor` devolve `null` sem ofício.
  - Faculdade 4/5 (puro): `assignCollegeSubjects` abre 4 matérias e
    `collegeWaitingLabel("tecnica")` = "aguardando professor de
    técnica/ofício".
  - Projetos (puro): `projectCostFor("casa") === 401`,
    `projectCostFor("faculdade") === 735`; progressos 0/33/100 por
    etapa.
  - Casal novo sem casa (integração): demanda registrada → obra
    encomendada → casa entregue com material e pedreiro → o casal se
    muda.
  - Obra parada sem material (integração): sem pedra, a obra para com
    "falta pedra" (sem repetir o log) e retoma quando o estoque volta.
  - Faculdade 4/5 (integração): prédio entregue, 4 matérias abertas,
    técnica fechada; aluna matriculada em matéria aberta; aluno de
    técnica em `graduationWaits` sem se formar; formando de matéria
    aberta se forma (registro + evento).
  - Segunda sala da escola (integração): 13 alunos → sala entregue,
    demanda de professor aguardando.
  - **Varredura 2 anos × 5 seeds** (driver diário, seção 10): todas as
    5 seeds — **25 vivos, 7 casas, 0 demandas, 0 projetos, 0 violações,
    0 famílias sem casa há +90 dias sem demanda** após 730 dias.
    Leitura honesta: o driver diário não gera renda por ticks, então as
    famílias não juntam dinheiro para obras e as crianças nascidas na
    simulação ainda são pequenas aos 730 dias — nenhuma necessidade de
    moradia surge nesse horizonte; o crescimento por demanda é exercido
    nas seções de integração 6–9, não na varredura.
  - 10 dias por ticks (57.600 ticks, seção 11) e expansão da grade
    (seção 12, quarteirão novo aberto): passam.
- **Suíte completa (`npm test`, 14 arquivos): PASSA — 14/14** (exit 0,
  ~172 s). Números da `balanceSweep` nesta corrida: variante A (5 seeds
  × 730d) — 25 vivos, 8 nascimentos, 0 mortes, 17 empregados, 7 casas,
  dinheiro dos moradores R$ 75, faculdade 2 matérias abertas, 0
  formandos; variante B (800d) — 14 vivos, 12–13 migrantes, 25 viagens,
  receita R$ ~67,7 mil, povoado 12–16 mor., 3–4 obras, 4 obras ativas e
  5 demandas aguardando no resumo de crescimento (seed 20261211);
  variante C (30d por ticks) — 20 vivos, 3 nascimentos, moradores
  R$ 22.743, fábricas R$ 119.466, 1 escassez ativa, faculdade 2
  matérias abertas.
- **Servidor real:** `GET /api/world` HTTP 200, `version: 1`, dia 1,
  20 residentes, 7 casas, 9 fábricas, `growth` presente (0 demandas, 0
  projetos, 0 prédios, faculdade sem professores no dia 1 — o kit
  fresco não dispara demanda, como desenhado).

### Limitações honestas

- **Varredura de 2 anos não exercita o crescimento por demanda:** ver a
  leitura honesta acima — o driver diário não gera renda, então nenhuma
  obra é encomendada em 730 dias nas 5 seeds. O critério "população
  cresce sem explodir" é verificado nas seções de integração (casal,
  sala, faculdade, quarteirão) e na variante B da varredura de
  balanceamento (povoado cresce com obras ativas), não na varredura da
  seção 10.
- **Marcadores de obras/alertas não cobrem casas novas:** `allHouseLots()`
  é estático; lotes vazios novos não ganham marcador de baldio.
- **`lots` é estado global de módulo, não por mundo:** `openNewBlock`
  muta o array global; dois mundos no mesmo processo compartilham os
  lotes abertos (os ids de casa/prédio são desambiguados por mundo, mas
  a contagem de lotes não é por mundo). Os testes contornam com
  processos separados por arquivo e asserções de invariante.
- **Templo/delegacia/bombeiros são cascas mínimas:** prédio + postos;
  rituais, patrulhas e resposta a emergências ficam para depois da
  1.4.0.
- **Conferência visual por screenshot não feita:** não há navegador/GPU
  confiável nesta sessão — o cliente desenha os prédios novos
  (`applyGrowthBuildings` + seção "Crescimento" no HUD), mas a
  conferência visual do Isaac segue pendente (regra do plano §12).
- **Versão 1.3.0 mantida:** diverge da previsão da Fase E (volta para
  1.2.0); a coordenadora resolve a numeração no push único.
- **Push:** NÃO feito (instrução da tarefa — push final único pela
  coordenadora no fim de todas as fases). Item goal_205ece661fdb segue
  fechado; registro apenas no checkpoint.

### Pendente para a próxima fase (Fase F)

- Calibragem da demanda externa de gadgets (a oficina acumula R$ 100 mil+
  em 30 dias — achado da Fase C, não corrigido aqui) e financiamento
  público para escola/posto.
- Rituais do templo, patrulhas da delegacia e resposta a emergências
  (prédios mínimos entregues aqui).
- Medição de frame real no PC do Isaac (≥ 50 fps, 200 pessoas, qualidade
  alta) e conferência visual dele antes da próxima fase (regra §12).
- Decisões do Isaac pendentes (§11): composição das famílias, tamanho do
  mapa, escala 1u = 1 m, recomeço em 1.0.0/save v1, matérias da faculdade
  e limiar da prefeitura (~50 moradores) — a Fase D prosseguiu com as
  propostas do plano, aguardando a confirmação dele; se ele ajustar algum
  número, as fases são revisitadas.

## Fase B — Ruas, colisão e entrar/sair de verdade (v1.0.0)

**Data:** 2026-12-11. **Versão:** 1.0.0 (modelo final; plano §10). **Save:** v1
— sem migração (o save da Fase A carrega na Fase B: os campos novos ganham
padrões coerentes — ver "Compatibilidade" abaixo).

### O que entrou

1. **Ruas e calçadas como dados, não desenho (§5.1):** `shared/navigation.ts`
   reescrito — A* em grade de 0,5 m sobre os 400×300 m (800×600 = 480 mil
   células, pré-computada uma vez no carregamento do módulo). Caminhável:
   corredor de rua, calçada, praça e vão de porta (1,6 m ao redor de cada
   porta, para ligar as portas dos sítios de recurso, que ficam 0,5 m fora
   do corredor). Bloqueado: miolo de qualquer lote (construído ou vazio),
   sítio de recurso e fonte da praça. Custo por metro: calçada 0,6, rua 0,85,
   caminho da praça 0,7, grama da praça 0,9, vão de porta 1,0 (diagonal ×√2).
   O A* usa arrays tipados com carimbo de geração (sem Map/Set por consulta)
   e heap com desempate pela heurística; a suavização amostra a grade
   pré-computada a cada 0,25 m. Resultado: rota usina ~3 ms, fazenda ~1 ms,
   padaria curta ~0,1 ms por chamada (antes, ~15 ms).
2. **Colisão pessoa–pessoa (§5.2):** cada pessoa tem `collisionRadius`
   (criança <12 anos: 0,35 m; adolescente <18: 0,38 m; adulto: 0,40–0,45 m,
   determinístico por id). A cada tick, `applySeparation` aplica repulsão
   suave (`separateBodies`, `MIN_SEPARATION_M` = 0,8 m de alvo): os dois
   corpos dividem o empurrão; quem está na fila (âncora) não se move e o
   outro assume o empurrão todo; empurrão que cairia fora do caminho é
   recusado e o outro lado assume. Coincidência exata (dois corpos no mesmo
   ponto, ex. na porta) usa direção determinística por ângulo dourado.
   Saída do laço só quando todos os pares estão a ≥ 0,8 m — sair a 0,7 m
   deixava pares "no limite" que o movimento fechava abaixo de 0,7 m no
   tick seguinte (bug encontrado nas corridas de 30 dias).
3. **Entrar e sair de verdade (§5.3):** cada edifício tem porta e ponto de
   entrada; chegar ao trabalho/escola/casa = andar até a porta, atravessar
   e mudar `location` para dentro (`insideId` diz qual edifício; `location`
   "factory"/"home"/"school" é dentro, "city"/"plaza" é fora). Ao entrar,
   a posição vira um ponto interior (`machineSlot` no trabalho/loja/escola;
   `homeInteriorSlot` — um canto da casa por morador — em casa). Sair é o
   inverso: posição na porta do edifício e `location "city"`. Não existe
   mais "estar na fábrica" no meio da rua. O pedreiro em obra fica com
   `location "city"`: o canteiro é na calçada, fora de casa (mudança
   registrada no teste de rotina do pedreiro).
4. **Filas de verdade (§5.4):** `queueSlotsFor` marca as vagas no chão da
   calçada — mercado 4 vagas, padaria 3 (0,9 m entre elas), escola 4 (3 m).
   A fila anda por vaga, não por índice de array (`advanceQueues` reescrito
   por mapa de vagas): a da frente entra quando a porta está livre (ninguém
   a 1,2 m da porta); as demais avançam uma vaga por tick quando a vaga da
   frente está livre. Na loja, a paciência é de 60 min simulados (240 ticks)
   e a compra custa R$ 5 fixos (preço dinâmico por oferta/demanda é Fase C).
   Na escola não há paciência — o aluno espera até entrar.
5. **Pontos de espera e encontro (§5.4):** praça com caminhos internos em
   cruz de 2 m (`plazaPaths`, desenhados como passeio claro); ponto de
   ônibus já existia (RF-31) e segue desenhado sem ônibus, como manda o
   plano §13. Filas do mercado, da padaria e da escola com discos âmbar no
   chão e rótulo "Fila" (camada `detalhe`); tapete de porta em cada porta
   (lote + sítio de recurso).
6. **Mapa maior, lotes vazios como baldio (§5.5):** núcleo continua 400×300 m
   com os 6 lotes vazios reservados para o crescimento — desenhados como
   terreno baldio (laje de grama seca + mato esparso), não como buraco no
   mapa. O miolo dos lotes vazios é bloqueado para o A* (reserva, não atalho).
7. **Cliente — entrar/sair com fade:** `main.ts` mostra na cidade só quem
   está fora (`city`/`plaza`); estudantes agora somem dentro da escola como
   os operários. Ao cruzar a porta, o boneco faz fade de ~400 ms (escala
   1→0 ao entrar, 0→1 ao sair) e some no fim do fade para dentro. Seguir e
   pontos agregados usam a mesma regra de "fora".

### Arquivos alterados/criados

- `shared/types.ts` — `Resident` ganha `insideId`, `collisionRadius`,
  `queueBuildingId`, `queueSlot`; `ResidentState` ganha `"waiting" |
  "shopping"`; `DestinationKind` ganha `"shop"`.
- `shared/layout.ts` — `homeInteriorSlot`, `lotBuildingFootprints`,
  `isInsideLotBuilding`, `isInsideLot`, `allDoors`, `queueSlotsFor`,
  `plazaPaths`, `isOnPlazaPath`.
- `shared/navigation.ts` — reescrito: grade 0,5 m, A* com arrays tipados,
  `isWalkablePoint`, `isRouteWalkable`, `collisionRadiusFor`,
  `separateBodies`, `MIN_PAIR_DISTANCE_M` (0,7 m), `MIN_SEPARATION_M`
  (0,8 m).
- `server/src/agents/residents.ts` — `startWalking` simplificado (andando,
  `location` é sempre `"city"`); `joinQueue`, `advanceQueues` (por vaga),
  `applySeparation`; `arrive()` reescrito para entrar de verdade;
  `leaveCurrentPlace` com saída pela porta do `insideId` (loja inclusa);
  ramos novos `waiting`/`shopping`; estudante deixa de ficar parado dentro
  da escola com `location "city"` (bug antigo corrigido).
- `server/src/simulation/world.ts` — migrante e recém-nascido nascem dentro
  de casa (`homeInteriorSlot`, `insideId`); `migrateWorld` preenche os
  campos novos em save v1 da Fase A sem rejeitar o save.
- `server/src/simulation/world.test.ts` — bloco de pathfinding reescrito
  para a semântica da Fase B (contorno de lote pela rua, miolo de lote não
  caminhável); rotina do pedreiro passa a esperar `location "city"`.
- `server/src/simulation/phaseB.test.ts` — **novo**: testes de aceitação
  (ver abaixo).
- `client/src/city/createCity.ts` — caminhos da praça, tapetes de porta,
  discos e rótulos de fila, lotes vazios como baldio.
- `client/src/main.ts` — visibilidade só fora, fade de porta (400 ms),
  seguir e pontos agregados com a mesma regra.
- `package.json` — versão **1.0.0**; script `test` inclui `phaseB.test.ts`.

### Testes (verificados em 2026-12-11)

- `npm run typecheck`: 0 erros.
- `npm test`: **11/11 arquivos passam** (world, phaseB, settlementWorks,
  specializationTransition, settlementServices, settlementFestival,
  settlementRoad, settlementFestivalBonus, balanceSweep, factoryReputation,
  settlementFounding).
- `npm run build`: OK.
- Servidor real: `GET /api/world` HTTP 200, `version: 1`, 20 moradores.
  Save persiste entre restarts (tick 112 → 175 sem reset).
- **Aceitação de 30 dias** (`phaseB.test.ts`, seed 20261211, 172.800 ticks,
  ~14 s): menor distância entre pessoas fora de fila **0,779 m** (mínimo
  0,7 m); **0** amostras fora de casa dentro de footprint de prédio;
  **0** amostras fora de casa fora de rua/calçada/praça/porta (amostragem
  1/100 ticks); espera máxima na fila da escola **1 tick** e na loja
  **1 tick**; filas usadas em 83 ticks, compras em 1.333 ticks, estudo
  dentro da escola em 22.185 ticks; tick mais lento **50 ms** com 20
  andando; 20/20 vivos no dia 31. 30 dias levam ~13,8 s.
- Entrar/sair dirigido (testes): aluno entra na escola com `location
  "school"` + `insideId "escola"` dentro da pegada e sai para a calçada;
  operador entra na usina e sai pela mesma porta; quem dorme fica dentro
  da casa, no seu canto; casa→trabalho dos 17 trabalhadores só por
  rua/calçada, terminando exatamente na porta.
- **Bugs reais encontrados e corrigidos nesta fase:** (1) coincidência exata
  ignorada pela separação (distância 0 pulada); (2) pares formados no meio
  de um passe de separação escapavam (grade espacial defasada — trocado por
  O(n²) direto com até 10 passes); (3) saída da separação a 0,7 m deixava
  pares no limite que fechavam abaixo de 0,7 m no tick seguinte (saída só a
  0,8 m); (4) fila da escola travada: aluno sozinho na vaga 1 esperou
  ~61.100 ticks (~10,6 dias) porque a fila andava por índice de array, não
  por vaga; (5) estudante parado dentro da escola com `location "city"`.

### Compatibilidade

- Save v1 da Fase A carrega na Fase B: `collisionRadius` é preenchido por
  idade/id, `insideId` é derivado da `location` salva, filas começam vazias.
  Save v25 (e anteriores) continua não migrando.

### Limitações honestas

- Preço da loja é R$ 5 fixos (placeholder); preço dinâmico por
  oferta/demanda é Fase C.
- Loop pré-existente de sono/vigília (energia ≈ 98 acorda o morador à noite
  e ele fica oscilando na porta de casa) não foi corrigido — não é escopo da
  Fase B; a separação segura o empurra-empurra que ele causa.
- Verificação visual no navegador não foi feita nesta sessão (sem meio
  confiável de navegador local); as mudanças do cliente foram conferidas por
  código + `npm run build` apenas.
- Trabalhadores de sítio de recurso ficam em `machineSlot` dentro do
  retângulo do sítio — por desenho (área aberta de trabalho, não prédio);
  a auditoria de footprint cobre só prédios de lote (`isInsideLotBuilding`).
- Os números dos 30 dias valem para a seed 20261211; outras seeds foram
  verificadas só em corridas curtas (5× 3 dias limpos). Uma corrida de 30
  dias terminou com 19 vivos (uma morte) — não investigado, fora do critério.
- O fade de porta usa escala do boneco, não opacidade; é um fade visual
  curto, não animação de atravessar a porta.

### Pendente para a próxima fase (Fase C)

- Economia visível: preço dinâmico por oferta/demanda no mercado e na
  padaria (hoje R$ 5 fixos); calibrar reserva × "keep" do mercado e
  material de reforma (pendente desde a Fase A).
- Conferência visual do Isaac antes da próxima fase (regra do plano §12).
- Decisões do Isaac pendentes (§11): composição das famílias (proposta na
  Fase A), tamanho do mapa, escala 1u = 1 m e recomeço em 1.0.0/save v1 —
  a Fase B prosseguiu com as propostas do plano, aguardando a confirmação
  dele; se ele ajustar algum número, as fases são revisitadas.

---

## Fase C — Economia visível e viva (v1.1.0)

**Data:** 2026-12-11. **Versão (plano §10):** 1.1.0. **Save:** v1 — sem
migração (o save da Fase A/B carrega na Fase C: `economy` ganha o estado
inicial, `payrollTotal` ganha 0 e carga em trânsito é descartada — ver
"Compatibilidade" abaixo).

> Nota de versionamento (paralelo com a Fase E): o `package.json` está em
> **1.3.0** porque a Fase E, implementada em paralelo no mesmo tree, já subiu
> a versão para a dela (§10). A Fase C corresponde à 1.1.0 do plano; a
> coordenadora resolve o número final no push único.

### O que entrou

1. **Materiais com origem e transporte a pé (§6.1):** `shared/economy.ts`
   (novo) define as origens (madeira→mata, pedra→pedreira, comida→fazenda,
   energia→usina) e as rotas de transporte — madeira mata→oficina, pedra
   pedreira→oficina, comida fazenda→mercado, 5 unidades por viagem. O
   extrator que está trabalhando no sítio, com estoque ≥ 5 e destino
   precisando (< 12), pega a carga e sai a pé pela porta: anda a 60% da
   velocidade e o HUD mostra "voltando com 5 madeira" (pensamento e linha
   do morador). Um transportador por rota por vez; a entrega soma no
   estoque do destino e o trabalhador volta a pé ao sítio. A carga é campo
   novo do morador (`carrying`, `haulTargetId`) e o destino é `DestinationKind`
   novo (`"haul"`).
2. **Mercado com preço por oferta e demanda (§6.2):** o preço fixo R$ 5 da
   Fase B acabou. `priceForItem` (puro, em `shared/economy.ts`): sem estoque
   → +30%; estoque ≤ 2 → +20%; ≤ 5 → +10%; ≥ 20 → −15%; vendeu ≥ 10 na
   semana → −5% extra (só com estoque — a falta domina quando a prateleira
   está vazia, correção de bug achado no teste do pão). Teto de ±30% sempre,
   com arredondamento. A oferta é a soma dos vendedores do item na cidade
   (pão: padaria + mercado; comida: fazenda + mercado; madeira/pedra:
   origem + oficina). O preço de hoje é recalculado a cada virada de dia
   (`tickEconomy`), guardado em `economy.prices` e no histórico de 30 dias
   (`priceHistory`) para o gráfico simples do HUD. A compra na loja paga o
   preço de hoje, tira 1 pão do estoque da loja e credita o caixa dela —
   antes o pão era "comprado" sem sair do estoque. Prateleira vazia: quem
   chega na frente da fila desiste, com evento (1 por loja por dia).
3. **Escassez com causa e consequência (§6.3):** quando a máquina não tem
   insumo, a fábrica para com o status dizendo o que falta ("parada — falta
   madeira", "padaria parada — falta comida") e a escassez é registrada com
   causa provável ("Mata sem estoque — ninguém trouxe madeira de lá").
   Quando o insumo volta, a escassez fecha com evento de recuperação e o
   HUD limpa o alerta. Sem pão nem comida, o mercado importa de fora —
   caro (1,5× o preço-base, 6 unidades) e lento (chega no dia seguinte); o
   dinheiro sai da cidade (`externalOut`). O cenário de teste "corte de
   fornecimento" existe como dado (`economy.supplyCut = { item, untilDay }`):
   a origem não produz até o dia marcado. Ciclos já em andamento terminam
   (a máquina não joga fora o que começou) — o teste zera o progresso no
   início do cenário para medir a parada limpa.
4. **Contas por família e por empresa (§6.4):** a folha é campo novo da
   fábrica (`payrollTotal`): o salário sai do caixa da empresa (sem caixa,
   o salário atrasa em vez de nascer do nada — comportamento §3.3, agora
   visível no inspetor). O livro da semana por família (`weeklyFamily`:
   renda de salários e despesa na loja, por `homeId`, resetado a cada 7
   dias) aparece no HUD do inspetor. Dinheiro nunca nasce do nada: o
   livro-caixa externo (`externalIn`/`externalOut`) registra a única fonte
   de crescimento — venda externa, receita do barco e dinheiro trazido por
   migrante — e o invariante de conservação cobra `total ≤ base + entradas`.
5. **Relatório da economia (§6.5):** o HUD ganhou a seção "Economia" —
   preço de hoje por item (com % da base) + pão por dia nos últimos 7 dias,
   o que mais vendeu na semana, o que está em falta (com a causa), dinheiro
   total da cidade (entrou/saiu de fora, importações a caminho), quem está
   buscando o quê e as contas das 7 famílias (dinheiro + renda/despesa da
   semana). O inspetor da empresa mostra caixa, receita, despesa e folha; o
   morador carregando mostra a carga na lista. `economySummaryFor` é a
   mesma função pura usada pelo HUD e pelos testes.
6. **Calibragem reserva × keep (limitação da Fase A):** o `keep` da venda
   externa subiu para 8 em energia e gadgets (era 4 e 1) — acima da reserva
   de comércio do barco (6). O excedente acima de 6 agora acumula e o barco
   parte na viagem semanal (o teste de 8 dias em `world.test.ts` foi
   atualizado: 1 viagem completa + 2ª partida no dia 414, em vez de 0).
7. **Tesouraria do povoado (limitação da Fase A):** os serviços do mês
   rodam antes das obras e custavam mais que o imposto líquido — drenavam
   tudo antes dos R$ 150 do poço. Agora o custo da próxima obra do catálogo
   fica reservado antes de contratar serviços (`advanceSecondCityServices`):
   com R$ 180 e o poço por fazer, nenhum serviço é contratado e o poço
   começa no mesmo dia (teste atualizado em `settlementServices.test.ts`).
   Na varredura B (800 dias), o povoado passou de 0 para 3 obras.

### Arquivos alterados/criados

- `shared/economy.ts` — **novo**: preços-base, `priceForItem` (±30%),
  origens, rotas de transporte, `EconomyState`, `createEconomyState`,
  `normalizeEconomyState`, causa de escassez, `economySummaryFor`,
  `totalCityMoney`, `familyMoneyFor`.
- `shared/types.ts` — campos novos: `Resident.carrying`/`haulTargetId`,
  `Factory.payrollTotal`, `WorldState.economy`, `DestinationKind "haul"`.
- `shared/balance.ts` — invariantes da Fase C (`economyViolationsFor`
  dentro de `balanceViolationsFor`): preço dentro de ±30% (limites
  arredondados — R$ 9 dá teto R$ 12, não 11,7), escassez sempre com causa,
  importação sem vencer, carga 1–5 com destino, conservação do dinheiro;
  resumo ganha escassez, mais vendido, dinheiro total e transportadores.
- `server/src/economy/market.ts` — reescrita parcial: preço dinâmico,
  `EXTERNAL_DEMAND` com keeps calibrados (8/8), `recordExternalIn`,
  importação do mercado, `tickEconomy` (preço do dia, reset semanal,
  chegada de importação, recuperação de escassez, base da conservação).
- `server/src/factories/factories.ts` — `payrollTotal: 0`, corte de
  fornecimento, `registerShortage`, status "parada — falta X".
- `server/src/agents/residents.ts` — preço dinâmico na loja (com baixa de
  estoque e crédito ao caixa), folha + livro da família no salário,
  transporte a pé (`tryStartHaul`, saída carregando em `moveResident`,
  entrega em `arrive`, 60% da velocidade).
- `server/src/simulation/world.ts` — `economy` no `createWorld` e no
  `migrateWorld`, `tickEconomy` no `tickWorld`, `recordExternalIn` na
  receita do barco e no dinheiro do migrante, reserva da próxima obra em
  `advanceSecondCityServices`.
- `server/src/simulation/phaseC.test.ts` — **novo**: testes de aceitação
  (ver abaixo). `server/src/simulation/world.test.ts` (viagem do barco com
  o keep calibrado), `server/src/simulation/settlementServices.test.ts`
  (reserva do poço) atualizados para o comportamento novo.
- `client/src/main.ts` — seção "Economia" no HUD, folha/receita/despesa e
  escassez no inspetor da empresa, carga na linha do morador.
- `package.json` — script `test` inclui `phaseC.test.ts` (13 arquivos).
  Versão segue 1.3.0 (Fase E paralela; ver nota acima).

### Testes executados e resultados

- `npm run typecheck`: **0 erros** (ao fim; durante a fase, o arquivo da
  Fase E em paralelo chegou a ter 2 erros próprios, já corrigidos por ela).
- `npm test`: **13/13 arquivos passam** (world, phaseB, phaseC, phaseE,
  settlementWorks, specializationTransition, settlementServices,
  settlementFestival, settlementRoad, settlementFestivalBonus,
  balanceSweep, factoryReputation, settlementFounding). `phaseC.test.ts`
  rodado 3× seguidas sem falha.
- `npm run build`: **passa** (aviso pré-existente de chunk > 500 kB).
- **Aceitação da Fase C** (`phaseC.test.ts`, seed 20261211):
  - Preço puro: todos os estoques 0–30 e vendas 0–20 dentro de ±30%
    (pão sem estoque R$ 12, com estoque R$ 9, com estoque alto e vendendo
    muito R$ 7, madeira sem estoque R$ 10, comida com 1 R$ 7).
  - Transporte dirigido: lenhadora pega 5 madeira na mata (estoque 10→5),
    anda carregada a ≤ 12,5 m/tick (60% dos 20,8), pensamento "voltando com
    5 madeira", entrega na oficina (+5) com evento na linha do tempo.
  - Corte de madeira 10 dias: oficina parada ("parada — falta madeira",
    produção 0 no corte), escassez registrada com causa apontando a mata,
    evento de escassez, HUD mostra a falta; após o corte, a mata produz, a
    lenhadora busca e a oficina recomeça — escassez fechada com evento de
    recuperação.
  - Preço do pão: com estoque R$ 9–10; sem farinha (comida zerada +
    fazenda cortada 3 dias) R$ 12 no teto, padaria parada, escassez
    registrada, mercado importa (externalOut > 0); no dia seguinte R$ 9
    de volta, dentro do teto.
  - Contas (5 dias): salários pagos R$ > 0 com folha por empresa,
    nenhuma família negativa, resumo com preço do pão, transportadores e
    livro-caixa.
  - Tesouraria: com R$ 180 e o poço por fazer, nenhum serviço contratado,
    tesouraria intacta e o poço começa no mesmo dia (R$ 180 → R$ 30).
  - 30 dias por ticks (172.800 ticks, ~14 s): **0 violações de invariante**;
    dinheiro total R$ 8.140 → R$ 140.261 (entrou R$ 141.045 / saiu R$ 168);
    20/20 vivos; mais vendido energy (108); escassez ativa 1.
- **Servidor real:** `GET /api/world` HTTP 200, `version: 1`, 20 moradores,
  `economy` presente com preços ao vivo (pão R$ 11, comida R$ 5, madeira
  R$ 7, pedra R$ 10, energia R$ 13 no instante medido). O save da Fase B
  carregou (tick 175 → 320) e persistiu com a economia (`data/world.json`,
  version 1, preços e vendas da semana guardados).
- **Varredura de balanceamento** (`balanceSweep.test.ts`, com a Fase C):
  variante B (800 dias, 2 seeds) com povoado de 12–16 moradores, tesouraria
  R$ 30–40 e **3 obras** (era 0); variante C (30 dias) com moradores
  R$ 3.540 → R$ 22.363 e fábricas R$ 116.392.

### Bugs reais encontrados e corrigidos nesta fase

- Preço da loja não baixava o estoque: o pão era "comprado" sem sair do
  estoque da loja — agora a compra tira 1 pão e credita o caixa.
- Desconto por "vendeu muito" vencia a falta: com estoque zero e muitas
  vendas na semana, o preço caía de R$ 12 para R$ 11 — agora o desconto só
  vale com estoque > 0 (a falta domina).
- Preço do pão seguia só a padaria: o mercado importava pão mas o preço não
  caía — agora a oferta soma os vendedores do item na cidade.
- Invariante de preço comparava o preço arredondado com o teto sem
  arredondar (R$ 12 > 11,7): falso positivo quando o pão batia no teto —
  limites do invariante agora são arredondados como o preço.
- Ciclos em andamento terminavam durante o corte: até 3 máquinas com
  progresso congelado retomavam dias depois — comportamento legítimo, mas o
  teste de aceitação zera o progresso no início do cenário.
- Falso positivo no teste de viagem do barco: a 2ª viagem semanal parte no
  dia 414 e ainda está no mar no fim dos 8 dias — a asserção passou a
  conferir a partida, não o retorno.

### Compatibilidade

- Save v1 da Fase A/B carrega na Fase C: `economy` normalizado (preços
  recalculados na próxima virada de dia), `payrollTotal` 0, carga em
  trânsito descartada (o trabalhador volta de mãos vazias; a carga volta
  ao estoque do sítio na próxima produção). Save v25 (e anteriores)
  continua não migrando.

### Limitações honestas

- **A oficina acumula muito dinheiro:** em 30 dias a receita externa de
  gadgets (base R$ 115, venda externa a ~R$ 129) levou a oficina a
  R$ 109.620 — o dinheiro total cresce R$ 8.140 → R$ 140.261, todo ele
  registrado como `externalIn` de produção vendida (o invariante de
  conservação passa), mas a escala é generosa: a demanda externa compra até
  4 gadgets por ciclo de mercado sem limite de comprador. É calibragem para
  a Fase F (balanceamento), não violação da Fase C. Moradores, por outro
  lado, seguem no ritmo da Fase A (R$ 3.540 → R$ 22.780).
- **Escola, posto, fazenda, mata e padaria zeram o caixa:** pagam salários
  até acabar o dinheiro e depois o salário atrasa (R$ 0/hora paga) — é o
  comportamento previsto no plano §3.3, agora visível no HUD (caixa R$ 0 +
  folha), mas sem financiamento público ainda (tema da Fase D/governo).
- **"Obra parada — falta madeira" cobre a oficina e a padaria**, não a
  construção de casas: não há obra de construção no kit (`advanceConstruction`
  é no-op até a Fase D) — o andaime parado da Fase D usará o mesmo registro
  de escassez.
- **Reforma de casas continua sem material no kit** (metal/componentes não
  existem — pendente desde a Fase A); o material de reforma não entrou
  nesta fase.
- Verificação visual no navegador não foi feita nesta sessão (sem meio
  confiável de navegador local); o HUD da economia foi conferido por código
  + `npm run build` apenas — a conferência visual do Isaac segue pendente
  (regra do plano §12).
- Números dos 30 dias valem para a seed 20261211; outras seeds foram
  verificadas só pela varredura (`balanceSweep`, 2 seeds × 800 dias).
- **Conflito de versão com a Fase E (paralela):** `package.json` está em
  1.3.0 (Fase E) e não em 1.1.0 (Fase C, plano §10) — a coordenadora resolve
  no push único. Durante a fase, o `typecheck`/`npm test` chegaram a falhar
  por arquivos da Fase E em edição; ao fim, tudo passa.

### Pendente para a próxima fase (Fase D)

- Crescimento por demanda (obra por etapas com material e pedreiro,
  escola maior, faculdade blindada, novos serviços) — a escassez com causa
  e o transporte a pé desta fase são a base das obras.
- Calibragem da demanda externa de gadgets (a oficina acumula R$ 100 mil+
  em 30 dias) e financiamento público para escola/posto — temas da Fase F.
- Material de reforma (metal/componentes) no kit.
- Conferência visual do Isaac antes da próxima fase (regra do plano §12).
- Decisões do Isaac pendentes (§11): composição das famílias (proposta na
  Fase A), tamanho do mapa, escala 1u = 1 m e recomeço em 1.0.0/save v1 —
  a Fase C prosseguiu com as propostas do plano, aguardando a confirmação
  dele; se ele ajustar algum número, as fases são revisitadas.

---

## Fase F — Blindagem, balanceamento e HUD final (v1.4.0)

**Data:** 2026-12-11. **Versão:** 1.4.0 (fecha a numeração: a Fase E subiu
antes da D e o `package.json` ficou em 1.3.0; aqui a versão avança para
1.4.0 e o relatório da Fase D registra que a volta para 1.2.0 não
aconteceu — a coordenadora resolve no push único). **Save:** v1 — sem
migração destrutiva: o campo novo `milestones` é normalizado na migração
(`migrateWorld`) e saves v1 sem ele ganham lista vazia (nenhuma história
inventada para mundos antigos); `economy` ganha `municipalFund`,
`publicSubsidyTotal`, `externalSoldWeek` e `lastRepasseAmount`, todos com
padrão 0/vazio na normalização.

### O que entrou

1. **Invariantes novos (`shared/balance.ts`):** uma casa por família
   (todo morador vivo mora numa casa construída — não em obra, não sem
   registro), necessidade de moradia sem demanda registrada por mais de
   90 dias, zero sobreposição fora de casa (menor distância entre pares
   ≥ 0,7 m), ninguém fora de casa dentro de footprint de prédio, fundo
   municipal e subsídios nunca negativos. Nota honesta registrada no
   código: "uma casa por família" é "toda família tem teto", não
   "ninguém divide casa" — o modelo permite que o casal jovem se mude
   para uma casa com vaga (`advanceLife`/`pickMoveOutHouse`); a demanda
   por casa nova só nasce quando não há vaga nenhuma. Os invariantes de
   posição só valem em mundo com ticks (`tick > 0`): o driver diário não
   move ninguém, então a posição dele é colocação inicial, não simulação.
   `balanceSummaryFor`/`formatBalanceSummary` expõem os campos novos
   (`familiesWithoutHouse`, `staleHousingNeeds`, `minPairDistanceM`,
   `residentsInsideBuildings`, `municipalFund`, `publicSubsidyTotal`).
2. **Varredura com crescimento (variante D, `balanceSweep.test.ts`):**
   a lacuna registrada na Fase D está fechada — a varredura de 2 anos
   agora exercita o crescimento por demanda. O driver diário não gera
   renda por ticks, então o fixture semeia capital inicial (R$ 600 por
   adulto nas famílias, 200 madeira / 150 pedra nos sítios), como a
   variante B semeia 600 gadgets na oficina: é o capital do cenário, não
   trapaça — a obra ainda precisa de demanda registrada, lote livre,
   pedreiro e material, e o dinheiro sai da família que espera
   (`familyMoneyFor`). As 7 casas do kit são preenchidas até a capacidade
   (5) com casais jovens morando com os pais; sem vaga em nenhuma casa, a
   regra de saída vira demanda de moradia. Resultado, 730 dias × 2 seeds:
   seed 20261211 — 39 vivos, 22 nascimentos, 21 casas (+1 em obra), 16
   demandas, 5 marcos, 0 violações; seed 42 — 39 vivos, 22 nascimentos,
   16 casas (+2 em obra), 11 demandas, 5 marcos, 0 violações. Nenhuma
   necessidade ficou +90 dias sem demanda.
3. **Calibragem de gadgets (Fase C):** teto semanal de 12 gadgets por
   item (`weeklyMax` em `EXTERNAL_DEMAND`, `externalSoldWeek` na
   economia, zerado na virada da semana). Sem o teto, a oficina vendia
   tudo o que produzia (até 4/ciclo × 40 ciclos/dia) e acumulava
   R$ 109.620 em 30 dias. Com o teto: 12/semana ≈ R$ 1,5 mil/semana, a
   oficina fecha 30 dias com R$ 635 (seed 20261211) e o invariante de
   conservação passa — o dinheiro total vai R$ 8.140 → R$ 49.014 em 30
   dias, com R$ 51.955 entrando de fora (repasse + vendas externas) e
   R$ 168 saindo. Teste dirigido: 100 gadgets em estoque, 40 ciclos de
   mercado num dia — o comprador leva 12 e para. A demanda externa de
   energia ficou sem teto (o problema registrado era só o de gadgets).
4. **Financiamento público (Fase D):** repasse mensal do governo de fora
   para um fundo municipal (`economy.municipalFund`), que só paga salário
   de serviço público (escola, posto, hospital, prefeitura) quando o
   caixa do serviço não cobre — o professor e o médico não ficam meses
   sem receber porque a escola não vende nada. O repasse é a folha
   horária pública atual × 220 h/mês × 1,1, entra como `externalIn`
   (como o barco) e cai no dia 1 e em cada virada de mês (sem pagar duas
   vezes no mês). 220 h é a jornada real medida (~7,3 h/dia × 30 dias):
   com 160 h o fundo zerava no dia 24 e o professor/médico ficava sem
   receber na última semana do mês (medido em 30 dias por ticks antes da
   correção: fundo R$ 0 no dia 25, salários parados até o dia 31).
   Depois da correção: repasse R$ 16.456, fundo R$ 584 ao fim do mês,
   subsídios R$ 15.872, professor +R$ 4.863 em 30 dias sem interrupção.
   O fundo é dinheiro da cidade e entra em `totalCityMoney` — a
   conservação continua exata porque o repasse é `externalIn`. Achado do
   teste ao vivo: o repasse estava depois do retorno de `lastPriceDay`
   em `tickEconomy`, e um save migrado já tem `lastPriceDay` igual ao dia
   atual — o primeiro repasse só chegaria no dia 2. O bloco foi movido
   para antes do retorno (a guarda é a chave do mês).
5. **Loop de sono/vigília (bug pré-existente da Fase B):** o
   `energy >= 98` acordava o morador no meio da noite — ele saía pela
   porta, decidia dormir de novo (ainda era horário de sono), voltava,
   dormia, batia 98 de novo e oscilava na porta a noite inteira. Agora a
   energia cheia só acorda fora do horário de sono (`isSleepTime`, a
   mesma regra do `chooseAction`, com inversão para o turno da noite):
   de noite, quem está com energia cheia dorme até a janela de acordar —
   a energia só cresce dormindo, então a janela da manhã sempre o
   acorda. Teste dirigido: morador diurno dormindo às 2h com energia 99
   fica dormindo em casa, no mesmo ponto, por 600 ticks (2h → 4h30);
   controle: o mesmo morador dormindo às 15h com energia 99 acorda no
   primeiro tick (soneca da tarde continua acordando).
6. **História da cidade (`shared/history.ts` novo):** `world.milestones`
   persistente (não derivado da linha do tempo de 30 eventos): fundação
   (dia 1), primeira casa (na entrega da obra), primeira turma formada
   (na conclusão do médio), primeira escassez (no primeiro registro de
   escassez), primeiro professor de cada matéria (na abertura da matéria
   na faculdade, dedup por matéria) e marcos de população (25/50/100/200/
   500). Dedup por tipo+detalhe, ordenado por dia, normalizado na
   migração. O HUD tem a seção "História da cidade" com data de cada
   marco (`dateFromAbsoluteDay`).
7. **HUD final (`client/src/main.ts`, `client/index.html`):** painel de
   demandas (§7.1 — cada demanda com o que falta, desde quando e o
   detalhe), painel da economia com fundo municipal (saldo, último
   repasse, subsídios pagos), inspetor de pessoa (casa, trabalho com
   turno/salário/desempenho, habilidades, dinheiro, motivo da decisão
   atual — pensamento + estado + onde está —, necessidades, escolaridade
   e superior), inspetor de prédio (o cabeçalho da fábrica já mostrava
   caixa, receita, despesa, folha, estoque e escassez; o inspetor de
   pessoa é o novo), linha do tempo de eventos ampliada de 5 para 12,
   busca por nome e filtros (todos / precisando de atenção /
   desempregados / trabalhando / dormindo / estudando / carregando) —
   busca e filtro vivem no painel estático `#hud`, fora do `#details`
   redesenhado a cada 250 ms, para o input não perder o foco — e a
   seção "História da cidade". As camadas de mapa ganham escassez
   (octaedro vermelho sobre a fábrica parada) e demanda de moradia (cone
   roxo sobre a casa da família que espera), com marcadores que nascem e
   morrem com o estado do mundo (`shortageMarkersFor` /
   `housingDemandMarkersFor` em `shared/mapLayers.ts`, `showShortage` /
   `showHousingDemand` em `shared/viewOptions.ts`, padrão desligado).
8. **Teste de estresse (`phaseF.test.ts`, 15º arquivo do `npm test`):**
   500 pessoas, 3 quarteirões abertos (`openNewBlock` × 3), todo mundo
   decidindo e andando por 120 ticks. Números medidos nesta sessão
   (VM sem GPU; faixa entre as três execuções verificadas — ver
   limitações): 200 pessoas — tick médio 13,1–14,3 ms, p95 21,5–23,2 ms,
   máx 24,1–54,5 ms, menor distância 0,78–0,80 m, 0 dentro de prédio;
   500 pessoas — tick médio 62,5–63,3 ms, p95 88,7–91,4 ms, máx
   154,2–193,5 ms, menor distância 0,80 m, 0 dentro de prédio; montar
   500 bonecos 187–201 ms; triângulos 500/baixa 487.400 (teto 1,2M) e
   200/alta 354.720 (teto 2M). O orçamento do servidor em 1× é 250
   ms/tick — passa com folga nos dois tamanhos. Em 6× o orçamento por
   tick é ~41,7 ms: com 200 pessoas passa (média ~13–14 ms), com 500
   não (média ~62–63 ms — o servidor atrasa em relação ao tempo real;
   ver limitações).
9. **Crescimento por ticks (novo no `phaseF.test.ts`):** o casal da Fase
   D, agora dirigido por ticks — demanda → obra → entrega → mudança em
   30 dias por ticks, com 0 violações e o marco da primeira casa
   registrado. O caminho da obra por ticks é o mesmo do driver diário
   (a virada de dia no `tickWorld` roda `advanceDay`).

### Verificação

- `npm run typecheck`: passa.
- `npm test`: 15/15 arquivos passam (o `world.test.ts` precisou de um
  ajuste: a asserção de `normalizeViewOptions` comparava o objeto exato
  e não incluía as duas camadas novas — atualizado para incluir
  `showShortage: false, showHousingDemand: false`). A suíte falhou uma
  vez durante o fechamento num teste instável pré-existente da Fase B
  ("operador entra na usina em horário de turno", `phaseB.test.ts:145`,
  ~50% de falha ao repetir): o laço chamava `tickResidents` direto sem
  avançar `world.tick`, então quem escolhia lazer na primeira decisão
  ficava na praça para sempre (`actionUntilTick` nunca chegava) e o
  teste dependia de a primeira decisão ser "trabalhar" — trabalho e
  lazer empatam em ~60 pontos para aquele operador. Corrigido dentro da
  fase (o laço agora avança `workWorld.tick`, como o `tickWorld` faz):
  6/6 execuções passam depois da correção, e a suíte completa foi
  re-rodada verde.
- `npm run build`: passa (517 ms; o aviso de chunk > 500 kB é
  pré-existente).
- Servidor real com `GET /api/world`: passa — version 1, dia 1, 20
  moradores, 7 casas. Save pré-Fase F migrado (sem `milestones` e sem
  fundo) ganhou `milestones: []` e o repasse do dia 1 (fundo R$ 16.456)
  no primeiro tick; a primeira escassez do servidor ("Oficina sem
  energia") foi registrada como marco no dia 1. Persistência conferida:
  parar o servidor e subir de novo devolve o mesmo mundo (fundo
  R$ 16.456, repasse R$ 16.456, 1 marco, tick continuando de 960).
  Achado do teste ao vivo: o repasse estava depois do retorno de
  `lastPriceDay` em `tickEconomy`, e o save migrado já tinha
  `lastPriceDay` igual ao dia 1 — o primeiro repasse só chegaria no dia
  2. O bloco do repasse foi movido para antes do retorno (a guarda
  contra pagar duas vezes é a chave do mês, não o dia) e o teste
  dirigido da seção 6 (`phaseF.test.ts`) continua passando.
- Varredura completa: [A] 2 anos × 5 seeds 0 violações; [B] povoado 800
  dias × 2 seeds 0 violações, 25 viagens de barco; [C] 30 dias por ticks
  0 violações; [D] crescimento 730 dias × 2 seeds 0 violações (acima).

### Compatibilidade

- Save v1 da Fase A/B/C/D/E carrega na Fase F: `milestones` normalizado
  (lista vazia quando ausente), `economy` normalizado (fundo 0, subsídio
  0, vendas externas da semana vazias). Nenhum campo antigo muda de
  sentido; o repasse do dia 1 chega no primeiro dia simulado após o
  carregamento.
- O dinheiro total da cidade agora inclui o fundo municipal
  (`totalCityMoney`): mundos antigos ganham o repasse do mês vigente no
  primeiro dia — é dinheiro novo de fora (`externalIn`), não dinheiro
  criado do nada.

### Limitações honestas

- **Frame real não medido:** sem navegador/GPU confiável nesta sessão,
  o §8.4 (60 fps em alta com ~200 pessoas, 30 fps em baixa com ~500)
  não foi medido em frame de verdade. O que foi medido e declarado: tempo
  de tick do servidor, tempo de montagem de cena (500 bonecos) e
  orçamento de triângulos (dentro do teto nos dois tamanhos). A medição
  de frame no PC de referência (GTX 1650/16 GB) e a conferência visual
  do Isaac seguem pendentes (regra do plano §12) — não declarar pronto o
  que não foi medido.
- **6× com 500 pessoas acima do orçamento de tick:** média 62,5 ms por
  tick contra ~41,7 ms do intervalo de 6× — em 6× com 500 pessoas o
  servidor atrasa em relação ao tempo real (6 × 62,5 = 375 ms por
  intervalo de 250 ms). Em 1× e 2× (250 ms e 125 ms por tick) passa com
  folga (máx 154,2 ms), e com 200 pessoas passa em todas as velocidades
  (média 13,4 ms). O gargalo é a separação O(n²) por passada
  (`separateBodies`: 125 mil pares por passada com 500 pessoas) — não
  otimizado nesta fase; se o Isaac jogar em 6× com cidade grande, o
  tempo simulado anda mais devagar que o real. Não é travamento: o
  servidor atrasa, não para.
- **Achado do estresse (fixture, não modelo):** o primeiro fixture de
  estresse colocava os 480 clones numa grade que caía dentro de quintais
  (lotes, não ruas) — 2 deles andaram em linha reta por cima da parede
  do mercado. A causa é o `findPath`: de uma origem fora da grade
  caminhável, o caminho suavizado parte em linha reta do ponto atual
  até o destino, sem passar pelo centro da célula livre mais próxima.
  No jogo real isso não acontece (morador fora de casa sempre está em
  ponto caminhável: porta, rua, praça, fila). A tentativa de corrigir
  `segmentWalkable` para checar ponto a ponto com `isWalkablePoint` foi
  revertida: triplicou o custo do tick (média de 55 ms para 83 ms com
  500 pessoas) sem corrigir o caso do fixture, que é de origem inválida,
  não de segmento. Com colocação só em pontos caminháveis, 0 dentro de
  prédio em 200 e 500 pessoas. Fica registrado: se um dia um morador
  legítimo acordar fora da grade, o caminho dele pode cortar um prédio
  — o invariante de posição o flagraria na varredura.
- **O repasse é estimativa mensal, não folha exata:** 220 h/mês × 1,1
  cobre o mês medido com sobra pequena (fundo R$ 584 ao fim do mês 1).
  Se a cidade contratar muitos servidores de uma vez (hospital novo com
  vários médicos), o repasse do mês seguinte cresce junto (é recalculado
  da folha atual a cada virada de mês) — mas o mês da contratação pode
  fechar apertado. O fundo acumula a sobra mês a mês, o que amortece.
- **Números dos 30 dias valem para a seed 20261211** e variam levemente
  entre execuções (decisões com `Math.random`): moradores R$ 34.340 em
  uma execução, R$ 34.379 em outra. As outras seeds foram verificadas
  só pela varredura ([A], [B], [D]).
- **Conferência visual do Isaac segue pendente** (regra do plano §12):
  HUD final, camadas novas e inspetores conferidos por código + build +
  testes — ele ainda precisa abrir e dizer se consegue explicar a
  cidade inteira só pelo HUD (critério de "pronto" do §9).

### Pendente (depois da 1.4.0)

- Medição de frame real no PC de referência e conferência visual do
  Isaac (HUD final, camadas, inspetores) — critério de "pronto" do §9.
- Otimização da separação para 6× com 500 pessoas (grade espacial ou
  teto de passadas), se o Isaac jogar nessa velocidade com cidade
  grande.
- Decisões do Isaac pendentes (§11): composição das famílias, tamanho
  do mapa, escala 1u = 1 m e recomeço em 1.0.0/save v1 — as fases
  prosseguiram com as propostas do plano; se ele ajustar algum número,
  as fases são revisitadas.
- O que ficou fora do plano §9 e segue para depois: orçamento/impostos/
  eleição (RF-15), rituais/feriados/casamento (RF-16), veículos/trânsito
  (RF-17), clima/emergências (Fase 5), material de reforma
  (metal/componentes) no kit.

---

## Correções pós-revisão da Fase F (2026-12-11, sem push)

Revisão independente do modelo final + um defeito visual numa captura real.
Todas as correções abaixo foram verificadas com `typecheck` + suíte completa
(15 arquivos) + `build` + servidor real. Sem mudança de versão (segue 1.4.0)
nem de save (segue v1).

1. **Roupa `undefined` no "Resumo da cidade" (defeito visual, captura
   real).** O campo mostrava `roupa de trabalho (boa · undefined/undefined
   + undefined + undefined · undefined)` em todas as pessoas. Origem: o
   save vivo (`data/world.json`, dia 2) foi criado antes do kit da Fase E
   e guarda o conjunto só com `top/bottom/shoes` + `style/quality/
   wearDays/generation` — sem `topKind/bottomKind/shoeKind/coat/hat/
   pattern` — e o `migrateWorld` preenchia `appearance`, mas não o
   conjunto. Correção: `normalizeOutfit` novo em `shared/life.ts`
   (campos que faltam derivados do id + geração; cor, estilo, qualidade
   e desgaste do save preservados), usado no `migrateWorld`
   (`server/src/simulation/world.ts`); e `outfitText` no cliente
   (`client/src/main.ts`) que omite o campo quando o dado está
   incompleto, em vez de mostrar `undefined`. Teste novo em
   `world.test.ts` (migração de conjunto antigo). Validado no servidor
   real: o save migrado devolve os 20 residentes com o conjunto completo
   (ex.: Leo — uniforme/calça/tênis/jaqueta, liso, qualidade boa).
2. **Segunda cidade ativa contrariando o plano (§2.2/§13).** O
   `advanceDay` chamava os 7 avanços do povoado em todo dia, embora o
   plano adie segunda cidade e comércio para depois da 1.4.0 e o relatório
   afirmasse que estavam dormentes. Correção: `SECOND_CITY_ENABLED =
   false` + `setSecondCityEnabled()` em `shared/secondCity.ts`; o
   `advanceDay` só chama os 7 avanços com a flag ligada. Código não
   apagado — funções exportadas e testadas diretamente; a varredura liga
   a flag só na variante B e o teste de comércio longo em `world.test.ts`
   liga só no seu bloco (ambos com `try/finally` restaurando).
3. **Cabeçalho do relatório desatualizado.** Dizia cobrir até as Fases C/E
   com `package.json` em 1.3.0. Atualizado para cobrir até a Fase F,
   versão 1.4.0, com a decisão final de numeração: 1.2.0 nunca existiu
   (E subiu primeiro, D manteve 1.3.0, F = 1.4.0).
4. **Marco "primeiro professor" no dia 1.** O `refreshCollegeTeachers`
   gravava o marco na atribuição do professor do kit, sem faculdade
   nenhuma. Correção (`server/src/simulation/world.ts`): o marco só é
   gravado quando a matéria está aberta de fato — prédio entregue E
   professor atribuído (§7.5/§9.4); `recordMilestone` desduplica por
   matéria, então o primeiro dia aberto é o dia do marco. Teste ajustado
   em `phaseF.test.ts` §9 (sem marco no dia 1; com o prédio entregue, o
   marco registra). Ressalva honesta: saves migrados mantêm os marcos
   gravados pela regra antiga (o save vivo tem `primeiro-professor` de
   matemática e língua no dia 2, sem faculdade) — a migração preserva a
   história, não a reescreve.
5. **Segurança do reset.** `POST /api/control {"action":"reset"}` recriava
   o mundo sem confirmação. Correção (`server/src/index.ts`): exige
   `{"action":"reset","confirm":true}` e rejeita com HTTP 400 sem ele,
   sem resetar e sem salvar; o cliente (`client/src/main.ts`) envia o
   `confirm: true` junto com o `window.confirm` que já existia.
   Documentado no README ("API do servidor"). Sem autenticação (servidor
   local em 127.0.0.1) — a confirmação impede reset acidental por um POST
   solto, não invasão.
6. **Teto semanal de energia.** Só gadgets tinham teto (12/semana);
   energia era o item mais vendido sem teto. Correção
   (`server/src/economy/market.ts`): `weeklyMax: 100` na usina (~R$ 1.300/
   semana, mesma ordem do teto de gadgets). Calibragem medida, não
   chutada: com 60/semana a usina quebrava (caixa R$ 800 → R$ 483 em 30
   dias, folha ~R$ 350/dia); com 100, fica solvente (30 dias no kit:
   caixa R$ 800 → R$ 1.048; 9 dias com comércio: receita R$ 4.173 vs
   despesa R$ 3.173) e o teto morde (sem teto, a externa chegava a
   ~25/dia). Teste dirigido novo em `phaseF.test.ts` §4b (500 em estoque,
   40 ciclos → 100 vendidas). Achado da calibragem: o teto expõe uma
   superprodução estrutural da usina (~45 energia/dia produzidas vs ~25/
   dia consumidas pela cidade) que o comprador sem teto escondia — o
   excedente agora acumula no estoque (800 unidades em 30 dias no kit),
   visível no HUD, sem criar dinheiro. A asserção antiga do teste de
   comércio longo ("energia perto do keep 8") foi atualizada para o novo
   comportamento (teto respeitado + usina solvente). Produção da usina
   vs demanda da cidade é calibragem futura, não desta correção.
7. **Varredura de 2 anos (§9) estendida para 5 seeds na variante D.**
   A variante D usava 2 seeds; o §9 pede 5, como a A. O bloqueio era o
   `lots` global de módulo (`shared/layout.ts`): `openNewBlock` e o
   renomeio de obra mutavam a grade compartilhada e um segundo mundo no
   mesmo processo herdava os lotes consumidos — a 3ª seed ficava sem
   lote (7 casas) e a 4ª/5ª também. Correção: `resetLots()` novo em
   `shared/layout.ts` (restaura a grade do kit) + `createWorld` reseta a
   grade e reconstrói a navegação quando ela está suja (revisão contada
   em `lotsRevision`; sem sujeira, sem rebuild — o rebuild incondicional
   levava a suíte de ~4 min para ~6 min). Isso também corrige o reset do
   servidor no mesmo processo (mundo novo nascia com os lotes do mundo
   anterior). Resultado: [D] 5 seeds, 0 violações — 21/23/16/19/19 casas,
   16/17/11/15/14 demandas, 39 vivos e 22 nascimentos em todas.
   Ressalva: carregar um save com casas crescidas num processo novo
   continua sem reconstruir os lotes do save (limitação pré-existente,
   fora desta correção — `houseLotById` cai no lote da casa-1).

**O que o §9 verifica de fato (declaração explícita).** As variantes A/D
usam o driver diário (`advanceDay`, sem ticks): moradores sem salário,
sem andar, com aluguéis em atraso de ~R$ 41–75 mil — o invariante
cobrado é "nunca negativar", não "ninguém deve nada". A variante D
cobre crescimento com capital semeado (R$ 600/adulto + 200 madeira/150
pedra) e 30 dias por ticks em 1 seed. Isso NÃO prova: salários em dia
em 2 anos, aluguéis sem atraso em 2 anos, nem crescimento por demanda
sem capital semeado. A economia real por ticks é verificada em 30 dias
(variante C), não em 2 anos. Ver também `docs/BACKLOG.md` (Fase F).

**Verificação final desta correção:** `npm run typecheck` 0 erros;
`npm test` 15/15 arquivos passam (exit 0, ~4 min — mesmo tempo da linha
de base da Fase F); `npm run build` OK (aviso de chunk >500 kB,
pré-existente); servidor real `GET /api/world` HTTP 200 version 1 —
save migrado com outfits completos (20/20), reset sem `confirm` rejeitado
com 400 e mundo preservado (tick 6809), reset com `confirm: true` cria
mundo novo (dia 1, tick 0, só o marco de fundação, sem segunda cidade);
servidor encerrado ao fim (porta 2567 livre). Números finais da
varredura: [A] 5 seeds × 730d 0 violações (25 vivos, 8 nascimentos, 7
casas); [B] 800d × 2 seeds 0 violações (25 viagens, receita ~R$ 67,7 mil,
povoado 16/12 mor.); [C] 30d por ticks 0 violações (moradores R$ 34.209,
20 vivos, 3 nascimentos, 1 escassez ativa); [D] 5 seeds × 730d 0
violações (acima). Visual em navegador: não feita.

**Decisão pendente do Isaac (NÃO mexida — item 8 da revisão):** o código
permite que um casal jovem se mude para uma casa com vaga de outra
família, o que afrouxa o "uma casa por família" no sentido estrito. É
decisão dele, não correção silenciosa — fica registrado aqui até ele
responder. Junto com as pendências já registradas: medição de frame real
no PC dele, conferência visual dele (§12) e as respostas do §11
(composição das famílias, tamanho do mapa, escala, recomeço 1.0.0/save
v1, matérias da faculdade, limiar da prefeitura).

## Fechamento do modelo final (1.0.0–1.4.0)

**Data:** 2026-12-11. **Versão:** 1.4.0. **Save:** v1.

O modelo final está fechado nas suas cinco fases. O que cada uma entregou,
em uma linha:

- **A (v0.66.0):** fundação técnica — escala única 1u = 1 m, grade de
  ruas, kit de 20 pessoas / 7 famílias, save v1.
- **B (v1.0.0):** circulação a pé de verdade — A* na grade, colisão,
  entrar/sair pela porta, filas, praça.
- **C (v1.1.0):** economia visível — preço dinâmico, transporte a pé de
  material, escassez com causa, conservação do dinheiro.
- **D (v1.3.0, número mantido):** crescimento por demanda — obra por
  etapas, escola que cresce, faculdade blindada, novos serviços.
- **E (v1.3.0, entregue antes da D):** personagens, roupas e cidade
  bonita — boneco articulado, kit combinatório com herança, casas
  modulares, performance com geometria compartilhada.
- **F (v1.4.0):** blindagem e HUD final — invariantes novos, varredura
  com crescimento, calibragem de gadgets, fundo municipal, correção do
  loop de sono, história da cidade, HUD final e estresse de 500 pessoas.

Critério de "pronto" do plano §9, fase por fase:

- **2 anos em 5 seeds sem violar invariante:** passa ([A] 5 seeds,
  0 violações; [D] 5 seeds com crescimento, 0 violações — estendida de
  2 para 5 seeds na correção pós-revisão).
- **Performance dentro do orçamento (§8.4):** parcialmente medido —
  tick do servidor, montagem de cena e triângulos dentro do orçamento;
  frame real no PC de referência **não medido** nesta sessão (ver
  limitações da Fase F). O 6× com 500 pessoas está acima do orçamento
  de tick e fica registrado como limite conhecido.
- **O Isaac consegue explicar a cidade inteira só pelo HUD:** depende
  da conferência visual dele, pendente (regra do plano §12).

Push: NÃO feito nesta fase (o push final único será feito pela
coordenadora depois da entrega).
