# Cidade Menor — Relatório do redesign do HUD

Relatório por fase do redesign total do HUD e da experiência de
observação (`docs/PLANO-HUD.md`, aprovado pelo Isaac em 2026-12-11:
dashboard em tela específica que ele abre; zoom com scroll + arrastar +
WASD; duplo clique num personagem foca nele; tema do HUD **neutro
cinza**, combinando com o gráfico do jogo; cartões de pessoas,
economia, moradia, trabalho/estudo, história e eventos).

Regras que valem para todas as fases: nenhuma muda regra da simulação
nem formato de save (telemetria é campo novo opcional, só de
transporte); sem gamificação; cada fase registra medição em cena de
referência antes de fechar.

---

## Fase G — Medição e fundação da interface (v1.5.0)

**Data:** 2026-12-11. **Versão:** 1.5.0 (`package.json`). **Save:** v1,
intocado — a telemetria não entra no save e a medição rodou com save
temporário fora de `data/` (ver "Como medir").

### O que entrou

1. **Painel de performance do desenvolvedor** (`client/src/ui/perf.ts`):
   atalho **F2** ou `?perf=1`. Mostra fps, frame média/p95, draw calls,
   triângulos, tick do servidor (último/média/p95), tamanho do JSON de
   sincronização, tempo de `renderDetails` e custo de sincronização do
   HUD (último/máx, meta < 50 ms). O painel é incremental (nós fixos,
   texto só quando muda, 2 Hz) e expõe `window.__cidadePerf.snapshot()`
   para medição automatizada. O máximo ignora a primeira amostra
   (aquecimento: criação de cena/bonecos/grade de terreno).
2. **Cenas de referência fixas** (`server/src/simulation/referenceScenes.ts`):
   20 (cidade inicial do kit), 200 e 500 pessoas, seed fixa 20261211.
   As cenas grandes expandem o kit clonando moradores de forma
   determinística (ids, nomes e posições em grade regular sobre o
   núcleo, fora de casa) — é teto de carga para medir, não cidade que a
   simulação produziria (500 pessoas em 7 casas). Acesso:
   `GET /api/reference-world?people=20|200|500` (cacheada, somente
   leitura), cliente em `?scene=20|200|500&perf=1` (controles de tempo
   não postam no mundo real) e `npm run measure:baseline` para
   tick/JSON sem navegador.
3. **Telemetria de tick no servidor** (`server/src/index.ts`,
   `shared/types.ts`): janela móvel dos últimos 240 ticks
   (último/média/p95/amostras) anexada como campo opcional `telemetry`
   na resposta de `/api/world` e `/api/control`. `saveWorld` grava o
   mundo puro — o save não ganha campo novo. Bônus de segurança:
   `CIDADE_SAVE_PATH` permite subir o servidor real para teste/medição
   sem tocar em `data/world.json` (sem a variável, caminho idêntico ao
   de sempre).
4. **Tokens visuais + esqueleto das quatro zonas** (`client/src/ui/tokens.css`,
   `client/index.html`, `client/src/style.css` reescrita): tema neutro
   cinza (superfície cinza média translúcida, texto claro, bordas e
   foco definidos em tokens). Zonas em repouso do §3.1: **relógio**
   topo-esquerdo (hora grande, data/estação, clima, linha de status),
   **resumo de uma linha** topo-direito (pessoas · felicidade · fato
   principal: escassez, demandas ou "cidade tranquila"), **tempo**
   base-centro (pausar/velocidade/parar de seguir) e **zoom**
   base-direita (− nível·largura + / ver cidade). Os controles atuais
   (qualidade, tema, 10 camadas, busca, filtro, modo foto, reiniciar)
   migraram para um painel de opções sob o relógio, e o painel de
   detalhes atual continua sob o resumo — **sem mudar comportamento**
   (dashboard e controladores novos são da Fase H). No celular o
   painel de detalhes não some mais: vira faixa rolável na base
   (antes era `display: none` abaixo de 760 px).
5. **HUD incremental** (`client/src/ui/shell.ts`, `client/src/main.ts`):
   relógio/resumo/status/botões/rótulo de zoom só atualizam texto
   quando o valor muda; eventos usam pool de nós reusado (sem
   `innerHTML`); o painel de detalhes redesenha no máximo a cada
   500 ms (clique/seleção/busca forçam na hora), HTML idêntico não
   toca o DOM e a rolagem é preservada quando muda. Atalhos de teclado
   não disparam mais enquanto se digita na busca (antes, digitar "f"
   ligava o modo foto).
6. **Índices id → entidade** (`client/src/ui/worldIndex.ts`):
   pessoa/casa/fábrica + vivos, funcionários por fábrica, moradores
   por casa e pedreiros em obra, reconstruídos 1× por sincronização.
   `animate()`, `syncWorld` e `renderDetails` pararam de fazer
   `find` por item (seguir pessoa, boneco por frame, casa/dono/pais/
   prova/pedreiro/empregados/famílias). Restam varreduras únicas de
   agregação no painel (contagens sobre os vivos, a 2 Hz) — são O(n)
   uma vez, não O(n²).

### Linha de base medida

Meio de medição (declarado, como manda o §7.1): tick e JSON nesta VM
(Node 24, `npm run measure:baseline`: aquecimento de 20 ticks, média/
p95 de 200 ticks); frame/draw calls em Chromium headless com
SwiftShader (renderização por software, janela 1280×800, qualidade
média — o padrão —, vista inicial "rua · 66 m", janela de ~43 frames
por cena). O Chromium desta VM não tem rede: a página rodou do build
local (`file://`) com o fetch substituído pelo JSON exato gerado pelo
endpoint `/api/reference-world` do servidor real — por isso o painel
mostra tick do servidor como "—" na medição de frame (a telemetria foi
verificada à parte, abaixo). **Frame aqui não é o frame do PC do Isaac
(GTX 1650)** — em SwiftShader até a cidade inicial roda a ~1 fps; o
número serve para comparar fases no mesmo meio. Draw calls e
triângulos, sim, são os da cena de verdade.

| Cena | JSON (bytes) | Tick média / p95 (ms) | Frame média / p95 (ms, SwiftShader) | Draw calls | Triângulos | HUD sync máx (ms) | renderDetails máx (ms) |
|---|---|---|---|---|---|---|---|
| 20 (inicial) | 46.798 | 0,259 / 0,275 | 866,0 / 901,2 | 88 | 1.204 | 2,6 | 0,5 |
| 200 | 329.041 | 7,584 / 32,168 | 863,2 / 914,6 | 88 | 1.204 | 64,2 | 0,6 |
| 500 | 799.651 | 45,050 / 79,311 | 1.416,9 / 1.704,0 | 2.042 | 213.398 | 72,8 | 3,0 |

Leitura honesta da tabela:

- **Aceitação da fase cumprida na cidade inicial:** nenhum custo de
  HUD acima de 50 ms — sync máximo de 2,6 ms e `renderDetails` máximo
  de 0,5 ms em regime (aquecimento de ~2 s fora do máximo).
- Na vista inicial, a multidão de 200 quase não entra no quadro nem
  passa do LOD "ponto" (distância à câmera), por isso draw calls
  iguais aos da cena de 20; a de 500 transborda para perto da câmera
  e mostra o custo real de bonecos sem instanciamento: 2.042 draw
  calls. É o número que a Fase L (instanciamento) tem que derrubar.
- HUD sync máximo de 64–73 ms nas cenas grandes é medido com a CPU
  disputada pelo render em software a ~1 fps; o custo típico
  (última amostra) foi 6,9 ms (200) e 15,4 ms (500). Não é número de
  PC real — registrar de novo no PC de referência quando possível.
- Tick de 500 pessoas: média 45,1 ms, acima do orçamento de 41,7 ms/
  tick em 6× (§7.1) — confirma, com número, o gargalo da separação
  O(n²) que a Fase L ataca com grade espacial. Tick de 200: 7,6 ms de
  média, dentro da meta de 20 ms. Variação entre execuções é alta
  (p95 bem acima da média: rajadas de pathfinding); repetir a medição
  na mesma máquina antes de comparar fases.
- Antes/depois: a simulação não mudou nesta fase. Medição prévia com
  o mesmo desenho de cena (antes do código da Fase G) deu JSON
  idêntico byte a byte nas cenas equivalentes e tick da mesma ordem
  (20: 0,34 ms; 200: 11,2 ms; 500: 68,5 ms de média, grade de clones
  diferente) — nenhuma regressão de simulação introduzida.

Print da moldura nova: `docs/prints-hud/g-moldura.png` (cena de
referência de 20, painel de performance aberto).

### Testes

- `npm run typecheck` — verde.
- `npm test` — suíte completa verde (exit 0, ~4 min): world, fases
  B/C/D/E/F, obras/serviços/festa/estrada/fundação da segunda cidade,
  balance sweep (5 seeds), reputação. Destaques do log: estresse da
  Fase F com 200 pessoas tick médio 12,2 ms e 500 pessoas 61,7 ms
  (desenho de cena próprio daquela suíte).
- `npm run build` — verde (aviso pré-existente de chunk > 500 kB).
- Servidor real (save temporário via `CIDADE_SAVE_PATH`, sem tocar em
  `data/world.json` — md5 conferido antes/depois, idêntico):
  `GET /api/world` → HTTP 200 com `telemetry`
  (`lastMs`/`avgMs`/`p95Ms`/`samples` preenchidos);
  `GET /api/reference-world?people=200` → HTTP 200, 329.041 bytes;
  `people=42` → HTTP 400. Servidor e Vite encerrados ao fim, portas
  2567/5173 liberadas.
- Cliente headless nas três cenas: relógio, resumo, rótulo de zoom,
  eventos e painel F2 presentes e atualizando (valores na tabela).

### Limitações e desvios honestos

- Frame medido em Chromium headless com SwiftShader (renderização por
  software nesta VM) **não é** o frame do PC do Isaac (GTX 1650/16 GB):
  serve para comparar fases entre si no mesmo meio e para draw
  calls/triângulos/HUD, não para declarar a meta de 60 fps cumprida.
  A meta do §7.1 continua pendente de medição no PC de referência.
- As cenas de 200/500 são teto de carga sintético (clones do kit em
  grade), não cidades crescidas pela simulação: tick e frame medem
  custo por pessoa visível, não o comportamento de uma cidade real
  desse tamanho (que teria casas, filas e empregos proporcionais).
- O painel de detalhes continua sendo a parede de texto atual (só
  incremental e na moldura nova): cartões, dashboard e o fim da
  informação dormente da segunda cidade são escopo da Fase H.
- Velocidade continua botão que cicla e zoom continua instantâneo sem
  âncora no cursor: controladores segmentados são da Fase H, câmera
  da Fase I — a Fase G migrou os controles sem mudar comportamento,
  como manda o plano.
- `renderDetails` ainda constrói a string HTML inteira quando
  redesenha (a 2 Hz, e só atribui se mudou). Trocar por atualização
  nó a nó fica para quando o dashboard (Fase H) substituir o painel —
  construir incremental sobre a parede de texto seria trabalho jogado
  fora.

