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
