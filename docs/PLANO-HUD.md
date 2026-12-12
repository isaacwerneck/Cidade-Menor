# PLANO-HUD — Redesign total do HUD e da experiência de observação

> Pedido do Isaac em 2026-12-11, depois de ver o modelo final v1.4.0:
> atualizar totalmente o design do HUD, com tela de dashboard super
> interativa, vários controladores, experiência do usuário (UX) fluida,
> objetivos simples e bem objetivos, controles melhores de zoom in/out,
> gráficos melhores e otimização melhor. Plano primeiro, implementação
> depois — mesmo rito do `PLANO-FINAL.md`.
>
> Este documento é **só plano**. Nenhum código foi alterado para escrevê-lo.
> Estado de partida: v1.4.0 (modelo final, fases A–F), save v1, 20 pessoas
> em 7 famílias, escala 1u = 1 m.

## 1. Princípios (o que "simples e objetivo" quer dizer aqui)

1. **A cidade é a tela.** O HUD emoldura, não compete. Em repouso, no
   máximo três coisas visíveis: relógio/estado da cidade, controles de
   tempo e um resumo de uma linha ("tudo bem" ou o problema mais grave).
   Todo o resto aparece sob demanda e some quando não é usado.
2. **Uma pergunta, um lugar.** Cada pergunta do observador ("quem está
   mal?", "o que está faltando?", "para onde ela vai?") tem exatamente um
   painel que responde, em no máximo 2 cliques a partir da tela limpa.
   Hoje a mesma informação mora em três lugares (status, detalhes e
   eventos) e nenhuma está completa.
3. **Número com contexto, nunca número solto.** "Felicidade 62" não diz
   nada; "felicidade 62, caindo há 3 dias porque falta pão" diz tudo.
   Todo indicador do dashboard mostra valor + tendência + causa quando
   houver causa registrada na simulação.
4. **Controle direto, sem ciclo escondido.** Nada de botão que cicla
   1×→2×→4×→6×→1×: cada velocidade é um botão próprio, visível, com
   atalho. Vale para tempo, camadas, qualidade e tema.
5. **Movimento suave em tudo.** Zoom, pan, seguir pessoa e abrir painel
   têm transição com easing. Nada teleporta. Fluidez é requisito, não
   enfeite: é o que faz a cidade parecer viva em vez de uma planilha.
6. **Medido, não achado.** Cada fase registra frame e tick medidos em
   cena de referência (herda o §8.4 do PLANO-FINAL, que continua sem
   medição de frame real). Sem número, a fase não fecha.
7. **Sem gamificação, como sempre.** Dashboard de observação, não de
   objetivos: sem meta, sem recompensa, sem desbloqueio. Alertas são
   fatos da cidade, não tarefas para o jogador.

## 2. Diagnóstico do HUD atual (v1.4.0, código real)

O HUD de hoje é o acúmulo de todas as fases: cada entrega pendurou sua
informação onde cabia. Funciona, mas não foi desenhado. Arquivos:
`client/index.html` (75 linhas, todos os controles em HTML estático),
`client/src/style.css` (58 linhas), `client/src/main.ts` (1.136 linhas —
câmera, sincronização, `renderDetails` e o loop de animação no mesmo
arquivo) e `client/src/ui/label.ts` (único componente de UI).

### 2.1 O que existe hoje

| Peça | Onde | O que faz |
|---|---|---|
| Painel principal | canto superior esquerdo | título, linha de status, 6 botões (pausar, velocidade, −vista, +vista, ver cidade, reiniciar mundo), qualidade, tema, 10 checkboxes de camada, busca, filtro, modo foto |
| Painel de detalhes | canto superior direito | "Resumo da cidade" ou fábrica selecionada: inspetor de pessoa, lista de pessoas, lugares, mundo, ilha, segunda cidade, comércio, barco, escola, crescimento, demandas, história, economia, mercado de trabalho, desempenho, relacionamentos, roupas, moradias, obras/alertas, vista, tema e legenda das camadas — tudo numa coluna rolável |
| Eventos | canto inferior esquerdo | últimas 12 linhas, truncadas com reticências |
| Modo foto | tecla F | esconde os três painéis |

### 2.2 O que está ruim — leitura e hierarquia

- **Parede de texto.** O painel de detalhes é uma sequência de frases
  longas separadas por `·`, sem cartão, sem gráfico, sem respiro. A
  informação mais importante (quem precisa de atenção, o que está em
  falta) tem o mesmo peso visual que "seed 20261211" e a legenda das
  camadas. Não há como "bater o olho e entender a cidade".
- **Informação morta em destaque.** A segunda cidade está desligada
  (`SECOND_CITY_ENABLED = false`, dormente desde a revisão da Fase F),
  mas o painel continua gastando um parágrafo gigante com ela, o
  comércio entre cidades e o barco — inclusive o botão "seguir barco".
  É ruído puro para quem observa a cidade atual.
- **Linha de status sobrecarregada.** Ano, mês, hora, clima, nível de
  vista e quem está sendo seguido dividem uma frase só, em fonte de
  13 px, sem hierarquia. O relógio — a informação que o observador mais
  consulta — não tem destaque nenhum.
- **Eventos ilegíveis.** 12 linhas truncadas, sem ícone, sem cor por
  gravidade, sem clique para ir ao lugar do fato. Um nascimento e uma
  fábrica parada por escassez parecem a mesma coisa.
- **Mobile abandona o observador.** Abaixo de 760 px o painel de
  detalhes some inteiro (`#details { display: none }`): no celular
  (iPhone SE do Isaac) não há inspetor, não há economia, não há nada —
  só o painel de controles e os eventos cortados.

### 2.3 O que está ruim — controles e cliques

- **Velocidade é um ciclo cego.** Um botão só ("Velocidade 1×") que
  avança 1→2→4→6→1 a cada clique. Para voltar de 6× para 1× são três
  cliques; não há como ver as opções nem atalho de teclado.
- **"Reiniciar mundo" mora ao lado do zoom.** O botão mais destrutivo da
  tela está na mesma fileira, com o mesmo visual, dos botões de vista.
  Só o `window.confirm` nativo protege o save.
- **10 checkboxes de camada sempre abertos**, ocupando metade do painel
  principal, misturando coisas de naturezas diferentes (nomes/recursos/
  detalhe são leitura; uso do solo/preço da terra são análise; escassez/
  demanda são alerta). Não há agrupamento, ícone nem legenda no mapa —
  a legenda de cada camada é uma frase enterrada no painel de detalhes.
- **Clicar no mundo só entra em fábrica.** Pessoa, casa, escola, praça:
  clicar não faz nada. Inspecionar alguém exige achar o nome na lista do
  painel e clicar em "inspecionar" — e a lista padrão mostra só 5
  pessoas ("quem precisa de atenção"). Não há clique-direito, hover com
  nome, nem seleção visível no 3D (anel, destaque).
- **Busca e filtro só filtram a lista.** Buscar "Maria" não voa até a
  Maria, não destaca no mapa, não sugere nomes. O filtro "carregando
  material" não marca os carregadores na cena.
- **Teclado quase inexistente:** só `+`, `-`, `0`, `F` e `Esc`. Sem
  espaço para pausar, sem setas/WASD para pan, sem números para
  velocidade, sem `Tab`/atalho para painéis.
- **Seguir pessoa é frágil.** A câmera cola na posição interpolada a
  cada frame, sem zona morta nem suavização (treme junto com a pessoa);
  qualquer arrasto cancela o seguir sem avisar; quando a pessoa entra
  num prédio, a câmera fica parada olhando a porta, sem dizer onde ela
  foi. O botão "parar de seguir" aparece dentro do painel de controles,
  longe de onde o olho está.
- **Qualidade e tema enterrados** como `<select>` no meio dos
  checkboxes, sem indicar o efeito (o que muda entre baixo/médio/alto
  só aparece como frase no painel de detalhes).

### 2.4 O que está ruim — câmera e zoom

- **Zoom instantâneo, sem transição.** Roda do mouse multiplica
  `viewSize` por `exp(deltaY × 0,0012)` e aplica na hora; botões pulam
  ×1,35; teclas ×1,3. Não há easing, inércia nem animação — a vista
  "estala" de um tamanho para outro.
- **Zoom não é ancorado no cursor.** Aproximar com a roda amplia em
  direção ao centro da tela, não ao ponto sob o mouse. Para olhar uma
  casa no canto, é zoom + arrastar + zoom + arrastar.
- **Níveis de leitura existem no papel, não na tela.** `ZOOM_LEVELS`
  (arquipélago/ilha/cidade/bairro/rua/prédio) só muda o rótulo no status
  e liga/desliga os pontos agregados de forma abrupta em `viewSize ≥ 50`
  (os corpos somem e viram pontos amarelos de uma vez). Não há barra de
  escala, não há indicação visual do nível, e o detalhe some de uma vez
  ao cruzar `detailDistanceForQuality` (10/16/26).
- **Limites confusos.** `viewSize` vai de 4 a 260, mas a cidade tem
  400×300 m: no máximo de afastamento a cidade vira um carimbo no meio
  do nada, e o pan é limitado à ilha inteira (km), não ao que faz
  sentido observar. No mínimo (4), a tela cobre ~8 m de altura — perto
  demais para ler uma pessoa, longe demais para ver a roupa.
- **Pan sem inércia e sem teclado**, com limiar de arrasto de 3 px que
  também decide se o clique vale (clique em fábrica é cancelado se o
  mouse andou mais de 5 px — fácil de errar).
- **Ângulo fixo para sempre.** A câmera é ortográfica com offset fixo
  (30, 34, 30): não gira, não inclina, não tem vista de cima para
  leitura de mapa. Pode ser decisão certa (simplicidade), mas hoje é
  limitação não declarada, não escolha.

### 2.5 O que está ruim — performance (cliente)

- **Sincronização pesada a cada 250 ms.** O cliente busca o mundo
  inteiro (`GET /api/world`, JSON completo) 4×/s e, a cada resposta,
  `syncWorld` reaplica tema, dia/noite, condição das casas, casas
  construídas, prédios de crescimento, alertas, marcadores de escassez e
  de demanda, segunda cidade e barco — e chama `renderDetails()`, que
  **reescreve o `innerHTML` inteiro do painel de detalhes e dos
  eventos**. Consequências: a rolagem do painel reseta, texto
  selecionado some, botões são recriados 4×/s e o navegador refaz layout
  de uma parede de texto sem necessidade. É também por isso que a busca
  precisa morar fora do painel (comentário no código: um input lá
  dentro perderia o foco).
- **`renderDetails` é quadrático disfarçado.** Dentro dele há
  `aliveResidents.filter(...)` por fábrica, `houseRecords.find(...)` e
  `residents.find(...)` por pessoa da lista, `economySummaryFor` e
  `alertSummaryFor` recalculados do zero — tudo a cada 250 ms, mesmo
  quando nada mudou. Com 20 pessoas é invisível; com 200–500, vira o
  gargalo do cliente antes da GPU.
- **Loop de animação também procura linear.** Em `animate()`, para cada
  boneco visível há um `world.residents.find(...)` por frame
  (O(n²) por frame) e clones de vetor por boneco. Com 500 pessoas são
  250 mil comparações por frame só para achar quem é quem.
- **Cena sem instanciamento.** `createCity.ts` (1.699 linhas) cria
  meshes individuais para árvores, postes, arbustos, barris, cercas,
  caixas de correio etc., cada um com material novo (`material(color)`
  cria um `MeshStandardMaterial` por chamada) e `castShadow = true` em
  quase tudo. Não há `InstancedMesh` no cliente. Draw calls crescem com
  cada casa nova da cidade.
- **Rótulos caros.** Cada nome é um sprite com canvas 512×128 próprio,
  `depthTest: false` (atravessa prédios) e escala fixa no mundo — de
  longe vira borrão gigante, de perto some no meio da rua.
- **Frame real nunca medido.** O orçamento do PLANO-FINAL §8.4 (60 fps
  alta/200 pessoas; 30 fps baixa/500) segue sem medição no PC de
  referência (GTX 1650/16 GB). Os prints da v1.4.0 foram renderizados
  em Chromium headless com SwiftShader (software) — não provam nada
  sobre o frame no PC do Isaac.

### 2.6 O que está ruim — performance (servidor)

- **Separação pessoa–pessoa O(n²) com até 10 passadas.**
  `separateBodies` (`shared/navigation.ts`) compara todos os pares, e
  `countBelow` repete a varredura completa a cada passada. Com 500
  pessoas são ~125 mil pares por passada. Medido na Fase F: tick médio
  de ~62–67 ms com 500 pessoas, contra o orçamento de ~41,7 ms/tick em
  6× (o servidor roda `speed` ticks a cada 250 ms). Em 1×/2× passa; em
  6× com cidade grande, o tempo simulado atrasa em relação ao relógio.
  O próprio comentário do código reconhece a ausência de grade espacial.
- **Sem telemetria.** Nem servidor nem cliente expõem tempo de tick,
  tempo de frame, draw calls ou tamanho do JSON. Otimizar hoje é
  adivinhar onde dói.

## 3. Visão do novo HUD — dashboard do observador

### 3.1 Layout em repouso (o que aparece sempre)

Quatro zonas fixas, nenhuma parede de texto:

```
┌──────────────────────────────────────────────────────────────┐
│ [relógio + data + clima]        [resumo da cidade: 1 linha]  │  topo
│                                                              │
│                                                              │
│                      CIDADE (3D)                             │
│                                                              │
│ [minimapa]        [⏸ 1× 2× 4× 6×]          [zoom − ▭ +]   │  base
└──────────────────────────────────────────────────────────────┘
```

- **Topo esquerdo — relógio.** Hora grande, data e estação embaixo,
  ícone de clima. É a âncora temporal da observação.
- **Topo direito — resumo da cidade em uma linha.** População, felicidade
  média com seta de tendência e o fato mais importante do momento
  ("falta madeira na oficina há 2 dias" ou "cidade tranquila"). Clicar
  abre o dashboard.
- **Base centro — controladores de tempo.** Pausar/continuar e as quatro
  velocidades como botões segmentados, sempre visíveis, com o estado
  atual destacado. É o controle mais usado; merece o lugar mais óbvio.
- **Base direita — zoom.** Botões − / +, barra de escala em metros e o
  nome do nível de leitura atual (cidade/bairro/rua/pessoa).
- **Base esquerda — minimapa** (decisão do Isaac, §10): a cidade em
  miniatura com o retângulo da vista atual; clicar/arrastar move a
  câmera. Se o minimapa ficar para depois, a zona guarda os atalhos de
  painéis.

Painéis abrem **sobre** a cidade, um de cada vez por lado, e fecham com
`Esc`, clique fora ou no próprio botão. Nada fica aberto por padrão além
das quatro zonas.

### 3.2 Dashboard (o painel que responde "como está a cidade?")

Abre pelo resumo do topo (ou tecla `D`). Cartões, não frases:

- **Pessoas:** população, nascimentos/mortes no mês, felicidade média
  com mini-gráfico de 30 dias, desempregados, quem precisa de atenção
  (lista curta clicável que voa até a pessoa).
- **Economia:** dinheiro da cidade, fundo municipal, preço do pão/comida
  com tendência, item mais vendido da semana, escassezes ativas com
  causa e desde quando (clicável → foca a fábrica).
- **Moradia:** famílias, casas ocupadas/livres, famílias aguardando
  casa, obras em andamento com barra de progresso e motivo de parada.
- **Trabalho e estudo:** vagas abertas por profissão, alunos por escola,
  matérias da faculdade abertas/aguardando professor.
- **História:** últimos marcos com data (o que hoje é uma lista enterrada
  vira linha do tempo clicável).
- **Eventos recentes:** os mesmos eventos da base, mas filtráveis por
  tipo (nascimento, obra, escassez, trabalho) e clicáveis para ir ao
  lugar.

Cada cartão tem no máximo: um número grande, uma tendência, uma frase de
causa e uma ação ("ver quem", "ir até lá"). Se um cartão precisa de
parágrafo, ele está errado.

### 3.3 Inspetores (o painel que responde "e isso aqui?")

Clicar em qualquer coisa no mundo abre o inspetor certo, à direita,
sempre no mesmo lugar, com a mesma estrutura (nome, estado agora,
detalhes, ações):

- **Pessoa:** retrato gerado do kit visual (roupa/cabelo reais dela),
  idade, família, casa, trabalho ou escola, habilidades, dinheiro,
  necessidades em barras, e a **decisão atual explicada** ("indo para a
  padaria porque está com fome e tem R$ 12"). Ações: seguir, ir até,
  ver família.
- **Família/casa:** moradores, condição da casa, aluguel/financiamento,
  dinheiro da família na semana, quem está em casa agora.
- **Empresa/serviço:** funcionários (clicáveis), estoque com barras,
  caixa, receita/despesa, reputação, escassez com causa. Botão "entrar"
  mantém o interior atual, agora como ação explícita em vez de clique
  escondido na fábrica.
- **Obra/lote:** etapa, progresso, material que falta, pedreiro, previsão.
- **Rua/praça/lugar:** nome, quem está lá agora, o que acontece ali.

Seleção visível no 3D: anel no chão sob a pessoa/prédio selecionado e
nome flutuante só do selecionado (não de todo mundo).

### 3.4 O que some do HUD atual

- O parágrafo da segunda cidade/comércio/barco enquanto o sistema
  estiver dormente (volta como cartão próprio se/quando religar).
- A legenda das camadas como frase: vira legenda visual no canto do mapa
  quando a camada está ativa.
- "Seed", largura da vista em metros como frase, distância de detalhe:
  viram rodapé discreto do painel de opções, não leitura principal.
- O botão "Reiniciar mundo" sai da fileira principal e vai para um menu
  de opções com confirmação desenhada (não `window.confirm`).

## 4. Controladores (cada controle com gesto, atalho e comportamento)

### 4.1 Tempo

| Controle | Gesto | Atalho | Comportamento |
|---|---|---|---|
| Pausar/continuar | botão segmentado | `Espaço` | pausa a simulação; a câmera continua livre; relógio mostra "pausado" |
| Velocidades 1× 2× 4× 6× | 4 botões segmentados | `1` `2` `3` `4` | troca direta, sem ciclo; o botão ativo fica destacado |
| Avançar 1 dia | botão "⏭ dia" | `N` | roda até a meia-noite seguinte na velocidade máxima e pausa (para ver o resultado do dia) — decisão do Isaac, §10 |

### 4.2 Câmera

| Controle | Gesto | Atalho | Comportamento |
|---|---|---|---|
| Zoom | roda do mouse ancorada no cursor; pinça no touch | `+` / `-` | suave, com easing e inércia curta; o ponto sob o cursor fica sob o cursor |
| Pan | arrastar com botão esquerdo ou do meio | setas / `WASD` | com inércia ao soltar; limitado à cidade + margem, não à ilha inteira |
| Ver cidade inteira | botão | `0` ou `Home` | voa (animação) até enquadrar o núcleo urbano atual, que cresce com a cidade |
| Focar lugar | clique no minimapa, busca ou cartão | — | voo suave até o alvo no nível de leitura adequado |
| Seguir pessoa | botão no inspetor ou duplo clique nela | `F` com pessoa selecionada | câmera acompanha com zona morta e suavização; se ela entrar num prédio, mostra selo "dentro da padaria" e espera na porta; arrastar pausa o seguir com aviso e botão "voltar a seguir" |
| Girar/inclinar | — | `Q`/`E` | **decisão do Isaac** (§10): manter ângulo fixo, permitir girar em passos de 45°, ou livre. O plano recomenda passos de 45° (leitura de mapa sem perder a orientação) |
| Modo foto | botão | `P` | esconde tudo; `Esc` ou clique volta. (Hoje é `F`; muda porque `F` vira seguir — registrar no painel de atalhos) |

### 4.3 Camadas (agrupadas, com ícone e legenda)

Três grupos, cada um com no máximo 4 itens, abertos sob demanda pelo
botão "Camadas" (atalho `C`), não sempre abertos:

- **Leitura:** nomes (só de prédios e do selecionado, por padrão),
  recursos, detalhe.
- **Análise:** uso do solo, preço da terra, transporte.
- **Alertas:** obras, alertas de moradia, escassez, demanda de moradia.

Ligar uma camada mostra a legenda visual dela no canto inferior do mapa
(cor + forma + nome) enquanto estiver ativa. Camadas de alerta ganham
contador no botão ("Alertas · 3") para o observador saber que há algo
sem precisar abrir.

### 4.4 Busca e filtros

- Busca (`/` foca o campo) com sugestões enquanto digita: pessoa,
  família, empresa, rua. `Enter` voa até o primeiro resultado e abre o
  inspetor. Busca vazia mostra "quem precisa de atenção" e lugares.
- Filtros viram **destaque no mapa**, não só filtro de lista: "desempregados",
  "carregando material", "precisando de atenção" acendem um marcador
  sobre quem se encaixa, com contador. Um filtro por vez; `Esc` limpa.

### 4.5 Opções

Painel único (engrenagem, atalho `O`): qualidade (baixo/médio/alto com
descrição do efeito e fps medido ao lado), tema de luz, tamanho da
interface, reduzir movimento (desliga inércia/easing), atalhos de
teclado listados, e "reiniciar mundo" no fim, separado, com confirmação
desenhada. Preferências continuam no `localStorage`, nunca no save.

### 4.6 Toque e celular

O iPhone SE é tela de observação real do Isaac, não enfeite: pinça para
zoom ancorado, arrastar para pan, toque para selecionar, toque longo
para seguir. Painéis viram folha inferior (bottom sheet) em vez de
sumirem — o dashboard e o inspetor precisam existir no celular, nem que
seja em versão resumida.

## 5. Zoom e níveis de leitura

Zoom **contínuo** (decisão do Isaac, §10; recomendação do plano), com
níveis de leitura como faixas que mudam o que é desenhado, com transição
suave (fade/escala), nunca corte seco:

| Nível | Vista (meia-altura) | O que mostra | O que esconde |
|---|---|---|---|
| Cidade | 60–140 m | quarteirões, ruas nomeadas, marcadores de alerta/escassez, pessoas como pontos coloridos por estado | corpos, nomes de pessoa, detalhe de quintal |
| Bairro | 25–60 m | casas com telhado, corpos simplificados (silhueta + cor da roupa), nomes de prédios | rosto/cabelo detalhado, objetos pequenos |
| Rua | 10–25 m | corpos completos, roupa, filas, portas, placas | — |
| Pessoa | 4–10 m | roupa e cabelo em detalhe, pensamento da pessoa selecionada em balão discreto | nomes dos outros |

Regras:

- **Ancorado no cursor** e com velocidade proporcional (aproximar de
  longe é rápido; perto, fino). Limites revistos: mínimo ~3,5 m (ver a
  roupa), máximo o que enquadra a cidade crescida + margem — não mais
  260 m fixos sobre uma cidade de 400 m.
- **Transição entre representações com fade cruzado** (ponto ↔ corpo,
  detalhe liga/desliga) ao longo de ~200 ms de zoom, sem "pop".
- **Barra de escala sempre visível** (0—10 m / 0—50 m conforme o nível)
  e nome do nível no controle de zoom.
- **Detalhe por distância de verdade:** o corte atual é global
  (`detailDistanceForQuality`); o novo é por objeto, com LOD por
  distância à câmera (ver §7), para a rua em foco estar detalhada mesmo
  com a cidade inteira na tela.

## 6. Gráficos — o que melhorar a partir do estado atual

Sem quebrar as invariantes: sem clipping de roupa, sem sobreposição de
pessoas, uma casa por família, nada surge do nada. Melhorar leitura e
beleza, não trocar o estilo.

### 6.1 Cidade

- **Chão e ruas com leitura de mapa:** calçada, meio-fio e faixa de
  pedestre com contraste certo em qualquer tema; rua nomeada no chão ou
  em placa legível no nível bairro; praça com caminho, bancos e sombra
  de árvore desenhados como lugar, não como sobra de lote.
- **Prédios com identidade de função:** padaria, mercado, escola, posto
  e usina reconhecíveis pela forma e pela placa antes de ler o nome
  (toldo, vitrine, chaminé, quadra). Hoje a identidade depende demais
  do rótulo flutuante.
- **Casas:** manter o kit modular (telhados/varandas/cercas/quintais),
  mas com variação de cor de parede e telhado por família e desgaste
  visível conforme a condição (a dessaturação atual é sutil demais para
  ler de longe).
- **Luz e sombra:** sombras suaves com mapa de sombra ajustado à vista
  (hoje o frustum é fixo); janela acesa e poste com brilho contido à
  noite, sem estourar; transição dia/noite já existe — calibrar para o
  HUD continuar legível nos três temas.
- **Clima:** chuva e neblina já existem; ganhar nuvem de sombra passando,
  poça/reflexo simples na rua quando chove e vento nas árvores — sempre
  como leitura do clima, nunca escondendo informação.

### 6.2 Personagens

- **Silhueta legível de longe:** no nível bairro, corpo simplificado com
  a cor dominante da roupa e do cabelo — dá para reconhecer quem é quem
  sem nome flutuante.
- **Animação com intenção:** andar com balanço de braços proporcional à
  velocidade, carregar com caixa/madeira visível nas mãos (hoje o
  carregamento é mais texto que imagem), trabalhar com gesto do ofício,
  cansado com postura, criança correndo. Fila com corpo virado para a
  porta, não para o nada.
- **Pensamento visível sob demanda:** balão discreto só para a pessoa
  selecionada/seguida, com o motivo da decisão — a explicabilidade que
  hoje mora numa frase do painel passa a morar na cena.
- **Rótulos novos:** nome só de prédio e do selecionado por padrão;
  sprite menor, com teste de profundidade ligado (não atravessa prédio)
  e escala que compensa o zoom para manter tamanho de leitura constante.

### 6.3 Interface (visual do HUD em si)

- Sistema visual próprio e consistente: tokens de cor/espaçamento/tipo,
  cartões com raio e sombra únicos, ícones desenhados (SVG) em vez de
  texto em botão pill, estados de hover/foco/ativo visíveis, foco de
  teclado sempre aparente.
- Tipografia com escala clara: número grande do cartão, rótulo pequeno
  em caixa alta, corpo legível — nada de tudo em 12 px.
- Cor com função e redundância: alerta nunca é só cor (ícone + forma +
  texto), como já pede o PLANO-FINAL §8.
- Movimento curto e consistente (150–250 ms, mesmo easing) em painéis,
  cartões e câmera; opção "reduzir movimento" desliga tudo.

## 7. Otimização

### 7.1 Medição primeiro (antes de otimizar qualquer coisa)

- **Painel de performance do desenvolvedor** (atalho `F2` ou `?perf=1`):
  fps, tempo de frame (média e p95), draw calls, triângulos, tempo do
  último tick do servidor, tamanho do JSON de `/api/world` e tempo de
  `renderDetails`. Sem isso, toda otimização é chute.
- **Cenas de referência fixas:** cidade inicial (20 pessoas), cidade
  média (~200) e cidade grande (~500), geradas por seed conhecida, para
  medir frame e tick sempre nas mesmas condições e registrar no
  relatório de cada fase.
- **Metas (PC de referência, GTX 1650/16 GB), herdadas e precisadas:**
  60 fps em qualidade alta com 200 pessoas; 30 fps em qualidade baixa
  com 500; tick médio ≤ 20 ms com 200 pessoas e ≤ 41,7 ms com 500 em
  6× (o orçamento atual); JSON de sincronização sem travar a main thread
  (nenhum frame > 50 ms por causa de HUD).

### 7.2 Cliente

1. **HUD incremental, nunca `innerHTML` inteiro.** Painéis atualizam só
   os valores que mudaram (texto de nós existentes), no máximo a cada
   500 ms para números e na hora para seleção/clique. Rolagem, foco e
   seleção de texto sobrevivem. Isso sozinho mata a maior fonte de
   travamento percebido.
2. **Índices em vez de procuras lineares.** Mapas `id → pessoa/casa/
   fábrica` reconstruídos uma vez por sincronização; `animate()` e
   `renderDetails` param de fazer `find`/`filter` por item por frame.
3. **Sincronização mais leve.** Avaliar, nesta ordem: (a) enviar só o
   que mudou (delta) ou (b) separar o que muda rápido (posições/estado)
   do que muda devagar (economia, história, moradias) em cadências
   diferentes. Posição já é interpolada no cliente com atraso de 650 ms;
   o HUD não precisa de 4 Hz para tudo.
4. **Instanciamento e materiais compartilhados.** Árvores, postes,
   arbustos, cercas, barris e peças repetidas de casa viram
   `InstancedMesh` com material único por cor da paleta (cache de
   materiais em vez de `new` por chamada). Meta: draw calls da cidade
   inicial abaixo de ~150 em qualidade alta.
5. **LOD por objeto e por zoom** (níveis da §5): corpo completo →
   silhueta → ponto, com fade; detalhe de quintal/rua só perto da
   câmera; sombras só do que está na vista, com frustum seguindo o zoom.
6. **Rótulos com orçamento:** no máximo N rótulos visíveis (prédios +
   selecionado + alertas), textura compartilhada/atlas em vez de um
   canvas 512×128 por nome.

### 7.3 Servidor

1. **Grade espacial na separação.** `separateBodies` passa a consultar
   só vizinhos da célula (célula ≥ distância mínima), reconstruindo a
   grade a cada passada para não ficar obsoleta no meio dela — a
   objeção registrada no comentário atual. O comportamento (distância
   mínima, âncoras de fila, empurrão recusado fora do caminho) não muda;
   os testes de invariante existentes são a rede de segurança. Meta:
   tick com 500 pessoas dentro do orçamento de 6×.
2. **Passadas com saída antecipada de verdade:** `countBelow` deixa de
   varrer todos os pares; a própria passada conta violações restantes.
3. **Telemetria de tick** exposta em `/api/world` (ou endpoint próprio):
   tempo médio/p95 do tick e da separação, para o painel de performance
   mostrar o servidor sem ferramenta externa.

### 7.4 O que não otimizar agora

- Trocar Three.js ou reescrever o renderizador: não é o gargalo provado.
- WebSocket no lugar do polling de 250 ms: só se a medição mostrar que
  o polling/delta não basta.
- Reduzir a simulação (menos sistemas) em nome de fps: a cidade é o
  produto; otimiza-se a apresentação e os algoritmos, não a vida dela.

## 8. Fases de implementação

Mesmo rito das fases A–F: implementa → `typecheck` → `npm test` →
`build` → servidor real → medição registrada → documenta → versão.
Versões a partir da v1.4.0. Nenhuma fase muda regra da simulação nem
formato de save, exceto onde dito (telemetria é campo novo opcional).

### Fase G — Medição e fundação da interface · v1.5.0

- **Escopo:** painel de performance (`F2`), cenas de referência
  (20/200/500), registro da linha de base (frame, tick, draw calls,
  JSON) no relatório; tokens visuais e esqueleto do novo layout (quatro
  zonas) com os controles atuais migrados sem mudar comportamento;
  HUD incremental para status/eventos; índices `id → entidade` no
  cliente.
- **Arquivos prováveis:** `client/index.html`, `client/src/style.css`
  (reescrita), `client/src/ui/` (novos componentes: `shell.ts`,
  `perf.ts`, `tokens.css`), `client/src/main.ts` (extração),
  `server/src/index.ts` (telemetria de tick).
- **Aceitação:** linha de base publicada com números; nenhum frame de
  HUD > 50 ms na cidade inicial; comportamento idêntico ao atual.
- **Pronto quando:** dá para medir qualquer fase seguinte contra a linha
  de base, e a tela já tem a moldura nova.

### Fase H — Dashboard e controladores · v1.6.0

- **Escopo:** resumo de uma linha, dashboard em cartões (§3.2),
  controladores de tempo segmentados com atalhos, camadas agrupadas com
  legenda e contadores, busca com sugestões e voo até o resultado,
  filtros como destaque no mapa, painel de opções, eventos clicáveis e
  filtráveis, folha inferior no celular. Some a parede de texto e a
  informação dormente da segunda cidade.
- **Arquivos prováveis:** `client/src/ui/dashboard.ts`, `controls.ts`,
  `layers.ts`, `search.ts`, `options.ts`, `client/src/main.ts`,
  `shared/viewOptions.ts` (preferências novas).
- **Aceitação:** responder "como está a cidade?", "o que está faltando?"
  e "quem precisa de atenção?" em ≤ 2 cliques e ≤ 5 s cada, no PC e no
  celular; teste de uso registrado com prints.
- **Pronto quando:** o Isaac entende a cidade pelo dashboard sem abrir
  nenhuma lista de frases.

### Fase I — Câmera e zoom · v1.7.0

- **Escopo:** zoom contínuo ancorado no cursor com easing/inércia,
  níveis de leitura com fade cruzado (§5), barra de escala, pan com
  inércia e teclado, voo suave para foco/busca/"ver cidade", seguir
  pessoa com zona morta e selo de "dentro de…", minimapa (se aprovado),
  giro em passos de 45° (se aprovado).
- **Arquivos prováveis:** `client/src/camera.ts` (novo),
  `client/src/main.ts`, `shared/terrain.ts` (`ZOOM_LEVELS` revistos),
  `client/src/city/createCity.ts` (fades de representação).
- **Aceitação:** zoom da cidade inteira até uma pessoa sem corte seco e
  sem perder o alvo; seguir uma pessoa por um dia simulado sem tremor
  nem perda; prints dos quatro níveis de leitura.
- **Pronto quando:** navegar parece um mapa de verdade, não uma planilha
  com roda do mouse.

### Fase J — Inspetores e clique no mundo · v1.8.0

- **Escopo:** clique em pessoa/casa/empresa/obra/lugar abre o inspetor
  certo (§3.3) com seleção visível no 3D, hover com nome, duplo clique
  para seguir/entrar, balão de decisão do selecionado, retrato da
  pessoa a partir do kit visual. Interior de fábrica vira ação
  explícita do inspetor.
- **Arquivos prováveis:** `client/src/ui/inspector.ts`,
  `client/src/picking.ts` (novo), `client/src/workers/createWorker.ts`
  (retrato/destaque), `client/src/main.ts`.
- **Aceitação:** clicar em qualquer pessoa visível abre o inspetor dela
  em 1 clique, inclusive em movimento e em fila; nenhuma seleção errada
  nos testes de picking com cena de referência.
- **Pronto quando:** tudo que se vê pode ser perguntado com um clique.

### Fase K — Gráficos da cidade e dos personagens · v1.9.0

- **Escopo:** §6 inteiro — leitura de ruas/praça, identidade dos
  prédios, variação e desgaste das casas, luz/sombra calibradas, clima
  com presença, silhueta legível, animação com intenção, carregamento
  visível, rótulos novos com orçamento.
- **Arquivos prováveis:** `client/src/city/createCity.ts`,
  `client/src/city/houseKit.ts`, `client/src/workers/createWorker.ts`,
  `client/src/workers/parts.ts`, `client/src/ui/label.ts` (reescrita),
  `shared/cityDetail.ts`.
- **Aceitação:** teste de identidade (20 pessoas distinguíveis sem nome)
  e de clipping continuam verdes; prints antes/depois nos três temas e
  nos quatro níveis de leitura; frame dentro da meta da §7.1.
- **Pronto quando:** de longe se lê a cidade, de perto se reconhece a
  pessoa — e está bonito nos dois.

### Fase L — Otimização profunda e blindagem · v2.0.0

- **Escopo:** grade espacial na separação, instanciamento e cache de
  materiais, LOD por objeto, sincronização em cadências/delta se a
  medição pedir, varredura de invariantes completa, estresse
  200/500 pessoas com frame e tick registrados, documentação fechada
  (`REQUISITOS.md`, `BACKLOG.md`, relatório da atualização).
- **Arquivos prováveis:** `shared/navigation.ts`,
  `client/src/city/createCity.ts`, `client/src/main.ts`,
  `server/src/index.ts`, `server/src/simulation/world.ts` (só
  telemetria), testes de estresse.
- **Aceitação:** metas da §7.1 cumpridas e registradas (60 fps alta/200,
  30 fps baixa/500, tick de 500 dentro do orçamento de 6×); 2 anos em
  5 seeds sem violar invariante; revisor independente no final, como na
  v1.4.0.
- **Pronto quando:** bonito, fluido e medido — a atualização merece o
  2.0.0.

### Ordem e dependências

G (medir) → H (dashboard) → I (câmera) → J (inspetores) → K (gráficos)
→ L (otimizar e blindar). H e I podem trocar de ordem se o Isaac
preferir sentir o zoom novo antes do dashboard; G é pré-requisito de
todas e L fecha. K depende dos níveis de leitura da I para o LOD fazer
sentido.

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Redesign virar enfeite e esconder informação que hoje existe | Inventário da §2 como checklist: tudo que o HUD atual mostra tem destino nomeado no novo (cartão, inspetor, legenda ou rodapé de opções) |
| HUD novo pesar mais que o antigo | Fase G mede antes; orçamento de frame de HUD por fase; componentes sem framework pesado |
| Grade espacial mudar o comportamento da separação | Mesmos testes de invariante (distância mínima, fila, porta) + varredura completa antes/depois com as mesmas seeds |
| Zoom contínuo + LOD gerarem "pop" e tremor | Fade cruzado com histerese nas faixas; prints e vídeo curto de conferência por fase |
| Celular ficar para trás de novo | Aceitação de cada fase inclui a folha inferior no iPhone SE; nada de `display: none` em painel essencial |
| Escopo crescer (carros, segunda cidade, religião…) | Fora deste plano, como no PLANO-FINAL: esta atualização é observação, não sistemas novos |

## 10. Decisões do Isaac (nada assumido)

Marcadas para ele travar antes da fase indicada:

1. **Dashboard:** abre sob demanda (recomendado) ou fica sempre visível
   numa lateral? — trava a Fase H.
2. **Zoom:** contínuo com níveis de leitura (recomendado) ou níveis
   discretos que "grudam" (cidade/bairro/rua/pessoa)? — trava a Fase I.
3. **Câmera:** ângulo fixo como hoje, girar em passos de 45°
   (recomendado) ou giro livre? — trava a Fase I.
4. **Minimapa:** entra já na Fase I ou fica para depois? — Fase I.
5. **Cartões essenciais do dashboard:** pessoas, economia, moradia,
   trabalho/estudo, história e eventos são os propostos — falta ou
   sobra algum? — trava a Fase H.
6. **"Avançar 1 dia"** como controlador de tempo: entra ou é
   gamificação disfarçada? — Fase H.
7. **Tema visual do HUD:** escuro translúcido como hoje, claro, ou os
   dois seguindo o tema de luz da cidade? — trava a Fase G.
8. **Nomes flutuantes:** só prédios + selecionado (recomendado) ou
   todo mundo, como hoje? — Fase K.