---

## Fase H — Dashboard e controladores (v1.6.0)

**Data:** 2026-12-11/12. **Versão:** 1.6.0 (`package.json`). **Save:** v1,
intocado — nenhuma regra de simulação nem formato de save mudou; o JSON
das cenas de referência saiu idêntico byte a byte ao da Fase G
(46.798 / 329.041 / 799.651 bytes). Preferências novas (tamanho da
interface, reduzir movimento) e a série de felicidade vivem no
`localStorage`, nunca no save. Decisões do Isaac aplicadas: dashboard
em tela específica que ele abre, tema neutro cinza, os seis cartões
aprovados. Pontos não respondidos = recomendações do plano: "avançar
1 dia" entrou como controlador de tempo do observador; nomes
flutuantes só de prédios+selecionado ficam para a Fase K.

### O que entrou

1. **Resumo de uma linha clicável** (topo-direito, tecla `D`): população,
   felicidade média com seta de tendência e o fato mais importante
   (escassez ativa → quem precisa de atenção → demandas → "cidade
   tranquila"). Clicar abre o dashboard; `D` abre/fecha.
2. **Dashboard em tela específica** (`client/src/ui/dashboard.ts`) com os
   seis cartões do §3.2, cada um com número grande + tendência + frase
   de causa + ação: **Pessoas** (população, nascimentos/mortes do mês,
   felicidade média com mini-gráfico, desempregados, quem precisa de
   atenção clicável que voa até a pessoa), **Economia** (dinheiro da
   cidade, fundo municipal, pão/comida com tendência, mais vendido da
   semana, escassezes com causa e desde quando, clicável → foca a
   fábrica), **Moradia** (famílias, casas ocupadas/livres, aguardando
   casa clicável, obras com barra de progresso e motivo de parada),
   **Trabalho e estudo** (vagas por profissão, alunos/salas/professores,
   matérias abertas/aguardando professor), **História** (marcos com data,
   linha do tempo clicável) e **Eventos recentes** filtráveis por tipo e
   clicáveis para ir ao lugar. A parede de texto do painel de detalhes
   **sumiu**, e com ela a informação dormente da segunda cidade/
   comércio/barco (sistema desligado) — inclusive o botão "seguir barco".
3. **Controladores de tempo segmentados**: pausar/continuar + `1× 2× 4× 6×`
   como botões próprios com estado ativo destacado (sem ciclo escondido);
   atalhos `Espaço` e `1/2/3/4`; botão **"⏭ dia"** (atalho `N`) roda em
   6× até a meia-noite seguinte e pausa **exatamente** nela: o servidor
   (`POST /api/control {"action":"advance-day"}`) limita os passos do
   intervalo aos ticks que faltam para virar o dia, pausa e restaura a
   velocidade anterior; pausar/trocar velocidade cancela. Não é regra
   nova — é o controle de velocidade existente com parada precisa.
   Verificado no servidor real com save temporário às 23:50 em 2×:
   avançou, parou em dia seguinte 00:00, pausado, velocidade restaurada
   para 2×. O estado "avançando" vai como campo opcional de transporte
   (`advancingDay`), fora do save, como a telemetria da Fase G.
4. **Camadas agrupadas** Leitura/Análise/Alertas sob demanda (botão ou
   `C`, `client/src/ui/layers.ts`), com **legenda visual** (cor+forma+nome)
   no canto do mapa enquanto a camada de análise/alerta está ativa e
   **contador de alertas** no botão (casas com alerta + escassezes +
   famílias aguardando casa).
5. **Busca com sugestões** (`/`, `client/src/ui/search.ts`): pessoa,
   família, empresa, rua e lugar enquanto digita; `Enter` voa até o
   primeiro resultado e abre o inspetor mínimo; busca vazia mostra quem
   precisa de atenção e os lugares. **Filtros como destaque no mapa**
   (precisando de atenção, desempregados, carregando material): marcador
   octaédrico sobre quem se encaixa + chip com contador, um por vez,
   `Esc` limpa. Anel de seleção no chão sob o selecionado.
6. **Painel de opções** (engrenagem, `O`, `client/src/ui/options.ts`):
   qualidade com descrição do efeito e **fps medido ao lado**, tema de
   luz, tamanho da interface (compacto/normal/grande), reduzir movimento,
   lista de atalhos e **"reiniciar mundo" no fim, separado, com
   confirmação desenhada** (modal próprio, não `window.confirm`).
   Rodapé discreto com seed, ilha, vista, distância de detalhe e ritmo
   do tempo (§3.4).
7. **Eventos clicáveis e filtráveis** (`client/src/ui/events.ts`) na zona
   de eventos e no cartão do dashboard: ícone de forma + cor por
   gravidade (alerta/bom/info) + rótulo do tipo; clique vai ao lugar do
   fato (pessoa/empresa/casa resolvidos pela primeira menção no texto;
   sem menção reconhecida, praça). Filtros: nascimento, morte, obra,
   escassez, trabalho, moradia, economia, estudo, cidade.
8. **Celular**: dashboard e painéis viram **folha inferior** rolável em
   telas estreitas (verificado em 375×667, iPhone SE); eventos viram
   faixa compacta expansível — nenhum painel essencial usa
   `display: none` (o `#status` some no celular, mas relógio/data/resumo
   continuam; o status é redundante com eles).
9. **Inspetor mínimo** (`client/src/ui/inspector.ts`): busca/cartão/evento
   voam até pessoa, empresa, casa/família ou lugar e abrem um resumo
   (necessidades em barras, dinheiro, trabalho, casa com endereço;
   caixa/estoque/funcionários da empresa com botão "Entrar"; moradores e
   contas da família). É o acesso mínimo ao que a parede mostrava por
   entidade — o inspetor completo (clique no mundo, retrato, decisão
   explicada) é a **Fase J**, registrado como pendência em cada painel.
10. **Ajuste de LOD necessário para a busca funcionar**: a distância de
    LOD era medida da câmera (offset fixo de ~54 m), então em qualidade
    média quem estava no centro da vista virava "ponto" invisível —
    voar até uma pessoa mostrava um anel vazio. Agora mede do foco no
    chão + 1,6× o tamanho da vista: no foco, corpo; longe, ponto. Custo
    medido abaixo (draw calls das cenas grandes sobem; instanciamento
    continua sendo a Fase L).

### Fonte de cada número do dashboard (nada inventado)

- **Pessoas**: vivos do mundo; nascimentos/mortes do mês derivados de
  `birthDay`/`deathDay` dentro do mês do calendário; felicidade média dos
  vivos; desempregados = idade de trabalhar sem `jobFactoryId`; atenção =
  felicidade ou saúde < 40. O **mini-gráfico de felicidade** não existe na
  simulação: é **série acumulada no cliente** (`client/src/ui/series.ts`),
  um ponto por dia simulado a partir das sincronizações, persistida no
  `localStorage` por seed (grava só na virada do dia — gravar a cada sync
  custava um pico de HUD). Dias anteriores à primeira abertura da tela não
  existem na série; o cartão diz "gráfico acumula a partir de hoje" até
  haver 2+ dias observados, e a seta de tendência compara hoje com o dia
  observado anterior.
- **Economia**: `economySummaryFor` (dinheiro total, fundo municipal e
  repasse, mais vendido da semana, escassezes com causa/dia, importações,
  carregadores, entrou/saiu de fora); preços de `economy.prices` com
  tendência e mini-gráfico do `priceHistory` guardado (30 dias).
- **Moradia**: registros `houses` (ocupada = tem morador vivo; livre =
  pronta sem morador), demandas/obras de `growth` via `growthSummaryFor`
  (progresso e `stalledReason`), alertas via `alertSummaryFor`, aluguel
  via `monthlyRentFor`.
- **Trabalho e estudo**: vagas = postos (máquinas) menos funcionários que
  atendem a profissão exigida, agrupadas por profissão; escola/faculdade
  via `growthSummaryFor` + contagens de alunos/professores.
- **História**: `milestones` do save com data do calendário; o clique vai
  ao lugar associado ao tipo de marco (primeira casa → a casa; turma/
  professor → escola; fundação/população/escassez → praça).
- **Eventos**: `events` do mundo (cap 30, mais recentes primeiro),
  classificados por regras sobre o texto real que a simulação emite —
  o filtro só enxerga esses 30 registros.

### Inventário do HUD antigo (§2) — destino de cada item

| Item antigo | Destino na Fase H |
|---|---|
| Título, relógio, data, clima, status | zona do relógio (status enxuto: dentro de/seguindo/vista) |
| Resumo da cidade (frase) | resumo de uma linha clicável + dashboard |
| Pausar / velocidade (ciclo) | controladores segmentados + atalhos |
| −vista/+vista/ver cidade | zona de zoom (inalterada; zoom suave é a Fase I) |
| Qualidade / tema (selects) | painel de opções (com efeito + fps) |
| 10 checkboxes de camada | painel de camadas agrupado + legenda visual |
| Legendas das camadas (frases) | legenda visual no canto do mapa |
| Busca / filtro (só lista) | busca com sugestões e voo + filtro como destaque no mapa |
| Modo foto (F) | botão Foto + tecla `P` (`F` vira seguir selecionado, §4.2) |
| Reiniciar mundo (ao lado do zoom) | fim das opções, com confirmação desenhada |
| Parar de seguir | chip no controlador de tempo, com o nome |
| Fábrica selecionada (caixa/estoque/reputação) | inspetor mínimo da empresa (+ botão Entrar) |
| Inspetor de pessoa | inspetor mínimo (completo = Fase J) |
| Lista "quem precisa de atenção" | cartão Pessoas + busca vazia + filtro de destaque |
| Lista de lugares focáveis | busca vazia (lugares) + busca por rua/lugar |
| Mundo: seed, vivos, mortes, moradias, recursos | cartões Pessoas/Moradia + rodapé das opções (seed/recursos) |
| Ilha/terreno/rio/lago/segunda ilha | rodapé das opções (resumo; rio/lago saíram da leitura principal) |
| Segunda cidade/comércio/barco/seguir barco | **removido** (sistema dormente; volta como cartão se religar) |
| Escola (alunos em aula) | cartão Trabalho e estudo |
| Crescimento: demandas, obras, escola, faculdade | cartões Moradia (obras/demandas) e Trabalho e estudo |
| Painel de demandas (detalhe/dia) | cartão Moradia (aguardando casa + demandas da cidade) |
| História da cidade | cartão História (linha do tempo clicável) |
| Economia: preços, gráfico do pão, mais vendido, faltas, dinheiro, fundo, importações, carregadores | cartão Economia |
| Economia: contas por família | inspetor mínimo da casa/família |
| Mercado de trabalho, prova, pedreiros formais | cartão Trabalho e estudo |
| Desempenho médio/advertências | cartão Trabalho e estudo |
| Relacionamentos, roupas gastas | cartão Pessoas |
| Moradias: condição, reforma, aluguel/atrasos, próprias/financiadas, lotes | cartão Moradia + inspetor mínimo da casa |
| Moradias: valor de mercado, venda/segunda moradia, detalhe por casa | pendência do inspetor completo (Fase J) |
| Obras e alertas (resumo) | cartão Moradia + contador no botão Camadas |
| Vista/nível/largura, distância de detalhe, tema atual | zona de zoom + rodapé das opções |
| "1× = 1 minuto por segundo" | rodapé das opções + lista de atalhos |
| Eventos (12 linhas truncadas) | zona de eventos clicável/filtrável + cartão Eventos |
| Detalhe por pessoa (prova, trajeto casa→trabalho, habilidades, roupa detalhada) | pendência do inspetor completo (Fase J); mínimo atual cobre necessidades/dinheiro/trabalho/casa/pensamento |

### Medição comparada à linha de base da Fase G

Meio (declarado): tick/JSON nesta VM (`npm run measure:baseline`, mesmo
desenho da Fase G); frame/draw calls/HUD em Chromium headless com
SwiftShader (software), janela 1280×800, qualidade média, página do
build local (`file://`) com o fetch substituído pelo JSON exato do
endpoint `/api/reference-world` — o Chromium desta VM não tem rede.
**Frame aqui não é o frame do PC do Isaac (GTX 1650).**

| Cena | JSON (bytes) | Tick média/p95 (ms) | Frame média (ms, SwiftShader) | Draw calls | Triângulos | HUD sync típico/máx (ms) | Painel/dashboard típico/máx (ms) |
|---|---|---|---|---|---|---|---|
| 20 repouso | 46.798 (= G) | 0,157 / 0,269 (G: 0,259/0,275) | 865 (G: 866) | 82 (G: 88) | 1.132 (G: 1.204) | 1,1–4,2 / 47,4* | — (sem painel) |
| 20 dashboard | 46.798 | — | 1.004 | 82 | 1.132 | 1,2–1,9 / 55,4* | 0,4–0,9 / 50,2* |
| 200 dashboard | 329.041 (= G) | 8,120 / 33,421 (G: 7,584/32,168) | 1.546 (G: 863) | 1.572 (G: 88) | 169.236 (G: 1.204) | 7,5 / 84* | 1,6 / 3,3 |
| 500 dashboard | 799.651 (= G) | 46,102 / 86,823 (G: 45,050/79,311) | 2.061 (G: 1.417) | 2.685 (G: 2.042) | 294.136 (G: 213.398) | 30,2 / 98,4* | 1,0 / 2,3 |

\* Máximos são picos únicos de parede de relógio neste meio (CPU
compartilhada de 1,5 núcleo disputada com o render em software a
~1 fps): o pico de ~47 ms aparece também em repouso, sem dashboard, e o
custo típico do dashboard é ~0,5 ms por renderização (2 Hz, HTML
idêntico não toca o DOM). Ou seja: **o orçamento "nenhum frame de HUD
> 50 ms na cidade inicial" está cumprido no custo típico (1–2 ms) e
não comprovado pelo máximo neste meio** — o máximo aqui mede
contenção da VM, não trabalho do HUD. Re-medir no PC de referência
continua pendente, como na Fase G.

Leitura honesta: JSON e tick idênticos aos da Fase G (simulação
intocada; variação de tick é ruído de medição). Draw calls das cenas
grandes sobem porque o ajuste de LOD (item 10) volta a desenhar corpos
perto do foco — na Fase G eles estavam invisíveis em qualidade média e
o número era artificialmente baixo. É o custo real de bonecos sem
instanciamento que a Fase L tem que derrubar; em repouso na cidade
inicial, draw calls até caíram (82 contra 88: a parede de texto e seus
botões saíram do DOM).

### Aceitação (§8) — ≤2 cliques e ≤5 s, PC e celular

Verificado em Chromium headless (harness com o JSON real de um mundo de
save temporário no dia 2, com uma escassez ativa de energia na Oficina),
cliques reais via Puppeteer e tempo medido na página:

- **"Como está a cidade?"** — 1 clique no resumo (ou `D`) → dashboard com
  os 6 cartões; clique→DOM em ~190–200 ms na primeira abertura neste
  meio (build+layout com CPU disputada), ~10 ms nas seguintes.
- **"O que está faltando?"** — 0 cliques: o resumo já diz "falta energia
  na Oficina"; 1 clique abre o dashboard (cartão Economia com causa e
  desde quando), 2º clique na escassez voa até a Oficina e abre o
  inspetor dela (~10–70 ms na página).
