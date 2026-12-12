# Cidade Menor — Plano Final (modelo do zero)

**Documento de plano — 2026-12-11.** Decisão do Isaac: o mundo atual (até a
v0.65.0) é só teste e pode ser descartado. A partir daqui existe **um único
modelo final**, que começa do zero. Este documento é o plano completo desse
modelo. **Nenhuma implementação foi feita a partir dele ainda** — cada fase
só começa depois que o Isaac aprovar o plano (e, fase a fase, o escopo).

Versão de partida: v0.65.0 publicada (commit `6561eedf`, save v44).
Versão alvo do modelo final: **1.0.0** na conclusão da Fase B (ver §2.5).

---

## 1. Visão do modelo final

Uma cidade que **nasce vazia e cresce na frente do observador**. No dia 1 há
um terreno plano, um punhado de famílias, as construções mínimas para viver e
trabalhar, ruas e calçadas ligando tudo. Nada além disso. Cada casa, cada
prédio, cada emprego novo, cada rua a mais e cada morador novo aparecem por
um motivo visível: alguém precisou, alguém pagou, alguém construiu, alguém
se mudou.

O observador abre o mundo e vê, sem precisar clicar em nada:

- **5 a 7 famílias, uma casa por família**, cada uma com nome, rosto e rotina.
- Gente **andando a pé** pelas ruas e calçadas, sem atravessar ninguém,
  entrando nos lugares e saindo deles.
- Uma **economia que mexe na tela**: o mercado vende mais pão quando a
  padaria produz, o preço sobe quando o material acaba, alguém sai a pé para
  buscar madeira na mata ou pedra na pedreira, e a cidade sente quando falta.
- Uma cidade **maior e legível**: praça com tamanho de praça, casas com
  quintal, prédios que ocupam espaço de verdade, distância que custa tempo.
- **Gráficos personalizados e bonitos**: cada pessoa reconhecível de longe,
  roupa que veste o corpo sem atravessar, casas e prédios com identidade.

### 1.1 O que o Isaac testou e reprovou (o problema que este plano resolve)

- Cidade **pequena demais e bagunçada**: tudo amontoado num miolo de
  52×38 unidades, com a praça no meio do bolo de gente e de casas.
- **Tudo pré-montado**: 6 fábricas, escola e faculdade já existem no dia 1,
  com estoque e dinheiro. A cidade não nasce — ela já está pronta.
- **Famílias sem casa própria**: 12 moradores em 6 casas, 2 por casa, e as
  casas novas só aparecem quando tudo enche, numa fila fixa e invisível.
- **Bonecos se atravessando**: as pessoas andam umas por cima das outras e
  a roupa atravessa o corpo (o boneco atual é uma cápsula com uma esfera de
  cabelo por cima e braços/pernas embutidos no tronco — ver §6).
- **Gráficos feios e pouco personalizados**: pouca variação real, paleta
  chapada, prédios que parecem clones.

---

## 2. Princípios (regras que nenhuma fase pode quebrar)

1. **Nada surge do nada.** Casa exige lote, dinheiro, material e trabalhador.
   Emprego exige vaga e caixa da empresa. Serviço público exige orçamento,
   prédio e equipe. Material não aparece: é extraído, transportado e
   estocado.
2. **Uma casa por família.** Cada família tem sua moradia desde o dia 1.
   Ninguém mora "em cima" de outra família. Casal novo ou filho que sai de
   casa só forma novo lar quando há casa — construída, comprada ou alugada.
3. **Sem sobreposição.** Duas pessoas nunca ocupam o mesmo ponto. Ninguém
   atravessa parede, prédio, outra pessoa ou a própria roupa. O que não cabe
   no espaço, não acontece — vira fila, espera ou desvio.
4. **Escala única e real.** Um metro é um metro em todo lugar: na rua, na
   casa, na pessoa e no mapa. Distância custa tempo de vida e de entrega.
   (O modelo atual tem duas escalas convivendo — ver §2.4.)
5. **Economia visível.** Todo número importante aparece no HUD ou no mapa:
   o que está vendendo, o que está faltando, quem está indo buscar, quanto
   tempo leva. Escassez tem causa visível e recuperação possível.
6. **Sem invenção.** Se falta professor de uma matéria, o curso não abre —
   e o HUD diz isso. Se falta material, a obra para — e o HUD diz por quê.
   O sistema nunca inventa gente, dinheiro ou material para tapar buraco.
7. **Observador, sem gamificação.** Sem objetivo, recompensa, desbloqueio,
   pontuação ou vitória. O prazer é assistir a cidade viver e crescer.
8. **Determinismo.** Mesma seed, mesmo mundo inicial. Toda decisão guarda
   motivo legível. Bug reproduzível a partir de save + seed + versão.

### 2.1 O que continua valendo dos requisitos originais

- Tempo: **1× = 1 minuto simulado por segundo real**, velocidades 1×/2×/4×/6×,
  passo interno de 0,25 minuto simulado. Fechar o navegador não apaga o save.
