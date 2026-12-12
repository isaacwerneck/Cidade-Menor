# Cidade Menor — mundo, escala e formação urbana

Documento de planejamento registrado em 2026-12-11 a pedido do Isaac.
Objetivo: a formação do mundo e da cidade deve seguir a lógica da vida real,
com escala geográfica coerente, terreno que influencia construção e uma
câmera de observação em níveis, como um mapa: mundo → ilha → cidade →
bairro → rua → prédio/interior.

Este documento complementa `docs/REQUISITOS.md`. Ele não substitui as fases
atuais; organiza onde cada parte entra para não quebrar o save nem a
simulação já funcionando.

**Modelo final (Fase A, v0.66.0 — docs/PLANO-FINAL.md §2.4):** escala única
de **1 unidade = 1 m dentro da cidade**; a ilha em quilômetros vira camada
macro separada, só para o mapa-múndi. O núcleo inicial é o kit de
20 pessoas/7 famílias num mapa de ≈ 400 × 300 m com grade de ruas. As seções
abaixo que descrevem o modelo antigo (ilha procedural como escala da cidade,
vilas/condomínios/prédios com andares) ficam como referência da camada macro
e do histórico — o que vale para a cidade é a §3.1 e a §5.1 reescritas.

## 1. Princípios

1. **Escala única na cidade:** 1 unidade = 1 m (`METERS_PER_UNIT = 1`).
   Distância é medida em metros; tempo de deslocamento sai da distância e
   da velocidade do meio usado. A ilha em quilômetros é camada macro
   separada (`MACRO_METERS_PER_UNIT = 100`), só para o mapa-múndi.
2. **Terreno manda:** relevo, água, solo e recurso influenciam onde dá para
   construir, quanto custa e quanto tempo leva.
3. **Cidade emerge:** moradores, empresas e governo decidem onde e o que
   construir conforme demanda, dinheiro, material, distância e preferência.
   Pode sair conjunto planejado, vila, condomínio, prédio alto ou construção
   espalhada “foda-se” — mas sempre com custo e consequência.
4. **Nada surge do nada:** ponte, barco, aeroporto, prédio e segunda cidade
   exigem projeto, material, trabalhadores, financiamento e manutenção.
5. **Zoom muda a leitura, não a verdade:** afastar a câmera agrega detalhe;
   aproximar revela detalhe. A simulação continua a mesma em qualquer zoom.

## 2. Geração do mundo

### 2.1 Forma do mundo
- Novo mundo gera **uma ilha principal ou um conjunto de ilhas** a partir da
  seed, cercado por mar.
- Ilhas têm tamanhos, formatos e distâncias diferentes; ilhas menores podem
  começar vazias e virar expansão futura.
- A mesma seed gera o mesmo mundo inicial: ilhas, relevo, água, recursos e
  ponto inicial de povoamento.

### 2.2 Relevo e água
- Mapa de altura: praia, planície, colina, montanha e vale.
- Mar ao redor, lago, rio e foz quando o terreno permitir.
- Declividade, altitude, proximidade da água e risco de inundação entram no
  cálculo de construção.
- Terreno íngreme/alagável pode exigir fundação, drenagem, contenção ou
  terraplenagem, encarecendo e atrasando a obra.

### 2.3 Solo, bioma e recursos
- Solo fértil perto de água/planície; floresta onde há umidade; pedra/minério
  mais provável em relevo alto; areia na costa; pesca no mar/lago.
- Recurso tem localização, quantidade, qualidade e custo de extração/transporte.
- Distância até recurso, estrada, porto e centro influencia preço e decisão
  de construir empresa/casa naquele lugar.

## 3. Escala, distância e tempo de circulação

### 3.1 Unidade do mundo
- **Escala única (Fase A, v0.66.0): 1 unidade = 1 m dentro da cidade**
  (`METERS_PER_UNIT = 1` em `shared/terrain.ts`). A conversão antiga
  (1u = 100 m) foi removida do código da cidade: ela fazia a pessoa
  desenhada ter 180 m de altura se a escala do terreno valesse.
- **Camada macro separada:** a grade da ilha/mapa-múndi continua em
  quilômetros — 36×26 km, célula macro de 100 m (`MACRO_METERS_PER_UNIT`).
  O zoom afastado (ilha/arquipélago, até 260 m de largura visível) mostra a
  cidade e o entorno; o mapa-múndi em km é camada futura.
- **Medidas do núcleo (PLANO-FINAL §2.4):** cidade ≈ 400 × 300 m,
  quarteirões de 60 × 40 m; rua de 7 m (duas faixas + circulação) com
  calçada de 2 m de cada lado (corredor de 5,5 m do eixo); casa térrea de
  ≈ 8 × 10 m com quintal (lote de 14 × 20 m); praça de ≈ 40 × 30 m;
  pessoa de 1,55–1,90 m, raio de colisão 0,35–0,45 m.