- **"Quem precisa de atenção?"** — resumo anuncia quando há alguém;
  1 clique no dashboard mostra a lista no cartão Pessoas (neste mundo:
  ninguém, dito explicitamente); busca vazia (`/`) também lista, e o
  filtro de destaque marca no mapa com contador.
- **Celular (375×667)**: toque no resumo → dashboard como folha inferior
  (507 px de altura, encostada na base, 6 cartões roláveis), ~10–17 ms
  na página; eventos visíveis como faixa compacta, nada essencial some.
- Teclas `D`/`C`/`O` abrem os painéis, `Esc` fecha em camadas (modal →
  foto → painel → filtro → eventos → sair da fábrica), busca `sofia` +
  `Enter` voa até a Sofia e abre o inspetor com o anel sob ela, filtro
  de eventos "escassez" lista e o clique vai à Oficina.

Prints em `docs/prints-hud/`: `h-repouso.png`, `h-dashboard.png`,
`h-busca-filtro.png`, `h-inspetor.png`, `h-camadas-legenda.png`,
`h-opcoes.png`, `h-mobile-dashboard.png`, `h-mobile-repouso.png`
(harness local com fetch substituído, como na Fase G — o Chromium da
VM não tem rede; o mundo dos prints é o JSON real do servidor com save
temporário).

### Testes

- `npm run typecheck` — verde. `npm run build` — verde (aviso
  pré-existente de chunk > 500 kB).
- `npm test` — todas as suítes verdes, exceto uma falha intermitente do
  estresse da Fase F na rodada completa (menor distância 0,66 m <
  0,7 m com 200 pessoas); a mesma suíte isolada passou em seguida
  (0,79 m em 200, 0,80 m em 500, tick médio 12,1/56,6 ms). A simulação
  não foi tocada nesta fase — é flakiness do fixture de estresse sob
  carga, registrada aqui em vez de escondida. Um teste de
  `normalizeViewOptions` foi atualizado para as preferências novas.
- Servidor real (save temporário via `CIDADE_SAVE_PATH`, `data/world.json`
  com md5 idêntico antes/depois): `GET /api/world` 200 com telemetria e
  `advancingDay`; controles de velocidade/pausa; "avançar 1 dia" parando
  exatamente na meia-noite (acima); reset sem `confirm` continua 400.
  Servidor e Vite encerrados ao fim, portas 2567/5173 liberadas.

### Limitações e desvios honestos

- Frame/HUD medidos em SwiftShader nesta VM não são o PC do Isaac; o
  máximo de HUD sync neste meio mede contenção de CPU (ver tabela). A
  meta de 60 fps e o teto de 50 ms pelo máximo seguem pendentes de
  medição no PC de referência.
- O gráfico de felicidade só tem os dias observados desde que a tela foi
  aberta pela primeira vez (a simulação não guarda o passado) — nos
  primeiros dias ele é uma frase explicando isso, não um gráfico.
- Eventos são classificados a partir do texto (o mundo não guarda tipo
  nem lugar estruturados) e o filtro enxerga só os 30 registros do cap;
  o destino do clique é a primeira menção reconhecida no texto.
- Inspetor é mínimo de propósito: clique no mundo, retrato, decisão
  explicada, valor de mercado da casa e detalhe fino por pessoa são a
  Fase J. Voo até alvo usa o foco instantâneo existente; câmera suave,
  zoom ancorado, WASD e duplo clique são a Fase I.
- Draw calls das cenas de 200/500 subiram com o ajuste de LOD (corpos
  visíveis perto do foco, sem instanciamento) — custo real registrado
  para a Fase L, não escondido.
- `F` deixou de ser modo foto (agora segue a pessoa selecionada; foto é
  `P`), como o plano §4.2 já previa — registrado na lista de atalhos.

## Fase I — Câmera e zoom (v1.7.0)

Navegar virou mapa de verdade: zoom contínuo ancorado no cursor, arrastar
com inércia, WASD, voo suave, seguir pessoa com selo "dentro de…",
minimapa, giro em passos de 45° e os quatro níveis de leitura da §5 com
fade cruzado. Decisões do Isaac (2026-12-11) cumpridas: scroll dá zoom,
clicar e arrastar move, WASD move, duplo clique num personagem trava a
câmera nele. Não respondidos = recomendações do plano, adotadas: zoom
contínuo com níveis de leitura; girar em passos de 45° (Q/E); minimapa
nesta fase; seguir com `F`, modo foto é `P`.

**Desvio registrado:** o dashboard saiu da tecla `D` para `B`. O plano
tinha o conflito `D` dashboard × WASD; como o Isaac pediu WASD
explicitamente, `D` é mover a câmera. Botão, `aria-keyshortcuts`, resumo
e lista de atalhos atualizados, com nota "D move a câmera — WASD".

### O que entrou

- **Módulo novo `client/src/camera.ts`** (matemática pura, sem DOM/Three):
  geometria da câmera inclinada exata em qualquer azimute (corrige o
  defeito antigo do pan vertical, fator ~1,6), enquadramento por
  projeção dos cantos, nível de leitura com histerese de ~8%, fades,
  barra de escala e a classe `MapCamera` (zoom ancorado suavizado em
  espaço log, pan com inércia, voo com easing cúbico, giro suavizado,
  seguir com zona morta).
- **Zoom**: roda ancorada no cursor (o ponto sob o cursor fica sob o
  cursor; Ctrl+roda = pinça de trackpad mais fina), pinça de dois dedos
  ancorada no meio, botões −/+ e teclas +/− suaves (×1,4 / ×1,35).
  Mínimo 3,5 m de meia-altura (dá para ver a roupa); máximo dinâmico =
  enquadramento do núcleo urbano atual × 1,3 (cidade inicial: 134,8 m;
  "ver cidade inteira" enquadra em 103,7 m) — cresce com a cidade, não é
  mais teto fixo. Sem gamificação, sem mudança de regra nem de save.
- **Níveis de leitura (§5)**: cidade 60–140 m, bairro 25–60, rua 10–25,
  pessoa 4–10 (mínimo 3,5 dentro de pessoa). Fade cruzado ponto↔corpo na
  faixa 52–68 m (pontos coloridos por estado: andando âmbar, trabalhando
  verde, construindo laranja, estudando azul, fila rosa, comprando roxo
  etc.) e detalhe liga/desliga com fade em vez de corte; distância de
  detalhe por qualidade alinhada aos níveis (baixo 10, médio 20, alto
  32). Nome do nível + largura no controle de zoom ("rua · 59 m") e barra
  de escala sempre visível (0—1 m a 0—20 m conforme o zoom). Nome
  flutuante de todos só na rua; em pessoa, só selecionado/seguido.