- IA por Utility AI + máquina de estados + instituições; sem LLM por pessoa.
- Invariantes de balanceamento (RF-05/RNF-05): dinheiro nunca negativo,
  empresa não paga salário infinito, obra não avança sem material e
  trabalhador, população não explode sem moradia/comida, preço dentro de
  limites, emergência é evento e não ruído.

### 2.2 O que é descartado do mundo atual

| Item atual | Destino no modelo final |
|---|---|
| Mundo inicial com 12 moradores, 6 casais, 6 casas | **Descartado.** Novo gerador do zero (§4) |
| 6 fábricas pré-montadas com estoque e dinheiro | **Descartado.** Só os edifícios do kit inicial existem no dia 1 (§4) |
| Escola e faculdade prontas no dia 1 | **Descartado.** Escola pequena no kit; faculdade só quando houver professor por matéria (§7) |
| Layout fixo 52×38 com lotes futuros e fila de construção fixa (casa-7…10, prédio, vilas, condomínios) | **Descartado.** Novo layout em grade de ruas (§5) e construção por demanda (§7) |
| Segunda cidade, comércio entre cidades, governo local do povoado | **Adiado.** Volta depois que a cidade principal crescer (§9) |
| Save v44 e migrações v3→v44 | **Descartado.** Saves antigos são de teste e não migram (§2.5) |

### 2.3 O que é reaproveitado

| Sistema atual | Reaproveitamento |
|---|---|
| `shared/life.ts` — educação, profissões, desempenho, prova, turnos, roupas (regras) | **Reaproveita** quase inteiro; profissões ganham catálogo maior (§7.3) |
| `shared/housing.ts` — aluguel, compra, financiamento, reforma, pedreiro | **Reaproveita** a lógica; os números são recalibrados para o kit inicial |
| `server/src/economy/market.ts` — mercado e preços | **Reaproveita** como base; ganha preço por oferta/demanda e escassez visível (§6.4) |
| `shared/reputation.ts` — reputação de fábrica | **Reaproveita** quando houver empresas com marca |
| `shared/balance.ts` + testes de varredura | **Reaproveita** o harness; invariantes ganham os novos (sem sobreposição, uma casa por família) |
| `shared/calendar.ts`, `shared/weather.ts`, `shared/viewOptions.ts`, `shared/mapLayers.ts` | **Reaproveita** |
| `scripts/run-city.mjs` — supervisor com auto-update | **Reaproveita** (já tem as correções de parser e instância única) |
| `shared/secondCity.ts`, `shared/trade.ts`, `shared/boat.ts` | **Guardado para depois.** Não entra no modelo final até a cidade principal estar madura (§9) |

### 2.4 O problema da escala (decisão técnica central)

Hoje convivem **duas escalas**: o terreno diz que 1 unidade = 100 m
(ilha de 36×26 km), mas a cidade é desenhada como se 1 unidade ≈ 1 m
(casa com ~2 unidades de largura, pessoa com ~1,8 unidade de altura).
Na prática, a pessoa desenhada teria 180 m de altura se a escala do terreno
valesse — e a cidade inteira caberia num quarteirão. É por isso que tudo
parece pequeno e amontoado: **o mapa da cidade é minúsculo em metros reais**.

**Decisão do plano (a confirmar pelo Isaac): uma escala só, 1 unidade = 1 m
dentro da cidade.** O terreno/ilhas em quilômetros vira uma camada macro
separada (o "mapa-múndi"), e a cidade vive em metros. Consequência direta:

- Núcleo inicial proposto: **≈ 400 × 300 m** (quarteirões de 60 × 40 m).
- Rua: **7 m** de largura (duas faixas de pedestre + circulação);
  calçada: **2 m** de cada lado.
- Casa térrea: **≈ 8 × 10 m** com quintal; praça: **≈ 40 × 30 m**.
- Pessoa: **1,55–1,90 m** de altura conforme idade/sexo; raio de colisão
  **0,35–0,45 m**.
- A pé a ~5 km/h, atravessar a cidade leva ~5 minutos simulados — tempo que
  pesa na rotina, no atraso e na escolha de emprego/casa.

### 2.5 Versionamento e save

- **O modelo final recomeça em 1.0.0** (proposta). As versões 0.x foram o
  protótipo de teste; a 1.0.0 é a cidade do zero.
- **Save novo, versão 1.** Saves v3–v44 **não migram**: são saves de teste,
  e o Isaac autorizou descartar o mundo. O `data/world.json` antigo é
  arquivado (não apagado sem confirmação) e o mundo novo começa limpo.
- A partir da 1.0.0, migrações voltam a ser obrigatórias: nenhuma versão
  apaga o mundo do modelo final.

---

## 3. O kit inicial — a cidade no dia 1

**Proposta (números a confirmar pelo Isaac — ver §10).** O kit é o mínimo
para a cidade funcionar, nem um prédio a mais:

### 3.1 Pessoas (proposta: 20)

