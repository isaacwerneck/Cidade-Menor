# Relatório noturno — Cidade Menor

Registro da evolução contínua autorizada pelo Isaac em 2026-12-11 (00:34–08:00, America/Sao_Paulo),
somente no repositório `isaacwerneck/Cidade-Menor`. Uma entrada por fatia testada e commitada.

## v0.5.0 — Fase 1 (fundação): calendário, idade, saúde e aposentadoria

O que entrou:

- **Calendário completo** (`shared/calendar.ts`): ano de 365 dias dividido em 12 meses
  (31/28/31/30/31/30/31/31/30/31/30/31), sem anos bissextos. O contador absoluto `day`
  continua sendo a fonte da verdade; `year`/`month` são derivados dele. Estações do
  hemisfério sul: verão dez–fev, outono mar–mai, inverno jun–ago, primavera set–nov.
  Eventos de linha do tempo anunciam virada de mês/estação e de ano.
- **Vida das pessoas** (`shared/life.ts` + campos em `Resident`): `birthDay`, `ageYears`,
  `health` (0–100) e `lifespanYears` (expectativa determinística por pessoa, 68–92 anos).
  Estágios: bebê, criança, adolescente, jovem adulto, adulto, idoso. População inicial
  agora tem idades variadas (19–45 anos), não todos com a mesma idade.
- **Aniversários**: na virada do dia, quem faz aniversário envelhece 1 ano e o evento é
  registrado; aos 65 anos a pessoa se aposenta (evento registrado).
- **Trabalho por idade**: só trabalha quem tem 16–64 anos. Aposentado não recebe mais
  escala de trabalho e sai do posto se estiver trabalhando ao completar 65.
- **Saúde**: segue a média das necessidades (energia/fome/diversão/social), com recuperação
  e desgaste limitados por tick, e declínio lento após os 60 anos. Sempre limitada a 0–100.
- **Save v4 com migração** (`migrateWorld` em `server/src/simulation/world.ts`): saves v3 são
  migrados sem apagar a cidade — seed, pessoas, fábricas, dinheiro e relógio preservados;
  campos novos são preenchidos de forma coerente (idade 25 padrão quando ausente, nascimento
  recuado por índice, saúde pela idade, expectativa pelo id). Formato inválido retorna null
  em vez de fingir sucesso.
- **Save atômico**: grava em `world.json.tmp` e renomeia; uma queda no meio não trunca o
  save anterior. Save ilegível é copiado para `world.json.corrupt-<data>.bak` antes de um
  mundo novo ser criado (a cópia fica no PC do Isaac, não vai para o Git).
- **HUD**: topo mostra ano, mês, estação e hora; a lista de pessoas mostra idade, estágio
  de vida e saúde.

Arquivos: `shared/calendar.ts` (novo), `shared/life.ts` (novo), `shared/types.ts`,
`server/src/simulation/world.ts`, `server/src/agents/residents.ts`,
`server/src/simulation/world.test.ts`, `client/src/main.ts`, `package.json` (0.5.0),
`README.md`, `docs/BACKLOG.md`, este relatório.

Testes: `npm run typecheck`, `npm test` (inclui calendário puro, estágios, migração v3→v4
com fixture, aniversário na virada do dia e invariantes de saúde/idade na simulação de
5 dias), `npm run build` e checagem real de `GET /api/world` (HTTP 200, `version: 4`,
ano/mês e idades/saúde presentes). Conferência visual em navegador: não feita nesta
execução (sem meio local confiável); o HUD foi conferido por leitura de código e build.

Limitações desta fatia (próximas fatias): ainda não há nascimento, morte, família nem
escola — a expectativa de vida existe como dado, mas ninguém morre ainda; crianças
também não existem na população inicial. Saúde ainda não afeta decisões (só é exibida
e limitada). Pathfinding continua o de ruas ortogonais da Fase 0.

Próxima fatia sugerida: ciclo de vida completo — nascimentos a partir de casais/moradia,
morte ao fim da expectativa de vida com evento, e criança/adolescente fora do trabalho
com rotina própria (preparando a Fase 2, escola).

## v0.6.0 — Fase 1/2: ciclo de vida completo (nascimento, família e morte)

O que entrou:

- **Família e sexo** (`shared/life.ts`, `shared/types.ts`): cada pessoa tem `sex` (F/M,
  determinístico pelo id), `alive`, `partnerId`, `parentIds`, `deathDay`,
  `causeOfDeath` e `lastBirthDay`. A população inicial já alterna F/M por casa, então
  cada casa começa com um casal.
- **Formação de casais** (`advanceLife` em `server/src/simulation/world.ts`, na virada
  do dia): adultos vivos sem parceiro que moram na mesma casa formam um casal F+M,
  com evento registrado. Parceiro de quem morre fica livre para formar outro casal.
- **Nascimentos**: casal na mesma casa, progenitor de 20–40 anos, parceiro até 45,
  no máximo 5 moradores vivos por casa, no máximo 4 filhos por progenitor e intervalo
  mínimo de 730 dias (2 anos) entre nascimentos. A rolagem diária é determinística
  (`birthDueToday`: ~1 chance a cada 730 dias por casal elegível) — mesma mãe e mesmo
  dia dão sempre o mesmo resultado, sem aleatoriedade de servidor. O bebê nasce com
  nome, cor, personalidade e expectativa derivados do id, registrado na linha do tempo.
- **Morte**: ao completar a expectativa de vida (68–92 anos) ou com a saúde em 0, a
  pessoa morre, sai do trabalho e da simulação, o parceiro fica viúvo e o evento é
  registrado com idade e causa. Os mortos continuam no save como história da cidade
  (não somem da lista), mas não aparecem no mapa nem nas listas do HUD.
- **Rotina de menores**: bebês (<3 anos) ficam em casa dormindo/comendo; crianças e
  adolescentes (3–15) têm lazer/social reforçados e nunca trabalham. Saúde continua
  sem influenciar decisões nesta fatia (só a morte por saúde 0).
- **Save v5 com migração** (`migrateWorld`): saves v4 (e v3, via cadeia) ganham os
  campos novos sem apagar ninguém — sexo pelo id, vivos por padrão, pais vazios e
  casais formados entre adultos da mesma casa. Parceiro inválido é limpo.
- **HUD**: resumo mostra população viva, menores de 16 e mortes registradas; a lista
  mostra parceiro e pais quando existem; mortos somem do mapa.

Arquivos: `shared/life.ts`, `shared/types.ts`, `server/src/simulation/world.ts`,
`server/src/agents/residents.ts`, `server/src/factories/factories.ts`,
`server/src/simulation/world.test.ts`, `client/src/main.ts`, `package.json` (0.6.0),
`README.md`, `docs/BACKLOG.md`, este relatório.

Testes: `npm run typecheck`, `npm test` (migração v4→v5, sexo determinístico, rolagem
de nascimento, morte natural e por saúde com viuvez, nascimento com cooldown e
capacidade da casa, bebê que nunca trabalha em 3000 ticks, invariantes da simulação
de 5 dias), `npm run build` e checagem de `GET /api/world` (version 5). Conferência
visual em navegador: não feita nesta execução (sem meio local confiável).

Limitações desta fatia: ainda não há escola/faculdade (crianças não estudam ainda),
nem saída da casa dos pais, aluguel ou compra de casa; o progenitor que dá à luz é
sempre o parceiro F do casal (simplificação); saúde só mata ao zerar, sem adoecer
visivelmente antes. Próxima fatia sugerida: Fase 2 — escola para crianças/adolescentes
(preparando profissões), ou sair de casa/mercado de moradia para casais novos.