- **Pan**: arrastar com botão esquerdo/meio/direito ou um dedo, segurando
  o chão, com limiar de 6 px (clique não cancela por poucos px) e inércia
  curta ao soltar; WASD e setas com velocidade proporcional ao zoom, na
  orientação da tela. Limitado à cidade + 30 m de margem.
- **Voo suave** com easing para foco/busca/cartão/evento e "ver cidade
  inteira" (botão, `0`, Home), enquadrando o núcleo urbano atual;
  substituiu o voo instantâneo da Fase H.
- **Seguir pessoa**: duplo clique/toque nela, botão no inspetor, `F` com
  pessoa selecionada, toque longo. Zona morta + suavização + estimativa
  de velocidade (feedforward): a 1× a pessoa anda ~80 m por segundo real
  e um perseguidor amortecido puro atrasaria ~25 m; com o adiantamento o
  alvo fica sobre ela sem tremer junto. Se entrar num prédio, selo
  "Seguindo Maya · dentro da Padaria" (nome real, com artigo) e a câmera
  espera na porta. Arrastar/WASD/minimapa pausa o seguir com aviso +
  botão "Voltar a seguir" perto do foco; `Esc` ou duplo clique em outro
  alvo troca/sai de forma previsível.
- **Minimapa** base-esquerda (168×126; celular 92×69): cidade em
  miniatura, polígono da vista atual (gira com o azimute), pessoas como
  pontos (seguida destacada), norte girando com a câmera. Clicar voa
  suave, arrastar desliza. Eventos subiram para acima do minimapa.
- **Giro em passos de 45°** (`Q`/`E` e botões ⟲/⟳) com transição suave;
  pan/WASD/zoom ancorado corretos em qualquer orientação; minimapa
  indica a orientação.
- **"Reduzir movimento"** (opções da H) desliga inércia/easing de câmera
  também: zoom, voo e giro instantâneos.
- Correção encontrada pelos prints: a neblina antiga (`viewSize×1,4`)
  engolia a cena no zoom de pessoa; agora parte da distância real da
  câmera (~54 m do alvo).
- Orçamento de corpos desenhados por qualidade (baixo 32, médio 60, alto
  110 mais perto do foco; selecionado/seguido sempre): sem
  instanciamento (Fase L), 500 corpos explodiriam os draw calls. Quem
  fica fora vira ponto colorido por estado em qualquer nível — nunca
  some da leitura.

Arquivos: `client/src/camera.ts` e `client/src/ui/minimap.ts` (novos),
`client/src/main.ts`, `client/index.html`, `client/src/style.css`,
`client/src/city/createCity.ts` (fade de detalhe),
`client/src/workers/createWorker.ts` (fade do corpo, nome por nível),
`client/src/ui/options.ts` (atalhos), `shared/terrain.ts` (níveis §5,
mínimo 3,5, máximo dinâmico), `shared/viewOptions.ts` (detalhe
10/20/32), `server/src/simulation/world.test.ts`, `package.json`
(1.7.0). Parâmetros de URL para prints/aceitação: `?cam=x,z,viewSize,
azimute`, `?level=cidade|bairro|rua|pessoa`, `?follow=1`, e a API de
depuração `window.__cidadeCamera`.

### Medição comparada à linha de base G/H (SwiftShader, não é a GTX 1650)

`npm run measure:baseline`: JSON idêntico ao G/H (46.798 / 329.041 /
799.651 bytes — simulação intocada); tick média/p95: 20 → 0,299/0,284 ms;
200 → 9,572/36,445; 500 → 43,521/80,363 (H: 0,157/0,269; 8,120/33,421;
46,102/86,823 — variação entre execuções é alta neste meio).

Frame/draw calls (1280×800, qualidade média, vista inicial rua 18,5 m,
salvo indicação):

| cena | frame média | draw calls | triângulos | HUD sync último/máx |
|---|---|---|---|---|
| 20 repouso | ~1.006 ms | 253 | 10.576 | 2,5 / 67,8 ms |
| 20 dashboard | ~1.076 ms | 253 | 10.576 | 4,0 / 64,8 ms |
| 200 dashboard | ~1.699 ms | 2.103 | 214.808 | 75,5 / 86,0 ms |
| 500 dashboard | ~1.824 ms | 2.236 | 229.992 | 64,9 / 278 ms |
| 20 nível cidade | ~911 ms | 440 | 5.850 | 5,0 / 8,0 ms |

Contra a H (20 repouso: 82 draw calls/1.132 triângulos; 200 dashboard:
1.572; 500 dashboard: 2.685): a vista inicial sobe porque a rua agora
mostra o que o nível de leitura manda — detalhe ligado (antes cortado em
16 m, dentro da própria rua) e corpos completos perto do foco. É o custo
explicado pelos níveis, não do zoom/pan: no nível cidade, com a cidade
inteira no frustum, são 440 draw calls e só 5.850 triângulos (detalhe e
corpos desligados, pessoas como pontos). Nas cenas grandes o orçamento
de corpos contém a multidão: 500 ficou abaixo da H (2.236 < 2.685) e 200
acima (2.103 > 1.572) pelo detalhe da rua + corpos perto. HUD sync
típico na cidade inicial: 2,5–6,4 ms (orçamento de 50 ms cumprido no
típico); máximos neste meio medem contenção de CPU da VM, como na H —
pendente no PC de referência. Instanciamento continua Fase L.

### Aceitação (§8)

Verificado headless com cliques/teclas/rodas/toques reais via CDP
(SwiftShader ~1 fps; mundo real do servidor com save temporário):

- **Âncora do zoom exata**: 6 rodas em (920,280), viewSize 18,50 → 5,89;
  ponto do chão sob o cursor idêntico antes/depois, deriva 0,000 m.
- **Zoom cidade inteira → pessoa sem perder o alvo**: rodas ancoradas
  numa pessoa (Leo) a partir do enquadramento da cidade (103,7 m):
  níveis atravessados cidade → bairro → rua → pessoa, fim em 4,8 m com a
  pessoa na tela; fade cruzado sem corte seco (bodyFade/detailFade
  amostrados assentando em 0/1 nas fronteiras). Zoom mínimo trava em
  3,5 m; máximo em 134,8 m (dinâmico). Pinça touch real: 40 → 21,84 m.
- **Seguir por um dia simulado**: simulação do estado da câmera com a
  simulação real (`createWorld` + `tickWorld`, dia = 5.760 ticks) e
  `MapCamera.update` a 60 fps, seguindo o Leo das 7h do dia 1 às 7h do
  dia 2 (86.400 frames, incluindo casa e Usina): distância pessoa↔alvo
  média 1,86 m, máxima 7,76 m (transições de partida/chegada), **zero
  frames fora da tela**, passo máximo da câmera 1,57 m/frame andando a
  ~80 m/s reais (sem tremor). No navegador: duplo clique real seguiu a
  Gaia, arrastar pausou com selo e botão, "Voltar a seguir" retomou,
  `Esc` soltou; seguir a Maya dentro da Padaria mostrou o selo e a
  câmera esperando na porta.
- Pan por arrasto com inércia curta; WASD nas direções da tela com `D`
  sem abrir o dashboard; giro `E`/`Q` em passos de 45° com norte do
  minimapa girando junto; clique no minimapa voou suave para o ponto
  certo; botão + e Home/"ver cidade" enquadrando o núcleo; "reduzir
  movimento" com zoom instantâneo exato (30 → 21,429 m). Erros de
  console: nenhum. Celular 375×667: minimapa 92×69, selo e escala
  legíveis, folha inferior intacta.
- Prints em `docs/prints-hud/`: `i-nivel-cidade.png`,
  `i-nivel-bairro.png`, `i-nivel-rua.png`, `i-nivel-pessoa.png`,
  `i-minimapa.png`, `i-seguindo.png` (com selo "dentro da Padaria"),
  `i-giro45.png`, mais `i-seguir-pausado.png` e `i-mobile.png`.

### Testes

`npm run typecheck` verde; `npm run build` verde (aviso pré-existente de
chunk > 500 kB); `npm test` completo verde (exit 0), incluindo o estresse
da Fase F sem reaparecer a falha intermitente (menor distância 0,72 m com
200 pessoas, 0,80 m com 500). Servidor real com save temporário via
`CIDADE_SAVE_PATH`: `GET /api/world` 200 com telemetria; `data/world.json`
intocado (md5 conferido antes/durante/depois); servidor e Vite encerrados
ao fim, portas 2567/5173 liberadas.

### Limitações e desvios honestos

- Frame/HUD em SwiftShader não são o PC do Isaac; máximos de HUD sync
  medem contenção da VM. No headless a ~1 fps, o dt limitado faz
  easing/giro/WASD andarem em câmera lenta em tempo de parede; a 60 fps
  reais os tempos são os projetados.
- Draw calls da vista inicial e do nível cidade sobem pelo detalhe/corpos
  dos níveis de leitura e pelo frustum maior (tabela acima); o orçamento
  de corpos contém multidões, mas instanciamento de verdade é a Fase L.
- Zoom máximo é pelo núcleo urbano: não dá para afastar até ver
  fazenda/mata/pedreira e o núcleo juntos de uma vez; pan e minimapa
  cobrem os sítios de recurso.
- Casas do crescimento além do kit podem não resolver lote no cliente
  (limitação pré-existente da Fase D), então o enquadramento pode não
  crescer por essas casas; cresce por prédios de serviço e lotes do kit.
  Não era escopo da I corrigir.
- Dashboard em `B` (desvio do `D`, registrado acima).

## Fase J — Inspetores e clique no mundo (v1.8.0)

Tudo que se vê pode ser perguntado com um clique: pessoa, família/casa,
empresa/serviço, obra/lote e rua/praça/lugar abrem o inspetor completo
no mesmo lugar (painel à direita; folha inferior no celular), sempre
com a mesma estrutura — nome, estado agora, detalhes, ações. O inspetor
mínimo da Fase H foi substituído; busca, cartões do dashboard e eventos
que abriam o mínimo agora abrem o completo. Decisões do Isaac mantidas:
duplo clique num personagem segue/trava a câmera, tema cinza neutro,
dashboard em tela específica, zoom scroll/arrastar/WASD. Sem
gamificação, sem mudança de regra da simulação nem de formato de save.

### O que entrou

- **Módulo novo `client/src/picking.ts`** — picking geométrico, sem
  raycast na cena inteira. Pessoa fora de prédio: distância em px ao
  segmento pés→cabeça na posição visual interpolada (raio mínimo 13 px
  mouse / 20 px toque, máximo 36 px), o que cobre o corpo nos níveis
  rua/pessoa e o ponto no nível cidade. Pessoas próximas (fila): menor
  distância vence; empate dentro de 4 px vai para quem está mais perto
  da câmera. Prédio/casa/obra: raio da câmera × caixa da pegada com a
  altura desenhada; na sobreposição isométrica vence a superfície mais
  perto da câmera, como o olho vê. Se o raio atravessa um prédio antes
  do tronco da pessoa, o clique é do prédio — pessoa dentro se alcança
  pela lista do inspetor do prédio ou pela busca. Sítios de recurso
  (fazenda/mata/pedreira) usam caixa rente ao chão para não esconder
  quem trabalha/carrega na borda. No chão: quintal abre o dono do lote,
  terreno vazio abre o inspetor de lote, praça abre a praça, corredor
  de rua abre a rua; grama vazia fora de lote/rua/praça limpa a seleção.
  Obra ativa em casa em construção tem precedência sobre a casa; obra de
  sala na escola fica acessível por link no inspetor da escola, para o
  clique na escola continuar abrindo a escola.