| Papel | Qtd | Por quê |
|---|---|---|
| Operador da usina de energia | 3 | Energia é pré-requisito de tudo; sem ela nada funciona |
| Padeiro + atendente da padaria | 2 | Comida pronta todos os dias |
| Professor da escola | 1 | Escola abre no dia 1 com 1 turma |
| Crianças em idade escolar | 2 | Alunos da primeira turma |
| Médico + enfermeiro do posto de saúde | 2 | Saúde básica sem hospital |
| Vendedor + estoquista do mercado | 2 | Venda de comida e bens básicos |
| Pedreiros/construtores | 2 | Quem constrói a próxima casa |
| Lenhador/extrator (mata/pedreira) | 2 | Madeira e pedra para construir |
| Fazendeiro | 1 | Comida crua para a padaria e o mercado |
| Cozinheiro do mercado/padaria | 1 | Refeições prontas |
| Artesão da oficina (móveis/ferramentas) | 1 | Móveis e ferramentas básicas |
| Criança pequena (fora da escola) | 1 | Família com filho pequeno |
| **Total** | **20** | |

**Famílias (proposta: 7).** As 20 pessoas se organizam em 7 famílias
(casais com 0–2 filhos, 1 solteiro adulto, 1 idoso morando com o filho —
a confirmar). **Cada família tem uma casa no dia 1: 7 casas.**
Ninguém começa sem-teto, ninguém divide casa com outra família.

**Habilidades limitadas (decisão do Isaac).** Cada pessoa tem **2–3
habilidades** no máximo (ex.: o pedreiro sabe construir e carregar, não
sabe operar a usina nem dar aula). Profissão exige habilidade + escolaridade.
Quem não tem a habilidade não ocupa a vaga — e o HUD mostra a vaga aberta
com o motivo ("falta pedreiro com habilidade de alvenaria").

### 3.2 Edifícios do dia 1 (só estes)

| Edifício | Função no dia 1 |
|---|---|
| 7 casas (uma por família) | Moradia, com quintal e endereço na rua |
| Usina de energia (pequena) | Gera energia para padaria, mercado, escola e casas |
| Padaria | Produz pão com farinha/comida da fazenda |
| Mercado | Vende comida e bens básicos; tem estoque visível |
| Escola (1 sala, 1 turma) | Aula para as 2 crianças, 08:00–12:00 |
| Posto de saúde | Atende doença e acidente leve |
| Oficina | Móveis e ferramentas; repara o que quebra |
| Fazenda (fora do núcleo) | Planta/colhe comida; fica a pé do mercado |
| Mata + pedreira (fora do núcleo) | Madeira e pedra; o lenhador vai buscar a pé |
| Praça | Encontro, lazer e descanso; tamanho real (§5) |

**Não existe no dia 1:** faculdade, hospital, prefeitura, delegacia,
bombeiros, templo, fábrica grande, condomínio, prédio, segunda cidade.
Tudo isso nasce depois, por demanda (§7).

### 3.3 Dinheiro e material no dia 1 (proposta, a calibrar)

- Cada família começa com **R$ 300–600** (variação por seed), não com
  milhares: o dinheiro tem que ser ganho.
- Estoque inicial pequeno e visível: madeira 20, pedra 15, comida 30,
  energia 10. O suficiente para ~1 semana — depois disso, ou a cidade
  produz, ou sente falta.
- Nenhuma empresa começa com caixa grande. A usina, a padaria e o mercado
  pagam salário com o que vendem; se não venderem, atrasam — e isso aparece.

### 3.4 Distribuição no mapa (variação com interligação)

- O núcleo nasce **perto de água e dos recursos**: fazenda e mata/pedreira
  a 5–10 minutos a pé do centro (não coladas, não inalcançáveis).
- A seed varia: posição das casas na rua, qual família mora onde, ordem das
  construções no quarteirão, nomes e rostos. **O que não varia:** as regras
  de interligação — casa sempre na rua, trabalho sempre alcançável a pé,
  recurso sempre a distância de caminhada, praça sempre no centro.
- Terreno **plano por enquanto** (decisão do Isaac). Relevo, rio e lago
  voltam depois (§9).

---

## 4. Fase A — Fundação técnica do modelo final

**Objetivo:** trocar o chão do projeto sem quebrar o que funciona.
Sem esta fase, todo o resto é construído sobre a escala errada.

### Escopo

1. **Nova escala única** (§2.4): 1 unidade = 1 m na cidade; camada macro
   em km só para o mapa-múndi. Constante única `METERS_PER_UNIT = 1` e
   remoção da conversão antiga (1u = 100 m) do código da cidade.
2. **Novo layout em grade de ruas** (`shared/layout.ts` reescrito):
   quarteirões, ruas com nome, calçadas, lotes numerados, praça central.
   Lote é dado, não código fixo: `Lot { id, street, number, x, z, w, d,
   use: residencial | comercial | serviço | praça | vazio }`.
3. **Novo gerador de mundo** (`createWorld` reescrito em
   `server/src/simulation/world.ts`): gera o kit inicial (§3) a partir da
   seed; nada pré-montado além do kit.
