# Cidade Menor — mundo, escala e formação urbana

Documento de planejamento registrado em 2026-12-11 a pedido do Isaac.
Objetivo: a formação do mundo e da cidade deve seguir a lógica da vida real,
com escala geográfica coerente, terreno que influencia construção e uma
câmera de observação em níveis, como um mapa: mundo → ilha → cidade →
bairro → rua → prédio/interior.

Este documento complementa `docs/REQUISITOS.md`. Ele não substitui as fases
atuais; organiza onde cada parte entra para não quebrar o save nem a
simulação já funcionando.

## 1. Princípios

1. **Escala real nas proporções:** distância é medida em metros/quilômetros;
   tempo de deslocamento sai da distância e da velocidade do meio usado.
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
- Definir conversão fixa entre unidade interna e metro.
- HUD mostra escala/distância conforme o zoom: metros na rua, quilômetros na
  ilha/mundo.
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
- Povoamento começa perto de água, recurso e terreno construível.
- Estradas/trilhas surgem ligando casas, trabalho, recurso e centro.
- Valor da terra sobe perto de centro, emprego, escola, transporte e vista;
  cai longe, em área alagável, poluída ou sem serviço.
- Expansão pode adensar o centro ou espalhar para fora, conforme preço,
  transporte, regra urbana e preferência das pessoas.

### 5.2 Conjuntos residenciais, vilas e condomínios
- Construtoras/famílias/governo podem projetar conjunto de casas, vila ou
  condomínio com ruas internas, praça, portaria/muro quando fizer sentido,
  água/esgoto/energia e manutenção coletiva.
- Conjunto planejado custa mais no começo, mas pode dar qualidade, segurança
  percebida e valorização.
- Construção individual espalhada pode ser mais barata no lote, mas gerar
  distância, falta de serviço e custo de transporte.

### 5.3 Casas e prédios com andares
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

### Fase 0.5 — Mundo e escala (antes da expansão urbana grande)
- Ilha/arquipélago procedural com relevo, mar, lago/rio e recursos por terreno.
- Conversão unidade→metro, distância em km e velocidade por meio de transporte.
- Câmera com scroll/zoom por níveis e detalhe agregado longe.
- Migração do save atual sem apagar a cidade existente; mundo antigo vira
  ilha/região inicial quando possível.
Aceite: gerar seeds diferentes, ver ilha(s) com relevo/água, afastar até o
arquipélago, aproximar até a rua e conferir distância/tempo coerentes.

### Fase 3 — Construção e bens (ampliação)
- Lote com declividade, solo, inundação, valor da terra e custo de preparo.
- Casa, sobrado, prédio com andares, conjunto residencial, vila e condomínio.
- Obra consome material/trabalho conforme tamanho, altura e terreno.
Aceite: demanda gera projeto; prédio alto custa mais e demora mais que casa;
conjunto planejado e casa espalhada coexistem com consequências diferentes.

### Fase 5 — Transporte, clima e emergências (ampliação)
- Estrada conforme relevo, ponte, porto/balsa/barco e aeroporto.
- Migração por barco/avião e rotas de mercadoria entre ilhas.
Aceite: pessoa/mercadoria atravessa de uma ilha a outra com tempo, custo e
capacidade; ponte só aparece após obra financiada e construída.

### Fase 7 — Conteúdo e balanceamento (ampliação)
- Segunda cidade, comércio entre cidades, especialização regional e ajuste
  fino de escala/performance com várias seeds.
Aceite: duas cidades sobrevivem, trocam recursos e contam histórias
diferentes sem travar o PC de referência.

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