- **Inspetor de pessoa**: retrato em composição fiel do kit visual
  (mesmas paletas do boneco 3D: pele, cabelo/corte, porte/idade, peça
  de cima/baixo/sapato, casaco, chapéu, estampa, óculos), idade e
  estágio de vida, onde está agora, estado e pensamento, **decisão
  atual explicada** (manchete + porquê com números), necessidades em
  barras (felicidade, saúde, energia, fome, diversão, social), dinheiro
  pessoal/salário/família, trabalho/escola/faculdade com profissão,
  ofício nomeado, turno, desempenho e advertências, habilidades, casa,
  parceiro/pais/filhos clicáveis, roupa completa com desgaste, carga,
  personalidade, prova/candidatura quando desempregada em idade de
  trabalhar e moradores da casa clicáveis. Ações: ir até, seguir/parar
  de seguir, ver família, fechar. Pessoa morta continua inspecionável
  como história.
- **Correção de leitura**: `needs.hunger` é **saciedade** (alto =
  saciada). O inspetor mínimo e a busca tratavam invertido; a Fase J
  exibe fome = 100 − saciedade em barras, decisão e busca.
- **Inspetor de família/casa**: moradores clicáveis com onde estão,
  condição em barra/faixa, quem está em casa agora e quem está fora,
  própria/alugada, financiamento (parcelas/valor/total/atraso), aluguel
  (valor/atraso/total pago), condomínio quando aplicável, valor de
  mercado pela tabela `houseValueFor` (declarado na tela: sem fator do
  terreno), capacidade, andares, tamanho do lote, dinheiro da família e
  livro da semana, reforma/obra com link e demanda da família.
- **Inspetor de empresa/serviço**: status, profissão exigida,
  funcionários clicáveis (profissão/turno/desempenho), quem está dentro
  agora, fila agora, postos/máquinas com progresso/nível/status,
  estoque em barras (barra cheia = 20 unidades, declarado na tela, com
  preço de hoje ao lado; item em escassez aparece mesmo com zero),
  caixa, receita/despesa/saldo, folha paga, produzido total,
  postos/vagas/presentes, reputação em barra, escassez com causa e
  desde quando, endereço, obra no local com link e fundo municipal para
  serviço público. Botão **Entrar** mantém o interior atual como ação
  explícita; dentro, clique numa pessoa presente abre o inspetor dela,
  clique na porta sai.
- **Inspetor de obra/lote**: tipo, etapa, progresso em barra, dias da
  etapa, material comprado × necessário até a etapa, material total,
  falta da etapa e total, pedreiro e patrocinador clicáveis, demanda,
  início, endereço e previsão (parada: sem previsão enquanto durar o
  motivo + dias restantes depois de destravar; andando: dias de
  pedreiro restantes e dia aproximado se trabalhar todo dia). Lote
  vazio: endereço, tamanho/uso, demandas aguardando, quem está perto.
- **Inspetor de rua/praça/lugar**: nome, o que acontece ali (derivado do
  layout), quem está lá agora clicável, contagens de
  passagem/fila/relaxando/conversando conforme o lugar; rua lista
  casas/prédios dela clicáveis. Prédio de serviço entregue pelo
  crescimento: nome, tipo, dia de entrega, endereço, quem está dentro;
  faculdade lista matérias/professores clicáveis e formandos, com nota
  de que não há caixa/estoque próprios registrados.
- **Seleção visível**: anel no chão dimensionado pela pegada + nome
  flutuante só do selecionado. **Hover** com tipo + nome discreto e
  cursor `pointer`, throttle de 60 ms, só mouse; some ao arrastar,
  sair do canvas, modo foto, interior ou clique. **Duplo clique/toque**
  previsível e documentado nas opções: pessoa segue/trava; empresa
  entra no interior; casa/prédio/obra/lote/lugar voa até lá e abre o
  inspetor; vazio solta o seguir. Toque longo em pessoa segue e abre.
  Esc fecha em camadas: painel/modal/foto/filtro/eventos, depois solta
  o seguir, depois limpa a seleção, depois sai da fábrica.
- **Balão de decisão** discreto só para a pessoa seguida (precedência)
  ou selecionada, com o motivo curto; some sem seleção, em modo foto
  ou no interior; se a pessoa está dentro, a âncora vai para a porta.
- **Inspetor incremental**: esqueleto DOM uma vez por seleção; cada
  sincronização troca só texto/HTML/barra que mudou, listas só são
  substituídas se o HTML mudou e o foco dentro de lista reconstruída
  volta para o mesmo botão. Rolagem e foco sobrevivem aos syncs.
- **Grade de lotes no transporte**: obra renomeia lote vazio no
  servidor e o cliente não sabia onde ela ficava (limitação
  pré-existente registrada na Fase I). Agora `/api/world` anexa
  `layoutLots` — campo opcional de transporte, nunca entra no save —
  só quando a grade saiu do kit; o cliente adota os lotes reais e
  recria a cena quando a assinatura muda. Junto, a obra ganhou
  **canteiro visível** (fundação, paredes parciais por etapa, andaime,
  pilhas de material, placa "Obra: …"): antes obra de prédio de serviço
  não tinha desenho nenhum e não havia o que clicar.

### Fonte de cada dado (nada inventado)

Tudo vem do estado real (`resident`/`factory`/`house`/`growth`/
`economy`/`layout`) ou é derivação dita na tela. A decisão explicada
deriva de `thought` + `destination` + `state` + necessidades +
dinheiro + fila/carga/caminho registrados, incluindo bloqueios com
número (sem dinheiro para o pão comparando dinheiro/preço, prateleira
vazia, turma lotada, sem qualificação, fim do turno); a simulação não
guarda o sorteio da decisão, e o painel diz isso — é leitura do estado,
não citação do motivo. Retrato é composição das peças/cores reais, não
render 3D offscreen. Habilidades não têm nível na simulação (só a
lista), então o inspetor mostra a lista. Dado inexistente é omitido ou
declarado (caixa/estoque de prédio entregue, fator de terreno no valor
da casa), nunca preenchido com número plausível.

### Aceitação (§8) — cliques reais headless

Método: Chromium headless da VM (SwiftShader, sem rede) abrindo o build
local via `file://`, com `fetch` substituído pelo JSON exato de mundos
reais simulados em processo (`createWorld`/`tickWorld`, seed 20261211):
tarde do dia 2, manhã com 3 andando, fila da escola com 2 (dia 4) e
obra da delegacia em fundação (dia 99). Cliques de verdade do Puppeteer
nas coordenadas projetadas de cada alvo. **24/24 verificações ok, zero
seleção errada**: pessoas visíveis 3/3, andando 3/3, em fila 2/2, ponto
no nível cidade 5/5, padaria/escola/casa/praça/rua/lote vazio/obra,
hover com nome, duplo clique em empresa entra, duplo clique em pessoa
segue, pessoa dentro alcançada pelo inspetor da empresa, campos dos
inspetores de pessoa/casa/empresa/obra, retrato presente, balão de
decisão, inspetor incremental (mesmo nó DOM, rolagem e foco preservados
após sincronizações) e folha inferior no celular (375×667). Dois
erros de método foram corrigidos no caminho e não eram do produto:
clicar numa pessoa da fila fora da tela e medir picking ainda dentro do
interior. Um defeito real apareceu e foi corrigido: a janela de duplo
clique de 380 ms era curta sob carga — agora 550 ms.

### Medição comparada à linha de base G/H/I (SwiftShader, não é a GTX 1650)

- JSON das cenas de referência idêntico a G/H/I: 20 pessoas = 46.798
  bytes; 200 = 329.041; 500 = 799.651 (`npm run measure:baseline`).
  Tick médio/p95 medidos nesta sessão, com contenção de CPU da VM:
  20 → 0,320/0,536 ms; 200 → 8,580/37,994 ms; 500 → 43,936/83,559 ms.
- Cliente headless 1280×800, vista rua sobre a padaria (cena diferente
  do repouso da Fase I, não é comparação direta): frame médio
  ~973 ms em SwiftShader, 164 draw calls, 5.418 triângulos, HUD sync
  último 6,1 ms / máx 26,6 ms (Fase I registrou máx 67,8 ms no
  repouso). Picking: média de 0,072 ms por chamada em 300 chamadas
  (236 acharam alvo); sob contenção chegou a 0,324 ms — nos dois casos
  muito abaixo do orçamento de frame de HUD de 50 ms na cidade inicial.

### Testes

`npm run typecheck` verde; `npm run build` verde (aviso pré-existente de
chunk > 500 kB); `npm test` completo verde (exit 0, 15 suítes). Uma
execução anterior falhou na asserção de preço do pão da Fase C e passou
em 2 de 3 repetições isoladas sem mudança de código — flaky
pré-existente da simulação aleatória, registrado, não corrigido nesta
fase. Servidor real com save temporário via `CIDADE_SAVE_PATH`:
`GET /api/world` 200 (49.568 bytes, dia 1, 20 moradores, sem
`layoutLots` porque a grade ainda é o kit); Vite 200;
`data/world.json` intocado (md5 `8ba964e1…` antes e depois); servidor
e Vite encerrados, portas 2567/5173 liberadas.

Prints em `docs/prints-hud/`: `j-inspetor-pessoa.png`,
`j-inspetor-casa.png`, `j-inspetor-empresa.png`,
`j-inspetor-obra.png` (delegacia em fundação, dia 99), `j-hover.png`,
`j-balao-decisao.png`, `j-mobile-inspetor.png` — todos conferidos
visualmente.

### Limitações e desvios honestos

- Os nomes flutuantes de todos os bonecos na rua (Fase I) saíram: nome
  agora é hover, clique e rótulo só do selecionado/seguido, como pede a
  §3.3. Quem quiser varrer nomes usa busca/filtro.
- Decisão explicada é derivação do estado registrado; o motivo sorteado
  exato não existe na simulação. Retrato é composição fiel do kit, não
  render do boneco 3D.
- Frame/HUD em SwiftShader não são o PC do Isaac; máximos medem
  contenção da VM. Aceitação de picking foi em mundos simulados em
  processo injetados no cliente, não contra o servidor ao vivo (o
  Chromium da VM não tem rede, nem localhost) — o caminho de transporte
  foi verificado separadamente com o servidor real.
- Obra de sala na escola não é clicável no mundo (o clique é da
  escola); acessível pelo link no inspetor da escola. Grama vazia fora
  de lote/rua/praça não abre inspetor — limpa a seleção.