4. **Save v1**: `WorldState.version = 1`, migração = recomeço (saves antigos
   arquivados, não migrados). `data/world.json` antigo preservado como
   `data/world-v044-backup.json` antes do primeiro start do modelo final.
5. **Docs**: `docs/REQUISITOS.md` (RF-01/RF-23/RF-25 reescritos para o
   modelo final), `docs/BACKLOG.md` (novo quadro do modelo final),
   `docs/MUNDO-E-ESCALA.md` (escala única e grade de ruas).

### Arquivos prováveis

- `shared/layout.ts` (reescrita), `shared/types.ts` (novos tipos
  `Lot`, `Street`, `StarterKit`), `shared/terrain.ts` (camada macro
  separada da cidade), `server/src/simulation/world.ts` (novo `createWorld`
  + migração v44→v1 como recomeço documentado),
  `server/src/agents/residents.ts` (`createResidents` do kit),
  `server/src/factories/factories.ts` (só usina/padaria/oficina no kit),
  `docs/REQUISITOS.md`, `docs/BACKLOG.md`, `docs/MUNDO-E-ESCALA.md`.

### Testes de aceitação

- `createWorld(seed)` gera 20 pessoas, 7 famílias, 7 casas, 10 edifícios
  do kit, zero faculdade/hospital/prefeitura.
- Mesma seed → mesmo kit (nomes, casas, lotes).
- Nenhum lote se sobrepõe a outro; toda casa tem frente para uma rua.
- Save v1 carrega após reiniciar; save v44 antigo não é carregado como
  mundo final (é arquivado e o servidor avisa).

### Critério de "pronto"

Mundo novo abre, mostra o kit inicial no mapa, e `npm test` + `typecheck` +
`build` passam. **Versão: 0.66.0** (base técnica; o 1.0.0 chega na Fase B).

---

## 5. Fase B — Ruas, calçadas e circulação a pé

**Objetivo:** a cidade parecer e se comportar como cidade: gente andando
na rua, na calçada, sem se atravessar, entrando e saindo dos lugares.

### Escopo

1. **Ruas e calçadas como dados, não desenho.** Cada rua tem geometria,
   nome e calçadas laterais; o A* passa a custar menos na calçada/rua e
   **proíbe atalho por dentro de lote** (hoje o pedestre corta pelo miolo
   dos lotes porque só o prédio é obstáculo).
2. **Colisão pessoa–pessoa.** Cada pessoa tem raio de colisão (0,35–0,45 m).
   Ao andar, aplica-se separação: se dois corpos se aproximam, ambos
   desviam (repulsão suave, sem teleporte). Em fila (porta, mercado),
   formam fila de verdade: um atrás do outro, com distância mínima.
3. **Entrar e sair de verdade.** Cada edifício tem porta(s) e um ponto de
   entrada. Chegar ao trabalho/escola/casa = andar até a porta, atravessar
   (fade curto no cliente) e mudar `location` para dentro. Sair é o inverso.
   Não existe mais "estar na fábrica" estando no meio da rua.
4. **Pontos de espera e encontro.** Praça com bancos e caminhos internos;
   ponto de ônibus desenhado mas sem ônibus (fica para depois); fila do
   mercado e da padaria com posições marcadas no chão.
5. **Mapa maior.** Núcleo de ~400 × 300 m (§2.4), com lotes vazios
   reservados para o crescimento — visíveis como terreno baldio, não como
   buraco no mapa.

### Arquivos prováveis

- `shared/navigation.ts` (reescrita: grade de 0,5 m, ruas como dado,
  separação), `shared/layout.ts` (ruas, calçadas, portas, pontos de fila),
  `server/src/agents/residents.ts` (rotina com entrar/sair e espera),
  `client/src/city/createCity.ts` (ruas, calçadas, portas, praça real),
  `shared/types.ts` (`location` ganha `dentro`/`fora` por edifício).

### Testes de aceitação

- Simulação de 30 dias: **zero** pares de pessoas a menos de 0,7 m um do
  outro fora de fila; zero pessoas dentro de footprint de prédio.
- Pessoa vai de casa ao trabalho só por rua/calçada (rota auditável).
- Entrar na escola muda `location` para `school` **na porta**, não no
  meio do caminho; sair devolve para a calçada.
- 20 pessoas andando ao mesmo tempo não travam o tick (orçamento de
  performance em §8.4).

### Critério de "pronto"

Assistir 1 dia simulado em 1× e ver gente andando, desviando, entrando e
saindo — sem nenhum atravessamento visível. **Versão: 1.0.0 (modelo final).**

---

## 6. Fase C — Economia visível e viva

**Objetivo:** o Isaac ver a economia mexendo: o que vende, o que falta,
quem vai buscar, quanto tempo leva.

### Escopo

1. **Materiais com origem e transporte a pé.** Madeira (mata), pedra
   (pedreira), comida (fazenda), energia (usina). Cada material tem
   **ponto de origem no mapa**, estoque por edifício e transporte feito
   por gente: o lenhador vai à mata, corta, volta carregando (visível:
   ele anda mais devagar com carga e o HUD mostra "voltando com 5 madeira").