- **Grade de ruas (Fase A):** 12 ruas nomeadas — 6 norte–sul em
  x = −168 (Palmeiras), −97 (Ipês), −26 (Matriz), 26 (Comércio), 97
  (Acácias), 168 (Jacarandás); 6 leste–oeste em z = −123 (Norte), −72
  (Flores), −21 (Praça Norte), 21 (Praça Sul), 72 (Sul), 123 (Hortênsias).
  Lote é dado: `Lot { id, street, number, x, z, w, d, use }`.
- HUD mostra escala/distância conforme o zoom: metros na rua, quilômetros
  na ilha/mundo.
- Lote, casa, prédio, estrada, ponte e ilha usam a mesma escala.

### 3.2 Velocidades de referência
Valores iniciais para balancear, sempre em km/h simulados:
- a pé: cerca de 5 km/h;
- bicicleta: cerca de 15 km/h;
- carro/ônibus/caminhão: conforme via, trânsito e limite da estrada;
- barco/balsa: conforme tipo, distância, mar e clima;
- avião: rápido no ar, mas com tempo de aeroporto, embarque e deslocamento
  até o aeroporto.

### 3.3 Consequência prática
- Morar longe do trabalho/escola custa tempo real de vida simulada.
- Pessoa pode acordar mais cedo, atrasar, faltar, mudar de emprego/casa ou
  comprar veículo por causa da distância.
- Mercadoria também demora: caminhão/barco/avião têm rota, carga, custo,
  combustível/manutenção e prazo.

## 4. Câmera e níveis de zoom

Zoom com scroll do mouse, arrastar para mover e foco ao clicar. Níveis de
leitura, no espírito do Google Maps:

1. **Mundo/arquipélago:** ilhas, mar, cidades, rotas de barco/avião e nomes.
2. **Ilha:** relevo, rios/lagos, estradas principais, recursos e manchas urbanas.
3. **Cidade:** bairros, centro, zonas, prédios grandes, porto/aeroporto e obras.
4. **Bairro/rua:** casas, prédios, pessoas, veículos, árvores e placas.
5. **Prédio/interior:** interior detalhado quando aplicável, como já acontece
   nas fábricas.

Regras:
- Longe, pessoas/veículos viram pontos/fluxos agregados para não travar.
- Perto, voltam nome, animação, pensamento e inspetor.
- Rótulos aparecem por importância e zoom, sem poluir a tela.
- Camadas opcionais: relevo, recursos, uso do solo, transporte, população,
  preço da terra, obras e alertas.

## 5. Formação da cidade

### 5.1 Núcleo inicial e expansão
- **Modelo final (Fase A):** o povoamento começa com o kit inicial — 7 casas
  (uma por família) com frente para a Rua da Praça Norte/Sul, usina, padaria,
  mercado, escola de 1 sala, posto de saúde, oficina, fazenda, mata e
  pedreira fora do núcleo, praça central de 40 × 30 m e 6 lotes vazios
  reservados para o crescimento (terreno baldio visível, não buraco no mapa).
- Estradas/trilhas surgem ligando casas, trabalho, recurso e centro.
- Valor da terra sobe perto de centro, emprego, escola, transporte e vista;
  cai longe, em área alagável, poluída ou sem serviço.
- Expansão pode adensar o centro ou espalhar para fora, conforme preço,
  transporte, regra urbana e preferência das pessoas — sempre por demanda,
  dinheiro, material e motivo (Fase D), nunca por desbloqueio.

### 5.2 Conjuntos residenciais, vilas e condomínios
**Descartado no modelo final (PLANO-FINAL §2.2).** O texto abaixo fica como
histórico do modelo antigo; a cidade final cresce a partir do kit, por
demanda, na Fase D — sem vilas, condomínios nem prédios com andares
pré-montados.
- Construtoras/famílias/governo podem projetar conjunto de casas, vila ou
  condomínio com ruas internas, praça, portaria/muro quando fizer sentido,
  água/esgoto/energia e manutenção coletiva.
- Conjunto planejado custa mais no começo, mas pode dar qualidade, segurança
  percebida e valorização.
- Construção individual espalhada pode ser mais barata no lote, mas gerar
  distância, falta de serviço e custo de transporte.

### 5.3 Casas e prédios com andares
**Descartado no modelo final (PLANO-FINAL §2.2).** O texto abaixo fica como
histórico do modelo antigo; a moradia do modelo final é a casa térrea do
kit (8 × 10 m), e o crescimento por demanda na Fase D define o que vem
depois — sem prédio com andares pré-montado.
- Moradia pode ser casa térrea, sobrado, prédio baixo, médio ou alto.
- Número de andares é decisão do projeto: mais unidades no mesmo lote, porém
  mais material, estrutura, fundação, tempo de obra, elevador a partir de
  certa altura, manutenção, água/energia e exigência de terreno/zoneamento.
- Prédio alto faz sentido onde a terra é cara e há demanda; não deve nascer
  no meio do nada sem motivo econômico.
- Cada unidade tem moradores, aluguel/compra, condomínio/manutenção e
  qualidade; prédio pode degradar se manutenção faltar.