## Fase K — Gráficos da cidade e dos personagens (v1.9.0)

A cidade passou a ler como lugar desenhado em todos os níveis: de longe
lê-se o mapa (ruas nomeadas no chão, praça desenhada, telhados com cor
de função), no bairro reconhecem-se prédios pela forma e pessoas pela
silhueta/cor, de perto reconhece-se a pessoa (cabeça maior, olhos,
roupa com folga, carga nas mãos). Decisões do Isaac mantidas: HUD cinza
neutro combinando com o jogo; ponto não respondido seguiu a
recomendação do plano — **nomes flutuantes só de prédios + selecionado**
(fila/obra/lugar entram no mesmo orçamento, com elegibilidade por
nível). Sem mudança de regra da simulação nem de formato de save;
invariantes intactas (sem clipping, sem sobreposição, uma casa por
família, nada surge do nada, sem gamificação).

### O que entrou (por item do §6)

- **§6.1 Cidade com leitura de mapa** — ruas fundidas em lotes por cor
  (pista, calçada com juntas, meio-fio claro, linhas de borda, faixa
  central tracejada) em vez de uma malha por tracejado; nome da rua
  pintado no chão, legível no bairro, sem gastar orçamento de rótulo;
  faixas de pedestre redesenhadas (banda de ~3 m, 5 barras com contorno,
  nos cruzamentos da praça e frentes de escola/padaria/posto/mercado).
  Praça como lugar: piso em xadrez de pedra com moldura, caminhos em
  cruz com borda, anel e fonte reconstruída (bacia, água, pedestal,
  taça, jato), 8 árvores com canteiro (ipê/jacarandá/redonda/palmeira),
  bancos sob árvores e olhando a fonte, canteiros de flores, postes nos
  cantos; quadra e parquinho visíveis também no bairro (antes sumiam na
  camada detalhe e o piso deles estava sob a laje da praça). Árvores de
  rua plantadas ao longo das calçadas e manchas de grama nos
  quarteirões vazios, tudo fundido por cor.
- **Prédios com identidade de função** — regra pura
  `buildingIdentityFor` em `shared/cityDetail.ts` (cor de assinatura +
  peças; nenhuma função repete o conjunto de outra, testado). Padaria:
  toldo listrado vermelho/creme, vitrine quente, placa-pão, chaminé do
  forno, caixas de pão. Mercado: toldo longo verde, vitrine larga,
  caixas de produção. Escola: faixa azul, placa, relógio de fachada,
  marquise, mastro com bandeira, cerca baixa com portão, quadra no
  pátio. Posto: cruz vermelha grande, faixa branca, marquise com
  pilares. Usina: chaminé alta listrada com fumaça, transformadores,
  torres de transmissão com fio, placa-raio. Oficina: porta de enrolar
  ripada, pilha de pneus, tambores, engrenagem. Prefeitura/faculdade:
  colunas e frontão; templo: torre sineira e janela em arco; delegacia:
  faixa azul e escudo; bombeiros: portão vermelho e torre. Placa de
  fachada com o nome (mesmo atlas dos rótulos) e placa de poste com
  ícone no canto, para a identidade ler também de costas para a
  fachada. Telhado deixou de ser laje escura: superfície em tom quente
  por função, parapeto em moldura e faixas de telha. Sítios: fazenda
  com silo/cerca, mata com pilha de troncos/tocos, pedreira com rampa e
  barreiras listradas.
- **Casas** — kit modular mantido (telhados mais altos, varandas,
  cercas, quintais), variação de cor por família mantida e reforçada
  (porta e persianas na cor da família, caminho de pedras, embasamento,
  beiral, janelas maiores com moldura/peitoril). Desgaste conforme a
  condição (`houseWearForCondition`, puro e testado): parede acinzenta
  até 0,85 e telhado até 0,70 (antes a dessaturação parava em 0,55 e não
  lia de longe) e manchas de umidade na fachada aparecem abaixo de 75
  de condição, com teto — casa gasta, não casa destruída.
- **Luz e sombra** — `PCFSoftShadowMap`, tone mapping neutro
  (exposição 1,12) e paletas rebalanceadas (dia: sol 3,2/hemisfério
  1,85; dourado: 2,7/1,5) para modelar sem estourar. Frustum de sombra
  ortográfico seguindo alvo/zoom da câmera (raio 16–175 m, bias
  ajustado ao raio) e direção do sol por tema (dia alto, dourado baixo
  com sombra longa, noite lua alta/fria). Antes o frustum era o padrão
  de ~10 m em volta da origem: quase não havia sombra fora do centro.
  Janela acesa e poste com brilho contido à noite (emissivo menor, halo
  radial em um único `Points` para todos os postes); HUD cinza legível
  nos três temas (prints).
- **Clima com presença** — regras puras em `shared/weather.ts`
  (`cloudShadowOpacityFor`, `puddleOpacityFor`, `windAmplitudeFor`,
  testadas com tetos): sombra de nuvem derivando sobre a cidade
  (opacidade 0,07 no limpo a 0,34 na chuva forte), poças elípticas
  fundidas sobre as pistas só quando chove (0,35–0,75), vento balançando
  copas da praça/casas/escola com amplitude do clima. Respeita reduzir
  movimento; leitura do clima sem esconder informação. Chuva/neblina
  existentes mantidas.
- **§6.2 Personagens** — silhueta de bairro de verdade: tronco largo na
  cor de cima/casaco, braços na cor de cima, pernas na cor de baixo,
  cabeça de pele com capacete de cabelo na cor do cabelo (ou chapéu),
  acompanhando o passo; mesmos materiais do corpo completo, então
  troca de roupa recolore os dois. Assinatura de silhueta
  (`silhouetteSignatureFor`) testada: **20/20 moradores do kit
  distintos sem nome**. Corpo completo com cabeça maior, olhos, ombros
  arredondados, braços afastados e roupa um pouco mais larga (mais
  folga, nunca menos — auditoria de clipping verde). Óculos corrigidos
  (estavam no grupo da origem, perto dos pés) e estampa não fica mais
  desligada para sempre após LOD. Barra de felicidade só no
  selecionado/seguido. Animação com intenção: fase por `dt` e balanço/
  cadência proporcionais à velocidade visual; criança rápida corre
  (tronco inclinado, cotovelos dobrados, salto maior); carga visível nas
  mãos conforme o item (feixe de toras, saco de comida, caixa ripada),
  também na silhueta; gesto do ofício pelo local de trabalho (assar na
  padaria, vender no mercado, ensinar na escola, cuidar no posto,
  colher na fazenda/mata, operar na usina/oficina, martelar em obra);
  postura de cansado; fila virada para a porta do prédio. Balão de
  decisão da Fase J mantido.
- **Rótulos novos com orçamento** — `client/src/ui/label.ts` reescrito:
  atlas compartilhado 2048×1024 (células 512×96, até 63 nomes + célula
  dinâmica para o título do interior com dinheiro) em vez de um canvas
  512×128 por nome; sprite menor em pílula cinza neutra; `depthTest`
  ligado (nome atrás de prédio some atrás do prédio); escala
  compensando o zoom (leitura constante, piso 0,34/teto 3,4); **máximo
  18 visíveis** com prioridade selecionado > alerta > prédio > lugar >
  obra > fila; fila só rua/pessoa, obra até o bairro, pessoa só
  selecionado/seguido. Seleção do orçamento é função pura testada.

### Identidade e clipping — como foram verificados

- Identidade sem nome: teste automatizado novo
  (`server/src/simulation/phaseK.test.ts`) exige 20 assinaturas de
  silhueta distintas nos 20 moradores do kit (seed 20261211) e conjuntos
  de peças de identidade distintos e não vazios para 15 funções.
- Clipping: `auditClothingClearance` existente reutilizada no teste K
  para idades 7/14/30/55/75 × portes magro/médio/forte — zero violações;
  a suíte da Fase E (identidade completa 20/20 e clipping) continua
  verde. Verificação visual dos prints foi conferência, não substitui
  os testes.

### Medição comparada à linha de base G/H/I/J (SwiftShader, não é a GTX 1650)

- JSON das cenas de referência idêntico a G/H/I/J: 20 pessoas = 46.798
  bytes; 200 = 329.041; 500 = 799.651 (`npm run measure:baseline`).
  Tick média/p95 nesta sessão: 20 → 0,278/0,320 ms; 200 →
  7,945/31,939 ms; 500 → 50,360/85,007 ms (Fase J, com contenção:
  0,320/0,536; 8,580/37,994; 43,936/83,559 — mesma ordem, sem regressão
  de simulação; a fase não toca regra nem save).
- Cliente headless 1280×800, qualidade média, mundo dia 2 18:30
  (SwiftShader nesta VM; frame absoluto não é o PC do Isaac):
  repouso/rua 18,5 m → frame médio ~1.521 ms (5 frames), 838 draw
  calls, 164.124 triângulos, HUD sync último 2,5 ms; bairro 40 m →
  ~1.228 ms (2 frames), 913 draw calls, 146.076 triângulos; cidade
  96 m → ~901 ms (5 frames), 934 draw calls, 122.632 triângulos.
  Comparação honesta: a Fase I registrou 253 draw calls/10.576
  triângulos no repouso e 440/5.850 na cidade — subiu, e o motivo é
  declarado: (1) a sombra agora cobre a vista inteira (frustum seguindo
  a câmera) em vez de ~10 m em volta da origem, então o passe de sombra
  desenha os emissores da vista; (2) detalhe que antes sumia no bairro
  (quadra, parquinho, árvores, identidade dos prédios) agora desenha;
  (3) lotes fundidos da cidade inteira (ruas, árvores de rua, poças)
  são poucos draw calls mas muitos triângulos sempre presentes. O
  detalhe novo entrou fundido por cor justamente para não explodir
  draw calls por peça; instanciamento geral e orçamento profundo
  continuam sendo a Fase L. Meta §7.1 segue pendente de medição no PC
  de referência (GTX 1650).

### Testes

`npm run typecheck` verde; `npm run build` verde (aviso pré-existente
de chunk > 500 kB); teste novo da Fase K verde e incluído no
`npm test` (identidade, desgaste, clima, silhueta 20/20, orçamento de
rótulos, clipping). `npm test` completo: todas as suítes verdes; uma
execução com prints headless rodando em paralelo falhou só no orçamento
de tick da Fase F (500 pessoas, tick mais lento 409,1 ms sob contenção
de CPU) e a mesma suíte passou isolada em seguida (500: média 58,6 ms,
p95 81,1 ms, máx 85,6 ms) — contenção da VM, não regressão. Asserções
de paleta em `world.test.ts` atualizadas para os novos valores de luz
da fase. Servidor real com save temporário via `CIDADE_SAVE_PATH`:
`GET /api/world` 200 (49.555 bytes); `data/world.json` intocado (md5
`8ba964e1…` antes e depois); servidor encerrado, portas 2567/5173
livres.