2. **Mercado com preço por oferta e demanda.** Preço-base por item com
   variação limitada (±30%): vende muito → preço cai; falta no estoque →
   preço sobe; sem estoque → prateleira vazia e aviso. O preço de hoje
   aparece no HUD do mercado e num gráfico simples por período.
3. **Escassez com causa e consequência.** Quando um material zera, a obra
   que depende dele **para** (andaime parado, HUD: "obra parada — falta
   madeira"), a padaria sem farinha **não assa** (HUD: "padaria parada —
   sem farinha"), e o sistema registra o evento com causa provável
   (invariante 10 dos requisitos). A recuperação é possível: alguém vai
   buscar, planta, ou o mercado importa (caro e lento).
4. **Contas por família e por empresa.** Cada família tem renda, despesa e
   poupança visíveis no inspetor; cada empresa tem caixa, receita, despesa
   e folha. Dinheiro nunca nasce do nada (só salário pago com receita e
   impostos, quando houver governo).
5. **Relatório da economia.** HUD com: o que mais vendeu na semana, o que
   está em falta, para onde foi o dinheiro, quem está indo buscar o quê.

### Arquivos prováveis

- `shared/economy.ts` **(novo)** — materiais, origens, transporte,
  preço por oferta/demanda; `server/src/economy/market.ts` (reescrita
  parcial), `server/src/factories/factories.ts` (receitas passam a
  consumir material com origem), `shared/types.ts` (estoque por edifício,
  carga carregada), `client/src/main.ts` (HUD da economia),
  `shared/balance.ts` (invariantes de escassez).

### Testes de aceitação

- Corte o fornecimento de madeira por 10 dias (cenário de teste): obras
  param, evento com causa é registrado, HUD mostra a falta, e a cidade
  se recupera quando o lenhador volta a buscar.
- Preço do pão sobe quando a farinha falta e volta quando o estoque
  normaliza, dentro do teto de ±30%.
- 30 dias por ticks: dinheiro total da cidade não cresce sem produção
  (sem "dinheiro do nada") e nenhuma família fica com dinheiro negativo.

### Critério de "pronto"

O Isaac consegue responder, só olhando o HUD por 5 minutos: o que está
vendendo mais, o que está faltando e quem está resolvendo. **Versão: 1.1.0.**

---

## 7. Fase D — Crescimento: a cidade sai do kit

**Objetivo:** a cidade crescer por demanda, não por fila fixa. Cada
construção nova é um projeto com motivo, custo e gente.

### Escopo

1. **Demanda que vira projeto.** Sem casa para um casal novo, sem sala
   para uma turma maior, sem leito no posto: a demanda aparece no HUD
   ("3 famílias aguardando moradia") e alguém com dinheiro (família,
   empresa ou, depois, governo) encomenda a obra.
2. **Obra por etapas com material e trabalhador de verdade.** Fundação →
   paredes → telhado → acabamento. Cada etapa consome material do estoque
   e dias de pedreiro. Sem material ou sem pedreiro, a obra para no
   estágio em que está (andaime visível).
3. **Novos lotes pela grade de ruas.** A cidade cresce ocupando os lotes
   vazios reservados (§5), rua a rua. Quando um quarteirão enche, abre-se
   outro — com rua e calçada antes da primeira casa, nunca depois.
4. **Escola que cresce.** Segunda sala quando a turma lota; segundo
   professor quando há adulto com habilidade de ensino. Sem professor,
   a turma espera — e o HUD diz.
5. **Faculdade com blindagem (decisão do Isaac).** A faculdade só abre
   quando houver **um professor por matéria**. Matérias propostas (a
   confirmar): matemática, língua, ciências, história, técnica/ofício.
   Sem professor de matemática, o curso de matemática **não abre** e o
   HUD mostra "aguardando professor de matemática". Nunca se inventa
   professor.
6. **Novos serviços por demanda.** Hospital (quando o posto lota),
   prefeitura (quando a cidade passa de ~50 moradores — número a
   confirmar), templo (quando a comunidade pede e financia), delegacia e
   bombeiros (quando houver ocorrência e orçamento).
7. **Profissões com catálogo maior.** Além dos 5 níveis atuais
   (ajudante/operador/técnico/especialista/pedreiro): professor, médico,
   enfermeiro, fazendeiro, lenhador, padeiro, vendedor, cozinheiro,
   artesão, engenheiro, contador. Cada uma exige habilidade + escolaridade
   (§3.1). O `professionFor` de `shared/life.ts` é estendido, não reescrito.

### Arquivos prováveis

- `shared/housing.ts` (demanda de moradia e fila de projetos),
  `shared/layout.ts` (expansão da grade), `server/src/simulation/world.ts`
  (projetos de obra por demanda), `shared/life.ts` (catálogo de profissões
  e matérias), `server/src/agents/residents.ts` (novas rotinas:
  professor, médico, fazendeiro, lenhador), `docs/REQUISITOS.md`
  (RF-07/RF-10/RF-11 atualizados).

### Testes de aceitação

- Casal novo sem casa: demanda registrada, obra encomendada, casa entregue
  com material e pedreiro — e o casal se muda.
- Faculdade com 4 de 5 professores: 4 matérias abrem, 1 fica "aguardando
  professor" e nenhum aluno se forma nela.
- 2 anos simulados em 5 seeds: população cresce sem explodir, nenhuma
  família sem casa por mais de 90 dias sem demanda registrada.

### Critério de "pronto"

A cidade dobra de tamanho em 2 anos simulados por motivo visível, sem
nenhuma construção aparecer "do nada". **Versão: 1.2.0.**

---

## 8. Fase E — Personagens, roupas e cidade bonita

**Objetivo:** resolver a queixa visual central do Isaac: bonecos que se
atravessam, roupa atravessando o corpo, tudo feio e pouco personalizado.
Esta fase é **visual, mas com regra de construção** — não é só "deixar
bonito", é trocar o jeito de montar gente e prédio.

> Nota de ordem: as Fases A–D podem andar com um visual provisório
> (o boneco atual, com o mínimo de correção). Mas a Fase E **não pode
> ficar para o fim do projeto**: o Isaac já reprovou o visual atual, e
> cada fase nova sem ela empilha retrabalho. Recomendação: começar a
> Fase E em paralelo à Fase C, e entregá-la antes da Fase D.

### 8.1 O problema técnico de hoje (diagnóstico)

O boneco atual (`client/src/workers/createWorker.ts`) é uma **cápsula**
(tronco) + **esfera** (cabeça) + **meia-esfera achatada** (cabelo) +
**cápsulas** (braços/pernas) embutidas no tronco + **caixinha** (sapato).
Tudo se intersecta por construção: o cabelo é uma esfera maior que a
cabeça no mesmo centro; os braços nascem dentro do tronco; a roupa é só
a cor do material da cápsula. Não há camada de roupa — por isso "a roupa
atravessa o corpo": **não existe roupa, só tinta**. Qualquer variação é
só cor.

### 8.2 Novo boneco (rig articulado com roupa de verdade)

1. **Esqueleto com proporções por idade.** Criança, adolescente, adulto
   e idoso têm alturas e proporções diferentes (não só `scale.y`). Cabeça,
   tronco, braços e pernas com medidas próprias e pivôs nos ombros,
   quadris, cotovelos e joelhos.
2. **Roupa como camada, não como tinta.** Cada peça é uma malha própria,
   **ligeiramente maior que o corpo e deslocada para fora** (offset de
   1–2 cm em escala real), com costura e bainha. Camisa cobre o tronco
   sem entrar nele; calça cobre a perna sem entrar nela; sapato é um
   volume no pé, não uma caixa dentro da perna. **Regra de ouro: nenhuma
   malha de roupa intersecta malha de corpo em repouso nem no extremo
   da animação** — verificado por teste de colisão entre malhas (§8.5).
3. **Cabelo como capacete, não como esfera.** Malhas de cabelo por corte
   (curto, médio, longo, coque, careca, grisalho) que vestem o crânio por
   fora, com volume próprio. Chapéu/boné/óculos como acessórios com
   encaixe medido, não sobrepostos no mesmo centro.
4. **Kit combinatório de verdade.** Peças (cima, baixo, sapato, casaco,
   chapéu, acessório) × cores × estampas × 3 qualidades. Poucas peças bem
   feitas combinam em centenas de pessoas diferentes. Herança de traços
   dos pais com variação.
5. **Animação por idade e estado.** Andar, carregar (mais lento, braços
   à frente), trabalhar (gesto por profissão), cansado (ombros caídos),
   criança (passo curto e rápido). Sem "boneco rígido deslizando".

### 8.3 Casas, prédios e cidade com identidade

1. **Casa modular.** Paredes, telhado (3–4 tipos), varanda, porta, janelas,
   chaminé, quintal, cerca e jardim como peças combináveis por paleta.
   Duas casas do mesmo tamanho não parecem clones: varia telhado, cor,
   varanda e jardim.
2. **Prédio com cara de prédio.** Andares legíveis, sacadas, janelas acesas
   à noite por unidade, portaria, placa com nome, caixa d'água, antena.
3. **Rua com vida.** Calçada com meio-fio, faixa de pedestre, poste,
   árvore por espécie, banco, lixeira, placa com nome da rua, hidrante.
   Praça com caminhos, fonte, quadra, parquinho e gente usando.
4. **Paleta com função.** Cor identifica uso (residencial/comércio/
   serviço/indústria) sem depender só de cor para informação crítica
   (sempre há forma ou ícone junto).
5. **Dia/noite e clima de verdade.** Janela acesa, poste, sombra e chuva
   mudam a leitura sem esconder informação.

### 8.4 Performance no PC de referência (GTX 1650 / 16 GB)

- **Orçamento:** 60 fps em qualidade alta com ~200 pessoas; 30 fps
  garantidos em qualidade baixa com ~500 pessoas.
- **Como:** geometria compartilhada por peça (instancing onde der),
  LOD por zoom (perto: boneco completo; longe: silhueta + cor),
  detalhe agregado acima do nível de bairro (RF-24), sombras só em
  qualidade média/alta, vegetação por densidade (já existe em
  `viewOptions.ts`).
- **Medido, não achado:** cada fase com visual novo roda o teste de
  performance (tempo de frame médio em cena de referência) e registra
  no relatório da fase.

### 8.5 Testes de aceitação (visuais, com verificação)

- **Teste de clipping:** para cada combinação de peça de roupa × pose
  extrema (braço levantado, perna dobrada, agachado), nenhuma malha de
  roupa intersecta malha de corpo. Automatizável por amostragem de
  vértices; o restante é conferência visual por screenshot.
- **Teste de identidade:** 20 pessoas lado a lado — qualquer observador
  distingue todas sem ler o nome.
- **Teste de sobreposição em movimento:** 30 dias simulados, zero pares
  de pessoas no mesmo ponto (§5).
- **Teste de performance:** cena de referência com 200 pessoas roda
  ≥ 50 fps em qualidade alta no PC de referência (ou equivalente medido).

### Critério de "pronto"

O Isaac abre o mundo, aproxima até a rua e reconhece cada morador pelo
visual, sem nenhuma roupa atravessando corpo e sem ninguém atravessando
ninguém. **Versão: 1.3.0.**

### Arquivos prováveis

- `client/src/workers/createWorker.ts` **(reescrita)**,
  `client/src/workers/parts.ts` **(novo)** — kit de peças de corpo/roupa/
  cabelo, `client/src/city/createCity.ts` (casas/prédios/ruas modulares),
  `shared/cityDetail.ts` (detalhe determinístico por lote),
  `shared/life.ts` (`outfitForId` estendido ao kit novo),
  `client/src/city/houseKit.ts` **(novo)** — peças de casa/prédio.

---

## 9. Fase F — Blindagem, balanceamento e HUD final

**Objetivo:** deixar o projeto "bala e blindado", nas palavras do Isaac:
nada quebra em simulação longa, nada trava, tudo é explicável no HUD.

### Escopo

1. **Varredura de balanceamento do modelo final.** `shared/balance.ts`
   estendido com os invariantes novos: uma casa por família, zero
   sobreposição, material nunca negativo, escassez sempre com causa
   registrada. 2 anos em 5 seeds + 800 dias com crescimento + 30 dias
   por ticks, como na v0.62.0.
2. **Teste de estresse de performance.** 500 pessoas, cidade com 3
   quarteirões, medição de frame e de tick do servidor.
3. **HUD final.** Painel da economia (§6.5), painel de demandas (§7.1),
   inspetor de pessoa (casa, trabalho, habilidades, dinheiro, motivo da
   decisão atual), inspetor de prédio (estoque, funcionários, estado),
   linha do tempo de eventos, busca e filtros. Camadas de mapa (uso do
   solo, transporte, obras, alertas, preço da terra) já existem e ganham
   as novas camadas (escassez, demanda de moradia).
4. **História da cidade.** Eventos com data: primeira casa, primeira
   turma formada, primeira escassez, primeiro professor de cada matéria,
   marcos de população.
5. **Documentação final.** `docs/REQUISITOS.md` e `docs/BACKLOG.md`
   fechados no modelo final; `docs/RELATORIO-NOTURNO.md` encerrado e
   substituído por `docs/RELATORIO-MODELO-FINAL.md` com o histórico das
   fases 1.0.0–1.4.0.

### Critério de "pronto"

2 anos em 5 seeds sem violar nenhum invariante, performance dentro do
orçamento (§8.4), e o Isaac consegue explicar a cidade inteira só pelo
HUD. **Versão: 1.4.0.**

---

## 10. Ordem das fases e versões

| Fase | Entrega | Versão |
|---|---|---|
| A | Fundação técnica (escala única, grade de ruas, kit no gerador, save v1) | 0.66.0 |
| B | Ruas, calçadas, circulação a pé sem sobreposição, entrar/sair | **1.0.0** |
| C | Economia visível (materiais, transporte a pé, preço por oferta/demanda, escassez) | 1.1.0 |
| D | Crescimento por demanda (obra, escola maior, faculdade blindada, novos serviços) | 1.2.0 |
| E | Personagens, roupas e cidade bonita (em paralelo à C, entregue antes da D) | 1.3.0 |
| F | Blindagem, balanceamento e HUD final | 1.4.0 |

Cada fase segue o rito já usado no projeto: implementa → `typecheck` →
`npm test` → `build` → servidor real com `GET /api/world` → documenta →
commit com SemVer → push com aprovação do Isaac.

---

## 11. Pontos que ainda precisam da decisão do Isaac

**Nada desta seção pode ser assumido como decidido.** Cada item trava a
fase indicada até ele responder.

1. **Número exato do kit inicial (§3.1).** A proposta é 20 pessoas / 7
   famílias. Ele sugeriu "~20 pessoas" com 3 na usina, 2 na padaria,
   1 professor e 2 crianças. **Trava a Fase A.** Pergunta: mantém 20 ou
   ajusta (ex.: 24 com mais 2 crianças e 2 idosos)?
2. **Composição das famílias.** Quantos casais com filhos, quantos
   solteiros, há idoso? **Trava a Fase A.**
3. **Tamanho do mapa inicial.** Proposta: núcleo de ~400 × 300 m.
   **Trava a Fase A.** Maior (600 × 400 m) dá mais respiro, mas espalha
   a cidade; menor (300 × 200 m) aperta as ruas.
4. **Escala única 1u = 1 m (§2.4).** Proposta técnica, não estética.
   **Trava a Fase A.** Se ele preferir outra escala, a Fase A muda.
5. **Recomeço em 1.0.0 e save v1 sem migrar saves antigos (§2.5).**
   Ele já disse que o mundo atual pode ser descartado, mas o **arquivamento
   do `data/world.json` antigo** (manter cópia de segurança) precisa de
   confirmação. **Trava a Fase A.**
6. **Matérias da faculdade (§7.5).** Proposta: matemática, língua,
   ciências, história, técnica/ofício. **Trava a Fase D.** A lista final
   define quantos professores a cidade precisa formar.
7. **Limiar de prefeitura (~50 moradores, §7.6).** **Trava a Fase D.**
8. **Ordem da Fase E.** Recomendação: em paralelo à Fase C. Se ele
   preferir visual só depois da economia pronta, a ordem muda.
   **Trava o início da Fase C.**

---

## 12. Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| Escopo crescer no meio (ex.: "já que estamos aqui, bota carro") | Atraso e modelo final que nunca fecha | Lista de "fica para depois" (§13) é regra: item fora dela só entra com decisão do Isaac e fase própria |
| Colisão pessoa–pessoa travar o tick com muita gente | Simulação lenta | Separação só entre vizinhos próximos (grade espacial), não todos contra todos; orçamento de performance por fase |
| Rebuild do boneco demorar mais que o previsto | Visual continua feio por várias fases | Fase E em paralelo à C; boneco provisório corrigido no mínimo (afastar cabelo da cabeça, braços fora do tronco) |
| Economia com preço dinâmico gerar inflação/deflação | Cidade quebra sem motivo visível | Teto de ±30% no preço, invariantes de balanceamento em todo teste, varredura longa antes de cada release |
| Descartar o mundo atual e perder um sistema bom sem perceber | Regressão (ex.: reputação, reforma) | Tabela de reaproveitamento (§2.3) é checklist: cada sistema tem destino escrito antes de apagar |
| Isaac testar no meio e reprovar de novo | Retrabalho | Cada fase termina com **conferência visual dele** antes da próxima começar; nada de 6 fases sem mostrar |

---

## 13. Fica explicitamente para depois (não entra no modelo final 1.0.0–1.4.0)

- **Carros, ônibus e trânsito.** Só pedestre até a 1.4.0. Quando entrar,
  será fase própria, com vias, pontos, lotação e congestionamento.
- **Relevo, rio, lago e segunda ilha.** Terreno plano por enquanto.
  O terreno procedural atual (`shared/terrain.ts`) fica guardado para a
  fase de relevo.
- **Segunda cidade e comércio entre cidades.** Volta quando a cidade
  principal estiver madura (pós-1.4.0), com o `shared/secondCity.ts`
  atual como base.
- **Ponte, aeroporto, porto grande.** Idem.
- **Governo com eleição, impostos e políticas.** Prefeitura como prédio
  e serviço básico pode entrar na Fase D; eleição e política ficam para
  depois da 1.4.0.
- **Religião organizada (templo, rituais).** Templo por demanda da
  comunidade fica para depois da 1.4.0.
- **Loja de móveis como negócio, costureiro e coleções de moda.** A
  oficina do kit cobre móveis e ferramentas; moda como sistema fica para
  depois.
- **Emergências com polícia/bombeiros/SAMU.** Posto de saúde cobre o
  básico; emergências com viatura ficam para depois.
- **Multiplayer/online.** O mundo é local, servidor no PC do Isaac.

---

## 14. Resumo do plano (para aprovação)

1. **Descarta** o mundo atual (só teste) e **recomeça do zero** num único
   modelo final, versão 1.0.0, save v1.
2. **Fase A (0.66.0):** escala única em metros, grade de ruas, novo
   gerador com o kit inicial.
3. **Fase B (1.0.0):** ruas e calçadas de verdade, gente andando sem se
   atravessar, entrando e saindo dos lugares.
4. **Fase C (1.1.0):** economia visível — materiais com origem, transporte
   a pé, preço que muda, escassez com causa.
5. **Fase D (1.2.0):** crescimento por demanda — obra, escola maior,
   faculdade só com professor por matéria, novos serviços.
6. **Fase E (1.3.0):** boneco novo com roupa de verdade, casas e cidade
   com identidade — em paralelo à C.
7. **Fase F (1.4.0):** blindagem, balanceamento e HUD final.

**Próximo passo:** o Isaac responde os 8 pontos do §11 (ao menos os 5
que travam a Fase A) e a implementação começa pela Fase A.