### 5.4 Uso do solo emergente
- Residencial, comércio, indústria, fazenda, serviço público, religião,
  lazer e transporte disputam espaço.
- Indústria pesada tende a ficar perto de recurso/porto/estrada e longe de
  moradia por poluição/ruído; comércio tende a ficar onde passa gente.
- Governo pode criar regra de zoneamento/altura/proteção ambiental, com custo
  político e efeito econômico.

## 6. Ligação entre ilhas e outras cidades

### 6.1 Ponte
- Ponte só onde distância, profundidade/relevo e demanda justificarem.
- Exige projeto, material, obra longa, manutenção e pode cobrar pedágio ou
  ser pública.
- Ponte muda preço da terra, migração, comércio e tempo de viagem.

### 6.2 Barco, balsa e porto
- Antes da ponte, barco/balsa liga ilhas e traz pessoas/mercadorias.
- Porto, píer, estaleiro/oficina, tripulação, combustível, horário, capacidade
  e clima influenciam a rota.
- Pesca, turismo e transporte de carga usam a mesma infraestrutura com
  prioridades diferentes.

### 6.3 Aeroporto e chegada de pessoas
- Aeroporto exige terreno plano grande, pista, terminal, equipe, energia,
  segurança e demanda; é obra cara e tardia.
- Por barco/avião podem chegar migrantes, turistas, trabalhadores e
  mercadorias; também podem sair moradores.
- Chegada depende de emprego, moradia, custo de vida, reputação da cidade e
  capacidade de transporte — não é população infinita grátis.

### 6.4 Segunda cidade e comércio entre cidades
- Outra ilha/região pode fundar segunda cidade com nome, população, governo
  local e especialização própria.
- Cidades trocam recurso/produto por estrada, ponte, barco ou avião, com
  preço, prazo, imposto/tarifa quando aplicável e risco de atraso.
- Uma cidade pode virar industrial, outra agrícola, turística ou residencial
  conforme terreno, recurso e decisões acumuladas.

## 7. Onde entra nas fases

### Fase A — Fundação técnica do modelo final (v0.66.0, entregue)
- Escala única 1u = 1 m na cidade; camada macro em km só para o mapa-múndi.
- Grade de ruas com nomes, calçadas, lotes numerados e praça central.
- Kit inicial gerado por seed; save v1 sem migração de saves antigos.
Aceite: `createWorld(seed)` gera 20 pessoas, 7 famílias, 7 casas e 10
edifícios do kit; mesma seed → mesmo kit; nenhum lote se sobrepõe; toda
casa tem frente para uma rua; save v1 carrega após reiniciar.

### Fase B — Ruas, calçadas e circulação a pé (1.0.0)
- Ruas/calçadas como dados (A* sem atalho por dentro de lote), colisão
  pessoa–pessoa, entrar/sair pela porta, pontos de espera e encontro.
Aceite: 30 dias de simulação sem pares a menos de 0,7 m fora de fila e sem
ninguém dentro de footprint de prédio; rota casa→trabalho só por
rua/calçada.

### Fase C — Economia visível e viva (em paralelo à Fase E)
- Mercado com preço dinâmico, estoque visível, escassez que aparece,
  comércio entre cidades calibrado.
Aceite: a cidade produz, vende, sente falta e se recupera sem o dinheiro
nascer do nada; o barco de comércio parte na economia viva.

### Fase D — Crescimento: a cidade sai do kit
- Casas/comércios/serviços novos por demanda; faculdade, hospital básico,
  prefeitura a partir de ~50 moradores; lotes vazios ocupados na ordem.
Aceite: a cidade dobra de tamanho por demanda, sem nada pré-montado.

### Fase E — Personagens, roupas e cidade bonita (em paralelo à Fase C)
- Novo boneco com roupa de verdade, casas/prédios/cidade com identidade,
  performance no PC de referência (GTX 1650 / 16 GB).

### Fase F — Blindagem, balanceamento e HUD final (1.4.0)
- Invariantes, varredura longa por seed, HUD final.

### Para depois da 1.4.0 (PLANO-FINAL §13)
Relevo, rio, lago e segunda ilha (terreno plano por enquanto); segunda
cidade e comércio entre cidades (o `shared/secondCity.ts` atual fica como
base, dormente); ponte, aeroporto, porto grande; governo com eleição;
religião organizada; carros, ônibus e trânsito.

## 8. Invariantes

1. Distância não é decorativa: ela entra em tempo, custo e decisão.
2. Terreno difícil não recebe prédio alto pelo mesmo preço de terreno plano.
3. Zoom afastado não pode esconder escassez importante dos relatórios.
4. Ilha nova não vira cidade sem pessoas, transporte, comida, moradia e trabalho.
5. Ponte/aeroporto não aparecem por desbloqueio; aparecem por demanda, projeto,
   financiamento, material, obra e manutenção.
6. Migração tem origem, custo, capacidade e motivo; não é torneira infinita.
7. Performance: detalhe longe é agregado; simulação importante continua no
   servidor sem depender do zoom do observador.