Prints em `docs/prints-hud/`, todos conferidos visualmente:
`k-antes-bairro/rua/predios.png` (build v1.8.0, qualidade alta — os
prints `i-*`/`j-*` são o antes comparável em qualidade média),
`k-depois-dia/dourado/noite.png`, `k-nivel-cidade/bairro/rua/pessoa.png`,
`k-predios-identidade.png` (escola e posto), `k-carregando.png`
(Otavio com saco de comida na porta do mercado, mundo simulado real) e
`k-chuva.png` (dia 3 da seed, chuva real da simulação: poça e sombra de
nuvem). Mundos dos prints gerados em processo com `createWorld` +
`tickWorld` e injetados no cliente (o Chromium da VM não tem rede).

### Limitações e desvios honestos

- Draw calls/triângulos subiram pelos motivos declarados acima;
  otimização profunda/instanciamento é a Fase L, não antecipada. Frame
  em SwiftShader não representa a GTX 1650.
- Nome de rua pintado no chão lê certo no azimute padrão e a 45°; com a
  câmera girada 180° ele fica de cabeça para baixo, como pintura real
  no asfalto. Placas de esquina existentes continuam como apoio.
- Fila virada para a porta está implementada, mas em 6 dias simulados
  amostrando tick a tick não apareceu fila com 2+ pessoas para print;
  a conferência foi por código + discos de vaga/rótulo de fila nos
  prints, sem encenar mundo falso.
- Árvores de rua são fundidas (estáticas) e não balançam com o vento;
  o vento aparece nas copas da praça/casas/escola, que são objetos
  próprios. Sombra de nuvem é mancha suave derivando, não nuvem 3D.
- Rótulos com `depthTest` podem ficar parcialmente atrás de telhado
  quando a câmera gira; é o comportamento pedido (não atravessar
  prédio), e o orçamento garante que selecionado/alerta vêm primeiro.

## Fase L — Otimização profunda e blindagem (v2.0.0)

Última fase do redesign (PLANO-HUD §7/§8). Nenhuma regra de simulação
nem formato de save mudou; otimização de algoritmo, apresentação e
sincronização. Meio de medição declarado: tick/JSON nesta VM (Node 24,
`npm run measure:baseline`, aquecimento 20 ticks, média/p95 de 200);
cliente em Chromium headless SwiftShader 1280×800 com o mundo real
simulado dia 2 18:30 injetado (o Chromium da VM não tem rede), como nas
fases G–K. **Frame em SwiftShader não é o frame da GTX 1650** — a meta
de 60 fps alta/200 e 30 fps baixa/500 no PC de referência segue sem
medição lá e continua pendente de conferência no PC do Isaac.

### O que entrou, por item

1. **Grade espacial na separação** (`shared/navigation.ts`): célula de
   0,8 m (≥ distância mínima), grade reconstruída a cada passada e
   filiação atualizada no ato do empurrão; a própria passada conta as
   violações e sai quando encontra zero — fim do `countBelow` varrendo
   todos os pares. Ordem de resolução (i crescente, j crescente),
   âncoras de fila, empurrão recusado fora do caminho e ângulo
   determinístico na coincidência exata intactos; reforço novo: se o
   empurrão direto é recusado dos dois lados (canto de porta/parede),
   tenta outros ângulos, sempre só para ponto caminhável. Perfil antes:
   `separateBodies` era 4,9 ms dos 6,3 ms do tick com 200 pessoas e
   30,7 ms dos 33,9 ms com 500. Depois: 1,1 ms (200) e 2,2 ms (500)
   por chamada no mesmo perfil.
2. **Fusão estática, instanciamento e cache de materiais**
   (`client/src/city/createCity.ts`, `houseKit.ts`): cache de material
   por cor (quem recolore em runtime clona); a cidade estática funde
   em malhas com cor por vértice por (camada, chunk de 120 m, sombra,
   transparência, rugosidade, faixa de vegetação); cabeças de poste e
   janelas acesas viram `InstancedMesh`; vegetação do entorno em 3
   faixas de densidade (baixo 40%, médio 70%, alto 100% sem reconstruir
   a cena); parede+telhado de cada casa numa malha só, com o desgaste
   recolorindo vértices. Fora da fusão de propósito: segunda cidade,
   barco, andaimes, marcadores de camada, copas com vento, manchas e
   plaquinhas que mudam de cor. Casa/prédio/canteiro que nasce no
   crescimento funde ao nascer.
3. **Corpo em 1 malha** (`client/src/workers/createWorker.ts`): as
   mesmas peças/cores da Fase K fundidas numa `SkinnedMesh` com cor
   por vértice e ossos nos pivôs antigos (corpo completo = 1 draw call
   + sombra; silhueta = 1; extras casaco/chapéu/estampa = 1 quando
   visíveis; carga = 1, construída sob demanda). Geometria-modelo
   compartilhada por assinatura (proporções, cabelo, cores) com
   copy-on-write ao recolorir; `setSenior`/`setOutfit`/`setOutfitFull`
   viram no-op sem mudança (o cliente chama os três a cada
   sincronização). Montar 500 bonecos: ~650 ms (critério da Fase F:
   < 1.000 ms). Peças de pele 100% ocluídas pela roupa saíram da
   malha; a auditoria de clipping geométrica da Fase E não mudou.
4. **LOD consolidado**: corpo → silhueta → ponto com fade (base das
   fases E/K) com orçamento de corpos por qualidade (baixo 32, médio
   60, alto 110) recalculado no máximo 4×/s ou quando a câmera anda;
   detalhe de quintal/rua só nos chunks perto do foco da câmera
   (raio = viewSize × 2,4 + 70 m); sombra com frustum seguindo o zoom
   (base da K, sem apertar: o footprint do canto da vista é maior que
   o raio atual e apertar cortaria sombra visível aprovada na K — o
   custo da sombra caiu pela fusão).
5. **Sincronização — decisão com medição**: JSON das cenas de
   referência não mudou (46.798 / 329.041 / 799.651 bytes); com 500
   pessoas, serializar custa ~9 ms no servidor e parsear ~4 ms no
   cliente, e o HUD sync típico medido foi 5–7 ms (200/500, bairro) —
   parse + sync ≈ 11 ms a cada poll de 250 ms, bem abaixo do
   orçamento de 50 ms/frame. **Delta, cadências separadas e WebSocket
   não se justificaram** e não foram implementados. O que a medição
   justificou entrou: cache do payload serializado + `ETag`/`304` no
   servidor (mundo pausado ou cena de referência não paga parse nem
   sync 4×/s; rodando, o mesmo estado nunca serializa duas vezes),
   cliente mandando `If-None-Match` e pulando o sync no 304, cache do
   fade do detalhe só quando a cena muda (não a cada sync), referências
   do barco/segunda cidade cacheadas (sem `getObjectByName` varrendo a
   cena 4×/s). HUD sync típico depois: 0,5–3,4 ms na cidade inicial,
   7,8 ms (200/alta) e 3,4 ms (500/baixa) na vista bairro.

### Tabela antes/depois (G linha de base → K → L)

Tick média/p95 (ms), `npm run measure:baseline`, mesma VM:

| Cena | JSON (bytes) | G (v1.5.0) | K (v1.9.0) | L (v2.0.0) |
|---|---|---|---|---|
| 20 | 46.798 | 0,259 / 0,275 | 0,278 / 0,320 | **0,189 / 0,365** |
| 200 | 329.041 | 7,584 / 32,168 | 7,945 / 31,939 | **1,656 / 3,103** |
| 500 | 799.651 | 45,050 / 79,311 | 50,360 / 85,007 | **3,338 / 5,062** |

Metas de tick do §7.1 cumpridas neste meio: 200 ≤ 20 ms e 500 ≤
41,7 ms (orçamento de 6×) com folga de ~10×; picos máximos seguem
sendo rajadas de pathfinding (500: máx 51,3 ms numa amostra de 200
ticks), não a separação.

Draw calls / triângulos, mundo dia 2 18:30, SwiftShader 1280×800
(antes = início da Fase L, build v1.9.0, mesma cena e câmera):

| Vista (qualidade alta) | Antes (K) | Depois (L) |
|---|---|---|
| Repouso/rua 18,5 m | 1.186 / 170.824 | **146 / 209.972** |
| Bairro 40 m | 913 / 135.936 | **136 / 142.418** |
| Cidade 96 m | 934 / 122.632 | **138 / 123.492** |
| Repouso, qualidade média | 838 / 144.772 | **130 / 191.852** |

Meta do plano (draw calls da cidade inicial < ~150 em qualidade alta)
cumprida nas três vistas. Triângulos no repouso subiram: o chunk de
120 m desenha geometria fora do quadro em troca de poucas chamadas —
troca declarada, folgada para uma GTX 1650 e cara para o SwiftShader
(frame médio em software ficou ~1,0–1,6 s no repouso; não comparável
ao PC real). Cenas grandes na vista bairro: 200 pessoas/alta = 322
draw calls / 268.666 triângulos (orçamento de 110 corpos + sombra —
a meta de <150 é da cidade inicial, não da multidão); 500/baixa = 74
/ 109.128. Interior de fábrica (oficina, alta): 63 draw calls.

### Blindagem

- **Varredura de invariantes**: a suíte inclui 2 anos × 5 seeds
  (`balanceSweep.test.ts`, driver diário + economia por ticks) verde.
  Auditoria por tick à parte, 7 dias × 5 seeds
  (20261211/7/42/12345/999), antes e depois da grade espacial:
  distância mínima 0,800 m, 0 dentro de footprint, 0 fora de caminho,
  0 violações de fila e de balanceamento nas duas versões. Honestidade:
  posição final e dinheiro divergem levemente entre as versões após 7
  dias — a ordem de resolução de pares formados durante a passada
  difere em detalhe e a simulação é caótica; os invariantes comparados
  são idênticos, não há bit-identidade.
- **Estresse** (`phaseF.test.ts`): 200 pessoas tick médio 4,4 ms /
  p95 7,3 / máx 11,8; 500 pessoas médio 10,9–11,4 ms / p95 até 22,0 /
  máx 61,5 sob contenção; menor distância 0,80 m e 0 dentro de prédio
  nos dois. Montar 500 bonecos ~650 ms.
- **Achado real da blindagem**: a suíte quebrou com "duas pessoas a
  0,00 m" no crescimento por ticks da Fase F. Causa: fixture com clone
  raso (`{...template}`) compartilhando o objeto `position`/`path`
  entre clones — cinco pessoas, um corpo só, dentro de lote onde todo
  empurrão é recusado. Corrigido na causa (clone profundo nos fixtures
  da Fase D/F, balanceSweep e world.test) + fallback de ângulos na
  separação. Não era defeito da simulação: no mundo real cada pessoa
  nasce com posição própria.
- **Testes**: `npm run typecheck` verde; `npm run build` verde (aviso
  pré-existente de chunk > 500 kB); `npm test` completo verde (exit 0,
  16 arquivos, incluindo varredura 2 anos × 5 seeds e estresse
  200/500). Servidor real com save temporário via `CIDADE_SAVE_PATH`:
  `GET /api/world` 200 com `ETag`, `If-None-Match` → 304 (pausado e
  mesmo tick), controle de pausa 200, `/api/reference-world?people=500`
  200 com 799.651 bytes e 304 com ETag; `data/world.json` intocado
  (md5 `8ba964e1…` antes e depois); servidor encerrado, portas
  2567/5173 livres.

Prints finais em `docs/prints-hud/`, conferidos visualmente:
`l-repouso.png`, `l-dashboard.png`, `l-zoom-pessoa.png` (vista pessoa,
corpo fundido de perto), `l-inspetor.png`, `l-mobile.png` (390×844).

### Limitações, desvios e metas pendentes

- **Frame na GTX 1650 segue sem medição** (60 fps alta/200, 30 fps
  baixa/500 do §7.1): tudo que dava para medir neste meio está dentro
  do orçamento (tick ~10× abaixo, draw calls da cidade inicial <150,
  HUD sync típico <8 ms nas cenas grandes), mas fps real só no PC do
  Isaac.
- Triângulos no repouso subiram (chunk grosso); se o PC real mostrar
  gargalo de vértice, o próximo passo é chunk menor com mais chamadas
  — troca registrada, não escondida.
- JSON não encolheu: delta/cadências ficaram de fora por medição, não
  por esquecimento. Se um dia a cidade real de 500 pessoas (não clone
  de referência) pesar no parse, o desenho do split rápido/devagar já
  está medido (cortaria ~30%: `outfit`/`personality`/`appearance`
  dominam o tamanho por residente).
- Picos de tick (pathfinding) continuam existindo acima da média; em
  6× com 500 pessoas um pico isolado pode atrasar um intervalo, sem
  travar o relógio em regime.

## Revisão independente e correções

Revisão independente do redesign (veredito: aprovado com ressalvas)
conferida achado a achado no código antes de corrigir; todos os 15 se
confirmaram. Correções pré-publicação: **versão mantida em 2.0.0**,
sem push. Suíte nova `server/src/simulation/hudReview.test.ts`
incluída no `npm test` cobre os achados testáveis (2, 3, 4, 7, 12,
14 e o segmento do 1).

### Importantes

1. **Flaky de invariante — reproduzido e corrigido na causa.** A
   asserção do `phaseB` ganhou detalhe (quem/estado/destino/
   pensamento/posição/tick/dia/fila/path). Caçada tick a tick (30
   dias, seed do teste, checando toda pessoa fora a cada tick, não
   1/100): **4 de 8 rodadas com exatamente 1 violação**, sempre
   andando num canto de cruzamento — ex. Iris em (31,579; 15,459),
   Rita em (−31,591; −15,498). Causa: `segmentWalkable` amostrou a
   grade de 0,5 m por centro de célula; entre dois corredores de rua
   (meio-corredor 5,5 m) existe um entalhe fora de caminho de ~0,1 m
   (x>31,5 e z<15,5 entre Rua do Comércio e Rua da Praça Sul) que a
   amostragem não via, e o suavizador cortava o canto. Não era o
   fallback de ângulos da separação (ele só move para ponto
   caminhável). Correção: `segmentWalkable` exato por intervalos do
   parâmetro t (praça menos pegadas+folga ∪ corredores ∪ discos de
   porta, menos lotes/sítios — a regra pura de `isWalkablePoint`,
   sem amostragem). Depois: **8/8 caçadas tick a tick limpas**,
   `phaseB` **10/10 rodadas limpas** (antes da correção também
   rodou 10/10 na amostragem 1/100 — a intermitência é real e rara;
   a instrumentação ficou). Baseline sem regressão (abaixo).
2. **Atlas de rótulos — corrigido.** Nota sobre a Fase K: o número
   daquela seção ("até 63 nomes + célula dinâmica") estava errado;
   com células 512×96 num canvas 2048×1024 são 4×10 = **40 células**,
   e o índice fracionário (1024/96 = 10,666 linhas) reusava célula
   viva após ~41 textos. Agora o atlas é paginado
   (`LabelAtlasAllocator` puro): linhas/colunas inteiras, 40
   células/página, página cheia abre página nova, célula viva nunca
   é reusada; texto dinâmico do interior ganhou canvas próprio.
   Teste com 75 textos únicos: nenhuma célula repetida, 41º texto
   abre a página 2.
3. **Classificação de eventos — corrigida a partir dos formatos
   reais** (grep nos `log(...)` de `server/src`/`shared`): venda/
   compra/entrega de material (`vendeu \d`, `comprou \d`,
   `entregou \d`, importação, roupa nova) → economia; causa de
   escassez (`X sem comida — … ninguém transportou`, `sem estoque`,
   `parada — falta`, `voltou a produzir`) → escassez (e alerta).
   Moradia vem antes de economia para "vendeu a casa" não virar
   material. Teste com 22 amostras reais, uma por formato.
4. **Nível de leitura no teto — corrigido.** `zoomLevelForViewSize`
   excluía o teto do nível "cidade" (`size < maxViewSize`) e o
   fallback era "pessoa": viewSize 340 (o que "ver cidade" pede no
   retrato, ~314 m de largura) dizia "pessoa · 314 m". Agora o nível
   mais afastado inclui o teto e o fallback é "cidade". Teste cobre
   teto (340/1000), piso (3,5/0) e todas as fronteiras 60/25/10.
5. **Dashboard/camadas incrementais de verdade — corrigido.**
   Novo `client/src/ui/morph.ts`: o HTML novo é reconciliado com o
   DOM vivo (nó de mesma tag+id/data-* é reusado; só atributo/texto
   que mudou é tocado; foco volta ao nó de mesma identidade se a
   estrutura trocar). Aplicado a dashboard, camadas, opções, busca
   (resultados), eventos e legenda — `innerHTML` inteiro só resta
   na abertura do painel/inspetor/modal. Verificado em Chromium
   headless com mundo rodando: foco no botão fechar e rolagem em
   240 px **sobreviveram a 3 s de syncs** (mesmo nó, mesmo
   scrollTop).
6. **Relatório×código — implementado o prometido.** O ranking de
   distâncias do orçamento de corpos agora recalcula no máximo
   4×/s (cache `bodyAllowedCache` deixou de ser código morto;
   seguido/selecionado entram por `isFocus`, sem mutar o cache) e
   `visualPositions()` reusa um único mapa, lido 1× por frame para
   anel+nome+balão (antes reconstruía 2× com balão).

### Menores

7. **Decisão explicada**: hora de acordar usa `hourLabel` (não
   float cru); "prateleira vazia" sem `queueBuildingId` usa frase
   neutra ("A loja…") em vez de presumir a Padaria. Teste cobre os
   dois.
8. **Toolbar mobile**: os 5 botões cabem numa linha em 390 px
   (medido: Foto termina em 373 px) com fade na borda direita +
   scrollbar fina como affordance se um dia rolar.
9. **Rótulo duplicado/balão**: nome sprite só de quem é seguido e
   não selecionado; nome HTML só onde não há sprite
   (pessoa/casa/lote/rua — prédio/obra/praça já têm placa+sprite).
   Balão/nome com clamp contra viewport e painel aberto (medido:
   balão termina em 868 px, inspetor começa em 876 px — não some
   atrás).
10. **Minimapa por tempo**: `draw()` também é chamado no frame
    (throttle de ~12×/s dentro dele), não só em `applyView()` —
    câmera parada não congela as pessoas.
11. **Atalhos**: `event.repeat` ignorado em todos os toggles
    (Espaço/N/B/C/O/F/P/Q/E/zoom/velocidades); só o pan contínuo
    WASD/setas aceita repetição, via teclas seguradas.
12. **Servidor**: save periódico só com tick novo e a cada 80 ticks
    (pausado em múltiplo de 80 não regrava 4×/s — verificado por
    mtime com servidor real e save temporário); `migrateWorld`
    preserva `paused` (restart com mundo pausado continua pausado,
    verificado no servidor real; formato de save intacto).
13. **Docs**: README não promete mais zoom ilha/arquipélago
    (pessoa→rua→bairro→cidade, máximo = cidade crescida + margem);
    comentário do dashboard corrigido para tecla B.
14. **Sparkline**: domínio vertical mínimo de 20% da magnitude
    (variação 60–62 não vira montanha), eixo de base e rótulo
    min–max da série (no print: preço do pão "9–10", linha quase
    plana, como é de verdade).
15. **Visual**: botão "✕ fechar" visível no dashboard (e em
    camadas/opções/busca); scrollbar fina aparente no painel e nos
    eventos; eventos recolhidos em repouso (só o fato mais recente
    + "ver todos" — princípio §1.1); reticências em tendência de
    cartão e linhas de resultado; escola com identidade de
    cima/costas (quadra pintada no teto, janelas e porta azuis nos
    fundos); "ver cidade" com margem menor (18→10 m) e teto de zoom
    1,15× o enquadramento (menos vazio ao redor). Limitação
    conhecida que fica: no nível cidade a borda do terreno/água
    ainda aparece nas laterais quando a cidade é menor que o
    enquadramento máximo — é o mundo finito, não o HUD; identidade
    da escola de costas melhorou, mas a placa com nome continua só
    na fachada (o rótulo sprite cobre os outros ângulos).

### Testes, medições e prints desta rodada

- `npm run typecheck` verde; `npm run build` verde (aviso
  pré-existente de chunk > 500 kB); `npm test` completo verde
  (exit 0, 17 arquivos com a suíte nova; estresse Fase F: 200
  pessoas tick médio 5,1 ms, 500 médio 11,6 ms, menor distância
  0,80/0,71 m, 0 dentro de prédio).
- Flaky: caçada tick a tick 4/8 com violação antes → 8/8 limpa
  depois; `phaseB` 10/10 antes (amostragem 1/100) e 10/10 depois.
- `measure:baseline` (mesma VM, sem contenção): JSON idêntico
  (46.798 / 329.041 / 799.651 bytes); tick média/p95 — 20:
  0,198/0,292 ms; 200: 1,578/2,112 ms; 500: 3,453/4,350 ms
  (Fase L: 0,189/0,365; 1,656/3,103; 3,338/5,062) — sem regressão
  do segmento exato.
- Servidor real com `CIDADE_SAVE_PATH` temporário: GET 200,
  pausado em tick múltiplo de 80 sem regravar (mtime estável),
  restart mantém pausa, resume/pause 200; `data/world.json`
  intocado (md5 `8ba964e1…` antes e depois); portas 2567/5173
  liberadas.
- Prints refeitos e conferidos visualmente (mesma cena dia 2,
  ~18:30; os três últimos a 18:33 pelo resume do teste de morph):
  `l-repouso.png` (eventos recolhidos, "ECONOMIA" no fato),
  `l-dashboard.png` (fechar visível, sparkline 9–10),
  `l-zoom-pessoa.png` (um nome só + balão), `l-inspetor.png`
  (balão fora do painel), `l-mobile.png` (toolbar inteira, Foto
  visível). Método: Chromium headless SwiftShader com o JSON real
  injetado por interceptação (o Chromium da VM não tem rede).
