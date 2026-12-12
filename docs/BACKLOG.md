# Backlog

## Modelo final (a partir da v0.66.0 — docs/PLANO-FINAL.md)

O mundo v0.x era protótipo de teste; o modelo final recomeça do zero (save v1,
escala única 1u = 1 m, kit inicial de 20 pessoas). O quadro antigo (Fases 0–7,
v0.x) continua abaixo como histórico — não é mais o plano de trabalho.

- [x] **Fase A — Fundação técnica do modelo final (v0.66.0):** escala única
  1u = 1 m (`METERS_PER_UNIT = 1`, camada macro de 100 m só para o mapa-múndi);
  layout em grade de ruas reescrito (12 ruas nomeadas, 7 casas, 10 edifícios do
  kit, 6 lotes vazios, praça central, 3 sítios de recurso); `createWorld`
  reescrito gerando só o kit (20 pessoas, 7 famílias, 17 trabalhadores,
  ≤3 habilidades por pessoa); save v1 sem migração de saves antigos
  (v3–v44 rejeitados); docs (RF-01/RF-23/RF-25, este quadro,
  MUNDO-E-ESCALA.md e RELATORIO-MODELO-FINAL.md). Testes de aceitação em
  `server/src/simulation/world.test.ts` (seção de aceitação da Fase A) +
  suíte completa de 10 arquivos passando. Detalhe e limitações em
  `docs/RELATORIO-MODELO-FINAL.md`. Pendente de confirmação do Isaac: a
  composição exata das 7 famílias (§11.2 do plano) — definida nesta fase
  como proposta e registrada no relatório.
- [x] **Fase B — Ruas, calçadas e circulação a pé (v1.0.0):** ruas/calçadas como dados
  (A* em grade de 0,5 m, custo menor na calçada/rua, miolo de lote proibido);
  colisão pessoa–pessoa (raio 0,35–0,45 m, separação suave até 0,8 m, fila de
  verdade por vaga); entrar/sair de verdade pela porta (`location` dentro/fora
  + `insideId`, fade de ~400 ms no cliente); pontos de espera e encontro
  (praça com caminhos internos em cruz, fila do mercado/padaria/escola com
  vagas marcadas no chão); núcleo de ~400 × 300 m com lotes vazios visíveis
  como terreno baldio. Testes de aceitação em
  `server/src/simulation/phaseB.test.ts` (30 dias: menor distância 0,779 m,
  0 dentro de footprint, tick mais lento 50 ms) + suíte completa de 11 arquivos
  passando. Detalhe e limitações em `docs/RELATORIO-MODELO-FINAL.md`. Preço da
  loja é R$ 5 fixos (dinâmico é Fase C).
- [x] **Fase C — Economia visível e viva (v1.1.0):** mercado com preço
  dinâmico por oferta/demanda (teto de ±30%, preço de hoje no HUD + gráfico
  de 30 dias), transporte a pé de material (lenhador leva 5 madeira à
  oficina a 60% da velocidade, "voltando com 5 madeira"), escassez com
  causa e recuperação (obra parada, padaria sem farinha, importação cara e
  lenta), contas por família (renda/despesa da semana) e por empresa
  (caixa, receita, despesa, folha) com dinheiro que nunca nasce do nada
  (livro-caixa externo + invariante de conservação), calibragem do comércio
  entre cidades (keep 8 > reserva 6 — o barco parte na viagem semanal) e
  reserva da próxima obra do povoado antes dos serviços (poço começa com
  R$ 180). Testes de aceitação em `server/src/simulation/phaseC.test.ts`
  (corte de madeira 10 dias com recuperação, pão R$ 9 → R$ 12 → R$ 9, 30
  dias sem violar invariante) + suíte completa de 13 arquivos passando.
  Detalhe e limitações em `docs/RELATORIO-MODELO-FINAL.md`. Achado: a
  oficina acumula R$ 100 mil+ em 30 dias com a demanda externa de gadgets —
  calibragem para a Fase F.
- [x] **Fase D — Crescimento: a cidade sai do kit (versão mantida 1.3.0):**
  demanda que vira projeto (moradia, sala de escola, hospital, prefeitura,
  faculdade, templo, delegacia, bombeiros); obra por etapas Fundação →
  paredes → telhado → acabamento com material do estoque e dias de
  pedreiro (casa 12 madeira/8 pedra, 9 dias, R$ 401; faculdade 20/20,
  15 dias, R$ 735), obra parada com motivo e andaime visível; lotes
  vazios ocupados na ordem e quarteirão novo de frente para rua existente
  (grade A* recalculada); escola que cresce (12 alunos/sala, 2ª sala por
  obra); faculdade blindada — 5 matérias, um professor por matéria, sem
  professor não abre ("aguardando professor de X"); catálogo maior de
  profissões como camada aditiva (`namedProfessionFor`, 11 ofícios);
  cliente com `applyGrowthBuildings` e seção "Crescimento" no HUD.
  Testes de aceitação em `server/src/simulation/phaseD.test.ts` (casal
  novo → demanda → obra → entrega → mudança; faculdade 4/5; varredura
  2 anos × 5 seeds: 25 vivos, 7 casas, 0 violações, 0 sem casa +90d sem
  demanda) + suíte completa de 14 arquivos passando. Detalhe e
  limitações em `docs/RELATORIO-MODELO-FINAL.md`. Matérias e limiar de
  prefeitura pendentes de decisão do Isaac (§11.6–11.7); versão NÃO
  baixada para 1.2.0 — a coordenadora resolve a numeração no push único.
- [x] **Fase E — Personagens, roupas e cidade bonita (v1.3.0):** novo boneco
  articulado com roupa de verdade (pivôs, proporções por idade, roupa como
  camada com folga de 1,5 cm, cabelo-capacete, kit combinatório com herança
  de traços, animação por idade/estado), casas modulares (4 telhados,
  varanda, cerca, quintal), prédio com identidade (andares, sacadas,
  janelas por unidade, placa, caixa d'água, antena), rua com vida
  (hidrantes, faixas, árvores por espécie) e performance com geometria
  compartilhada e LOD. Testes de aceitação em
  `server/src/simulation/phaseE.test.ts` (clipping 0 violações, 20/20
  assinaturas distintas, 30 dias com menor distância 0,785 m) + build e
  typecheck passando; suíte completa com 3 falhas da Fase C em andamento
  (ver relatório). Entregue antes da Fase D, como prevê o plano §10.
  Detalhe e limitações em `docs/RELATORIO-MODELO-FINAL.md`. Frame real no
  PC de referência (≥ 50 fps, 200 pessoas) e conferência visual do Isaac
  seguem pendentes.
- [x] **Fase F — Blindagem, balanceamento e HUD final (v1.4.0):** invariantes
  novos em `shared/balance.ts` (uma casa por família, necessidade +90d sem
  demanda, zero sobreposição, ninguém dentro de footprint, fundo nunca
  negativo); varredura com crescimento (variante D: 730 dias × 5 seeds, 39
  vivos, 21/23/16/19/19 casas, 16/17/11/15/14 demandas, 0 violações —
  estendida de 2 para 5 seeds na correção pós-revisão, com `resetLots` em
  `shared/layout.ts` desfazendo o vazamento da grade global entre mundos);
  teto semanal de 12 gadgets (oficina R$ 109.620 → R$ 635 em 30 dias) e de
  100 energia (usina solvente; excedente acumula no estoque —
  superprodução estrutural ~45/dia vs ~25/dia de demanda, ver relatório);
  segunda cidade e comércio desligados de verdade no modelo final
  (`SECOND_CITY_ENABLED = false`, PLANO-FINAL §2.2/§13); fundo municipal com
  repasse mensal (folha × 220 h × 1,1 — professor/médico pagos o mês
  inteiro); loop de sono/vigília corrigido; história da cidade
  (`world.milestones` — fundação, primeira casa, primeira turma, primeira
  escassez, primeiro professor por matéria, marcos de população); HUD final
  (painel de demandas, economia com fundo, inspetor de pessoa, eventos 12,
  busca/filtros, seção de história) e camadas de escassez e demanda de
  moradia; estresse de 500 pessoas (tick médio 62,5 ms, máx 154,2 ms em 1×;
  montar 500 bonecos ~190 ms; triângulos 487.400 em baixa). Testes de
  aceitação em `server/src/simulation/phaseF.test.ts` (15º arquivo do
  `npm test`) + suíte completa de 15 arquivos passando. Detalhe e
  limitações em `docs/RELATORIO-MODELO-FINAL.md`. Frame real no PC de
  referência e conferência visual do Isaac seguem pendentes; 6× com 500
  pessoas está acima do orçamento de tick (média 62,5 ms contra ~41,7 ms).
  **O que o §9 verifica de fato:** as variantes A/D usam o driver diário
  (`advanceDay`, sem ticks) — moradores sem salário, sem andar, aluguéis
  com ~R$ 41–75 mil de atraso; o invariante cobrado é "nunca negativar",
  não "ninguém deve nada". A variante D cobre crescimento com capital
  semeado (R$ 600/adulto + 200 madeira/150 pedra) e 30 dias por ticks em
  1 seed. Isso NÃO prova salários em dia em 2 anos, aluguéis sem atraso
  em 2 anos, nem crescimento por demanda sem capital semeado.
- [x] **Redesign do HUD — Fases G–L (v1.5.0–v2.0.0, docs/PLANO-HUD.md):**
  G medição/fundação da interface; H dashboard em tela específica e
  controladores; I câmera de mapa completa (arrastar/scroll contínuo/
  girar/seguir/minimapa); J inspetores completos com clique no mundo;
  K gráficos novos (identidade de prédios, silhueta, carga visível,
  rótulos com orçamento); L otimização profunda e blindagem — grade
  espacial na separação (tick 500 pessoas 50,4 → 3,3 ms de média),
  cidade estática fundida + instanciamento + cache de materiais, corpo
  em 1 malha, LOD/orçamentos consolidados (draw calls da cidade
  inicial em alta 934–1.186 → 136–146, meta < ~150), sincronização com
  cache de payload + ETag/304 (delta/WebSocket descartados com
  medição), varredura 2 anos × 5 seeds e suíte inteira verdes. Detalhe
  e números em `docs/RELATORIO-HUD.md`. Pendente: frame real na
  GTX 1650 (60 fps alta/200, 30 fps baixa/500) e conferência visual do
  Isaac; delta de sincronização só se a cidade real de 500 pesar no
  parse (split rápido/devagar já medido, cortaria ~30% do JSON).

## Funcionando
- [x] Cidade 3D gerada por código
- [x] Seis fábricas interdependentes
- [x] Interior separado por fábrica
- [x] Moradores com personalidade, necessidades e felicidade
- [x] Casas, sono, praça e matar trabalho
- [x] Compra, venda, estoque, receitas e máquinas
- [x] Modo observador sem gamificação
- [x] Mundo procedural com seed e recursos
- [x] Tempo definido: 1× = 1 min simulado/s real; 1×/2×/4×/6×
- [x] Save persistente no servidor
- [x] Pausa, velocidade e reset

## Simulador de cidade completo
- [x] Desenho inicial em `docs/SIMULADOR-CIDADE.md`
- [x] Requisitos funcionais/não funcionais em `docs/REQUISITOS.md`
- [x] Fase 0 inicial — observador, seed, recursos, lotes e save v3
- [x] Fase 0 restante — pathfinding em grade A* (shared/navigation.ts) contornando os prédios, preferindo as ruas, com smoothing analítico; substitui o caminho em L das ruas ortogonais (v0.13.0; sem mudança de save — caminho é transitório)
- [ ] Fase 1 — vida, escola, faculdade e mercado de trabalho
  - [x] Calendário ano/mês/estação e aniversários (v0.5.0)
  - [x] Idade, estágio de vida, saúde e aposentadoria aos 65 (v0.5.0)
  - [x] Nascimento, família (casais) e morte — save v5, migração v4→v5 (v0.6.0)
  - [x] Rotina de bebê/criança/adolescente fora do trabalho (v0.6.0)
  - [x] Escola 8h–12h para 6–17 anos, presença diária e níveis fundamental/médio/concluído — save v6 (v0.7.0)
  - [x] Faculdade/curso técnico (18–24 anos com médio concluído, aula 13h–17h, conclusão por dias frequentados) e profissões por escolaridade (ajudante/operador/técnico/especialista) — save v8 (v0.9.0)
  - [x] Vagas por profissão mínima, contratação de desempregado qualificado, desalojamento de desqualificado e mudança de carreira para fábrica mais exigente — save v9 (v0.10.0)
  - [x] Desempenho, promoção, negociação salarial e demissão por desempenho — revisão a cada 90 dias (nota por diligência/saúde/presença), promoção +10%, aumento negociado +5% para ambiciosos com nota 65+, advertências abaixo de 45 (2ª rebaixa salário, 3ª demite) — save v13 (v0.19.0)
  - [x] Candidatura espontânea/prova e turno — desempregado se candidata no seu dia determinístico (~1 a cada 3 dias), prova com nota por diligência/profissão×exigência/rolagem do dia e limiar 35/50/60/70, cooldown de 30 dias após reprovação, turno manhã/tarde/noite determinístico por pessoa+fábrica com prêmio salarial (1,0/1,1/1,25) e janela de trabalho própria (noite dorme de dia) — save v14 (v0.20.0)
- [ ] Fase 0.5 — mundo e escala (de docs/MUNDO-E-ESCALA.md, incorporado ao REQUISITOS como RF-23–RF-27)
  - [x] Ilha procedural por seed (36×26 km) com relevo mar/praia/planície/vale/colina/montanha, solo, vegetação, inundação e custo de obra por terreno; núcleo atual como planície — save v12 (v0.15.0)
  - [x] Rio, lago/foz e segunda ilha (arquipélago) — rio por Dijkstra de menor subida da nascente à foz, lago úmido fora do núcleo (pesca, não construível, alaga) e Ilha da Gaivota (12×9 km, 6 km de mar, travessia de barco) com grade própria; cliente desenha rio/lago/segunda ilha e HUD mostra rio, lago e travessia — save v23 (v0.31.0). Pendente: ponte/barco/aeroporto e segunda cidade (RF-26/RF-27)
  - [x] Conversão unidade→metro (1u = 100 m), distância em km no HUD e velocidade por meio de transporte; deslocamento casa→trabalho pesa na decisão de trabalhar (v0.15.0)
  - [x] Câmera com scroll/zoom por níveis tipo mapa e detalhe agregado longe — roda/botões/arrastar, níveis arquipélago→prédio, pessoas em pontos de cidade para cima, HUD com nível e largura em km (v0.16.0; sem mudança de save)
  - [x] Migração do save atual sem apagar a cidade (mundo antigo vira núcleo da ilha) — migração v11→v12 só preenche o resumo do terreno (v0.15.0)
- [ ] Fase 2 — casa, família e população
  - [x] Casais por moradia, nascimentos com capacidade/cooldown e morte registrada (v0.6.0)
  - [x] Sair da casa dos pais para casa existente com vaga (casal sai junto; solteiro 22+ com emprego) — save v7 (v0.8.0)
  - [ ] Superlotação completa e fila de moradia (construção de casas novas na v0.24.0; aluguel na v0.22.0; compra na v0.23.0)
- [ ] Fase 3 — construção e expansão
  - [x] Registro de moradias no save com conservação e reforma paga pelo morador (condição por casa que decai diariamente; a ≤35 o adulto morador mais rico paga por ponto faltante) — save v15 (v0.21.0)
  - [x] Aluguel mensal das moradias: cobrança no dia 1º por casa ocupada (base R$ 300 × fator da condição), divisão entre adultos do próprio dinheiro, atraso acumulado quitado quando houver saldo — save v16 (v0.22.0)
  - [x] Compra de moradia: adulto morador mais rico compra a própria casa (base R$ 9.000 × fator da condição, sem atraso), casa própria isenta de aluguel, posse transferida na morte/saída do dono — save v17 (v0.23.0)
  - [x] Casas novas por construção: 4 lotes futuros na fileira sul; todas as casas cheias (5) disparam a construção do próximo lote (cooldown 60 dias, custo base R$ 6.000 × multiplicador de terreno do lote, condição 100, evento), lote vazio visível no cliente até a obra entrar no save — save v18 (v0.24.0)
  - [x] Obra por etapas: casa nova leva 10 dias da fundação à entrega (progresso derivado dos dias, canteiro em 3 estágios no cliente); durante a obra ninguém mora, não há aluguel/compra nem decadência; entregue vira casa pronta no dia — save v19 (v0.27.0)
  - [x] Prédio com andares: fila de construção continua após os lotes de casas — prédio residencial de 4 andares (capacidade 5 por andar), custo por andar × fator de altura × terreno, obra de 10 + 5 dias por andar extra, aluguel/compra somando os andares, bloco alto com janelas/sacadas/caixa d'água no cliente — save v20 (v0.28.0)
  - [x] Conjunto residencial/vila: Vila das Acácias com 3 casinhas ao redor de pátio comum com portão — projeto único construído depois do prédio, casinha com capacidade 3, custo 60% da base e obra de 8 dias, pátio/portão só com as 3 prontas, HUD com casinhas prontas — save v21 (v0.29.0)
  - [x] Condomínio com portaria e taxa: Condomínio dos Ipês com 4 unidades ao redor de pátio comum com muro e portaria — projeto único construído depois da vila, unidade com capacidade 4, custo 80% da base e obra de 9 dias, pátio/muro/portaria só com as 4 prontas, taxa mensal R$ 80/unidade ocupada no dia 1º (dono também paga, atraso próprio) — save v22 (v0.30.0)
  - [x] Segunda vila e segundo condomínio: Vila dos Girassóis (nordeste, 3 casinhas, obra de 8 dias) e Condomínio das Palmeiras (oeste, 4 unidades, obra de 9 dias, taxa R$ 80/mês) — fila de construção genérica sobre o layout (vila-2 depois da vila-1, cond-2 depois do cond-1, com cooldown de 60 dias entre obras), cliente e HUD genéricos já cobrem os novos conjuntos — save v24 (v0.33.0)
  - [x] Reforma com material e mão de obra: reforma virou obra por etapas — material do estoque real das fábricas (metal da Fundição R$ 30/u, componentes R$ 45/u, por pontos faltantes) pago no início pelo adulto morador mais rico, mão de obra R$ 25/dia paga dia a dia, condição sobe gradualmente até 100 em 2–10 dias; sem material/dinheiro não começa, sem saldo no meio pausa sem decair; andaime laranja no cliente e HUD com reformas em andamento — save v25 (v0.34.0)
  - [x] Pedreiro na reforma: mão de obra com rosto — adulto da casa (desempregado primeiro, senão menor salário) trabalha no canteiro 8h–17h em vez da fábrica, recebe R$ 25/dia e soma 1 reforma na ficha ao terminar; sem adulto na casa a mão de obra segue abstrata; pedreiro morto/mudado é reescolhido no dia seguinte; dia de obra não conta falta nem presença na revisão; HUD mostra o pedreiro na reforma e na ficha — save v26 (v0.35.0)
  - [x] Terceira vila e terceiro condomínio: Vila das Hortênsias (sudeste, 3 casinhas, obra de 8 dias) e Condomínio dos Jacarandás (norte, 4 unidades, obra de 9 dias, taxa R$ 80/mês) — fila de construção genérica sobre o layout (ordem vila-1 → vila-2 → vila-3 → cond-1 → cond-2 → cond-3, com cooldown de 60 dias entre obras), cliente e HUD genéricos já cobrem os novos conjuntos — save v27 (v0.36.0)
  - [x] Financiamento e valorização: preço de compra vira valor de mercado (tabela pela condição/andares × fator de localização do lote, 0,85–1,15); sem o valor à vista mas com a entrada (20%), o adulto morador mais rico financia em 24 parcelas mensais com 10% de juros sobre o financiado, cobrado no dia 1º — com 3 parcelas em atraso o financiamento é cancelado e a casa volta a ser alugada; na última parcela é quitado; herdeiro assume o financiamento — save v28 (v0.37.0)
  - [x] Venda de casa própria: rolagem determinística 1 dia/~3 anos por par dono-casa, posse mínima de 1 ano, líquido = valor de mercado − 5% de taxa − dívida restante do financiamento (quitada na venda); casa em reforma não se vende e sem líquido positivo não há venda; dono recebe o líquido, casa volta a alugada e ele segue morando de aluguel, com carência de 1 ano para comprar outra casa — save v29 (v0.38.0)
  - [x] Pedreiro como profissão formal: 3 reformas concluídas sem diploma de técnico/faculdade formalizam o ofício — profissão "pedreiro" (nível de operador, multiplicador de salário 1,2×), salário ajustado na hora com evento; diploma mantém precedência; pedreiro formal tem prioridade na escolha da obra e atende aos postos de operador; HUD com "pedreiro(a) formal" na ficha e contagem no mercado de trabalho — save v30 (v0.39.0)
  - [x] Financiamento de segunda moradia: dono de 1 casa pode comprar outra como investimento (à vista ou financiada nas mesmas condições — entrada 20%, 24 parcelas, 10% de juros), máx. 2 casas e 2 financiamentos por morador, rolagem 1 dia/~2 anos por par dono-casa, sem atraso de financiamento para financiar outra; aluguel da segunda casa repassado ao dono no dia 1º (rentalIncomeTotal na ficha), parcela cobrada onde o dono mora, venda da segunda casa com líquido, posse de investimento mantida na mudança e transferida só com a morte — save v31 (v0.40.0)
  - [ ] Ampliação mundo/escala: lote com declividade/solo/inundação/valor da terra, conjuntos residenciais/vilas/condomínios; aluguel/compra e casas novas
- [ ] Fase 4 — economia completa, governo e eleições
  - [x] Reputação da fábrica (RF-33) — 1ª entrega (v0.63.0): reputação 0–100 por fábrica (padrão 50), variação mensal no dia 1º pelo desempenho médio da equipe (80+ +3, 70+ +1, 55+ 0, 45+ −1, abaixo de 45 −3; sem equipe não muda), evento só na mudança de faixa (ruim/regular/boa/excelente); prova com limiar −5 (reputação ≥70) / +5 (<30) e mobilidade preferindo a maior reputação no mesmo nível de exigência; HUD com reputação na ficha da fábrica — save v43 (v0.63.0)
- [ ] Fase 5 — trânsito, clima e emergências
  - [ ] Ampliação mundo/escala: estrada por relevo, ponte, porto/balsa/barco, aeroporto e migração entre ilhas
- [ ] Fase 6 — HUD, relatórios e história da cidade
- [ ] Fase 7 — conteúdo e balanceamento
  - [x] Ampliação mundo/escala: segunda cidade — 1ª entrega (v0.43.0): fundação por demanda na Ilha da Gaivota (1 ano + 18 vivos + sem vaga; desde a v0.65.0: 85% das vagas ocupadas por 30 dias seguidos), nome/especialização determinísticos, 2–4 fundadores, povoado visível e migração de barco nos dois sentidos — save v32
  - [x] Ampliação mundo/escala: comércio entre cidades — 2ª entrega (v0.44.0): barco semanal de 24 unidades com preço por especialização, tarifa de 10%, prazo de 1 dia (+1 com chuva) e perda de 10% da carga em tempestade; receita creditada na chegada, importação paga na partida — save v33
  - [x] Ampliação mundo/escala: crescimento do povoado da segunda cidade — 3ª entrega (v0.45.0): nascimento natural ~2%/ano, 1 casa por dia até abrigar a população (4/casa, teto de 12), mercado com 3 casas e escolinha com 6; cliente com até 12 casinhas + mercado + escolinha — save v34
  - [x] Ampliação mundo/escala: governo local da segunda cidade — 4ª entrega (v0.46.0): prefeito em rodízio entre os fundadores (mandato de 4 anos, eleição com evento), imposto R$ 15/morador/mês, manutenção R$ 10/casa/mês, tesouraria que nunca fica negativa, conselho de até 5 vereadores; cliente com prefeitura no povoado e HUD com prefeito/mandato/eleições/tesouraria/conselho — save v35
  - [x] Ampliação mundo/escala: especialização regional — 5ª entrega (v0.47.0): produção semanal do povoado por especialização (industrial minério 14/carvão 12/metal 8, agrícola 10/8, residencial 6/6, turística 4/4), escala com a população (+1 lote a cada 10 moradores), teto de 3 semanas de estoque, importação do barco limitada ao estoque (a carga sai do estoque na partida), receita das vendas na tesouraria do povoado na chegada, profissão do migrante enviesada pela especialização e prédio de produção por especialização no cliente (galpão/celeiro/pousada/depósito) — save v36
  - [x] Ampliação mundo/escala: barco de comércio visível navegando — 6ª entrega (v0.49.0): o barquinho do píer vira o barco do comércio, com rota curva do píer principal ao píer do povoado (ida na viagem em trânsito, volta vazia no dia seguinte à chegada, atracado no resto da semana) e HUD com estado, % da travessia e carga; botão "seguir barco" acompanha o veículo com a câmera — save v37
  - [x] Ampliação mundo/escala: especialização dinâmica da segunda cidade — 7ª entrega (v0.50.0): a vocação do povoado acompanha o que ele compra — cada chegada do barco soma demanda por especialização (unidades entregues × peso do item no catálogo de exportação); revisão anual com mínimo de um barco cheio de demanda (24 pts) e margem de 10% sobre a atual; produção semanal, prédio do povoado e viés de profissão do migrante seguem a vocação vigente; HUD com vocação desde o dia, mudanças e demanda do ciclo — save v38
  - [x] Ampliação mundo/escala: especialização por decisão do povoado — 8ª entrega (v0.52.0): prefeito e conselho votam a vocação na revisão anual (voto por demanda com viés pessoal determinístico de 0–5 pts, maioria com desempate do prefeito); a mudança aprovada precisa da folga de 10% e custa R$ 200 da tesouraria — sem caixa a vocação fica; decisão registrada no save (dia, vencedor, votos, desempate, custo) e no HUD — save v39
  - [x] Ampliação mundo/escala: tesouraria financiando obras do povoado — 9ª entrega (v0.53.0): catálogo fixo em ordem (poço R$ 150/5d, praça R$ 250/7d, ponte R$ 400/10d, mercado coberto R$ 600/12d, farol R$ 800/14d, estrada R$ 500/8d) com requisito de casas e mercado aberto; uma obra por vez, paga pela tesouraria na largada, entrega com evento; sem caixa espera sem evento e sem dívida; obras prontas desenhadas no pátio do povoado e HUD com obra em andamento (%), prontas e total gasto — save v40
  - [x] Ampliação mundo/escala: obra/prazo na mudança de vocação — 10ª entrega (v0.54.0): a aprovação do conselho abre uma transição de 30 dias, paga com os R$ 200 na largada; a vocação antiga continua valendo durante a obra (produção, prédio e viés do migrante) e a nova só passa a valer no dia da entrega, com evento; sem revisão nova durante a transição; andaime laranja no prédio de produção e HUD com % e dia da entrega — save v41
  - [x] Ampliação mundo/escala: custo de transição escalando com o povoado — 11ª entrega (v0.55.0): `specializationTransitionCostFor` — base R$ 200 + R$ 10/morador + R$ 20/casa, arredondado à dezena (R$ 250 no povoado recém-fundado, R$ 920 no teto); a aprovação do conselho paga o custo do tamanho atual, registrado no voto e no total gasto; sem caixa para o custo vigente a vocação fica; HUD com o custo vigente — sem mudança de save (mundo na v41)
  - [x] Ampliação mundo/escala: duração da transição escalando com o povoado — 12ª entrega (v0.56.0): `specializationTransitionDurationFor` — base 24 dias + 1 dia/5 moradores + 1 dia/casa, teto 60 (25 dias no povoado recém-fundado, 45 no teto); a aprovação fixa a duração do tamanho atual no registro e o evento registra o prazo; transição em andamento mantém a duração aprovada; HUD com a duração vigente — sem mudança de save (mundo na v41)
  - [x] Ampliação mundo/escala: tesouraria financiando serviços do povoado — 13ª entrega (v0.57.0): catálogo mensal pago no dia 1º, na ordem de prioridade (posto de saúde R$ 200, festa R$ 120, merenda R$ 100 exigindo a escolinha, estrada R$ 80, iluminação R$ 60 — R$ 560/mês com os 5); ativo sem caixa é cancelado com evento, inativo com caixa é contratado com evento, sem caixa espera sem evento e sem dívida; efeitos de verdade — festa dobra os nascimentos e saúde dá +50% (multiplicativos, ×3 juntos), festa ou merenda dão segunda chance de migrante chegar (rolagem de reforço, 1 acerto por ciclo), estrada tira o atraso de chuva do barco e iluminação acende 4 lampiões no povoado à noite; HUD com serviços ativos, custo mensal e total gasto — save v42
  - [x] Ampliação mundo/escala: custo dos serviços escalando com o povoado — 14ª entrega (v0.58.0): cada serviço ganha adicional por morador ou por casa (saúde base R$ 200 + R$ 10/morador, festa R$ 120 + R$ 5/morador, merenda R$ 100 + R$ 5/morador, estrada R$ 80 + R$ 10/casa, iluminação R$ 60 + R$ 5/casa; R$ 635/mês com os 5 no recém-fundado, R$ 805/mês com 10 moradores e 3 casas, R$ 1700/mês no teto); pagamento do dia 1º e HUD com o custo do tamanho atual — sem mudança de save (mundo na v42)
  - [x] Ampliação mundo/escala: merenda com efeito na escolinha + festa com data e duração visíveis — 15ª entrega (v0.59.0): qualidade da escolinha (sem escola/escola/escola com merenda) e merenda com escolinha dá +50% nos nascimentos (×4,5 com festa + saúde); festa todo mês nos dias 15–16, com evento no dia 15, bandeirolas coloridas no mercado nos dias da festa e toldo verde na escolinha com merenda; HUD com a qualidade da escolinha e a festa de hoje ou a próxima (dia e dias faltando) — sem mudança de save (mundo na v42)
  - [x] Ampliação mundo/escala: estrada do serviço com efeito visual — 16ª entrega (v0.60.0): estado da estrada derivado da obra + serviço (`settlementRoadStateFor`: sem-estrada/terra/mantida); com a obra pronta e a manutenção ativa, a estrada ganha faixa compactada clara, dois trilhos de roda e pedras de borda no cliente; sem o serviço (cancelado por falta de caixa), volta a ser só terra batida; HUD com o estado da estrada — sem mudança de save (mundo na v42)
  - [x] Ampliação mundo/escala: festa com bônus nos dias 15–16 + lampiões reagindo ao clima — 17ª entrega (v0.61.0): nos dias de festa, nascimentos do povoado ganham ×1,5 extra (até ×6,75 com festa + saúde + merenda com escolinha) e o barco traz migrantes também na rolagem própria da festa (passo 271, 1 acerto a cada 3 dias de festa); `lampGlowFactorFor` em shared/weather.ts (limpo 1, nublado ~0,9, chuva 0,5–0,75, neblina 0,3–0,6) aplicado por `applyDayNight` aos lampiões do povoado e aos postes da cidade — sem mudança de save (mundo na v42)
  - [x] Ampliação mundo/escala: balanceamento com várias seeds — 18ª entrega (v0.62.0): `shared/balance.ts` (resumo e invariantes de qualquer mundo) + `server/src/simulation/balanceSweep.test.ts` (oitavo arquivo do `npm test`): 2 anos em 5 seeds no driver diário (`advanceDay` exportado) sem violar nenhum invariante, povoado fundado com 17 viagens de barco em 800 dias em 2 seeds e 30 dias por ticks com a economia gerando dinheiro (moradores de R$ 3.810 para mais de R$ 22 mil, sem atraso de aluguel) — sem mudança de save (mundo na v42). Achado: com o mundo padrão a segunda cidade não funda em 2 anos (a construção absorve a pressão antes); decisão do Isaac na manhã de 2026-12-11 — soltar mais cedo, entregue na v0.65.0 (19ª entrega): fundação com 85% das vagas ocupadas por 30 dias seguidos, contador de pressão no save — save v44
- [ ] Arte e personalização (de docs/ARTE-E-PERSONALIZACAO.md, incorporado ao REQUISITOS como RF-28–RF-33; diretriz permanente: refinar gráficos sempre)
  - [x] Aparência única determinística por pessoa — tom de pele, cabelo, acessório (boné/chapéu/óculos) e altura derivados do id, grisalho aos 60+ (v0.8.0)
  - [x] Kit de roupas combinável — conjunto determinístico por pessoa+geração (cima/baixo/sapato por paleta, estilo pela rotina, qualidade simples/boa/fina), desgaste diário e reposição (adulto paga; menor ganha da família) — save v11 (v0.12.0)
  - [ ] Costureiros/fábrica têxtil, coleções de moda, tecido/estampa e reposição por tamanho em criança
  - [ ] Fábricas/empresas personalizadas (nome/logo/cor de fachada/uniforme/layout/expansão por módulos)
  - [x] Cidade detalhada — 1ª entrega (v0.14.0): casas com parede/telhado/cerca determinísticos, janelas acesas à noite, varanda/chaminé/jardim/árvore por casa; fábricas com doca de carga, caixas/barril, janelas laterais e ventilação; calçadas e postes acesos à noite; bancos/arbustos na praça; escola/faculdade com degraus, arbustos e árvore. Sem mudança de save
  - [x] Cidade detalhada — 2ª entrega (v0.18.0): garagem determinística ao lado de ~40% das casas (portão/telha próprios; árvore muda de lado quando a garagem ocupa o direito), pintura gasta em ~25% (parede desbotada), 3 pontos de ônibus com placa/banco/cobertura, 7 lixeiras (praça + pontos) e quadrazinha com marcações no sudoeste — tudo fora dos footprints e na camada "detalhe". Sem mudança de save
  - [x] Cidade detalhada — conservação (v0.21.0): condição por casa no save que decai diariamente; a ≤35 o morador adulto mais rico paga a reforma (custo por ponto faltante) e a parede do cliente dessatura conforme a condição; HUD com condição média e casas precisando de reforma
  - [x] Cidade detalhada — 3ª entrega (v0.25.0): toldo de janela (~40%) e caixa de ar-condicionado (~1/3) determinísticos por casa, placas de rua nos 4 cantos do cruzamento central, parquinho com escorregador/balanço/gangorra a leste da praça e píer com barco ao sul sobre a praia/mar — tudo fora dos footprints e na camada "detalhe". Sem mudança de save
  - [x] Cidade detalhada — 4ª entrega (v0.26.0): clima visual determinístico por dia+seed (limpo/nublado/chuva/neblina) — chuva em pontos caindo sobre a cidade, neblina encurtando a vista conforme o clima e o zoom, céu cinzento em dia fechado e clima no HUD. Sem mudança de save
  - [ ] Cidade detalhada — restante: reforma com material (obra por etapas de casas novas entregue na v0.27.0; portaria de fábrica e vegetação por altitude/umidade entregues na v0.32.0)
  - [x] Opções visuais do observador — 1ª entrega (v0.17.0): qualidade gráfica baixo/médio/alto (pixel ratio e sombras), camadas nomes/recursos/detalhe, seguir pessoa pela lista do HUD e modo foto (tecla F); preferência em localStorage, sem mudança de save. Entregue na v0.32.0: densidade de vegetação por qualidade (baixo 40%, médio 70%, alto 100%). Entregue na v0.41.0 (2ª entrega): distância de detalhe por qualidade (baixo 10/médio 16/alto 26 de viewSize, detalhe some ao afastar), camadas de uso do solo/transporte/preço da terra (zonas derivadas do layout, ruas e pontos de ônibus, azulejo por lote pela faixa de preço) e focar prédio (botão por lugar no HUD, com vista por tipo). Entregue na v0.42.0 (3ª entrega): camadas de obras e alertas — regras puras em `shared/mapLayers.ts` (obra em andamento, casa pedindo reforma a ≤35, atraso de aluguel/condomínio/financiamento, pior alerta por severidade), caixas Obras e Alertas no painel de vista (padrão desligadas, em localStorage) e marcadores no mapa (cone azul obra, âmbar reforma, octaedro laranja reforma pedida, vermelho atraso), com legenda e resumo no HUD; sem mudança de save (o mundo continua na v31). Entregue na v0.48.0 (4ª entrega): temas/paletas de luz do observador (dia/dourado/noite/automático que segue o relógio simulado — noite 19h–6h, dourado 6–8h/17–19h; seletor no painel de vista, em localStorage, sem mudança de save; o cliente aplica céu, sol/lua e hemisfério, o clima cinza o céu por cima da paleta e o tema noite acende janelas e postes; HUD mostra o tema e o vigente no automático). Entregue na v0.49.0 (5ª entrega): seguir veículo — barco de comércio visível navegando (rota em Bézier do píer principal ao píer do povoado, ida na viagem em trânsito, volta vazia no dia seguinte à chegada, atracado no resto da semana; `shared/boat.ts`, `TradeState.lastArrivalDay`) e botão "seguir barco" no HUD (câmera acompanha o barco; arrastar/focar/parar solta; exclusivo com seguir pessoa) — save v37 com migração v36→v37. Entregue na v0.51.0 (6ª entrega): transição gradual de temas — janela de 60 min simulados centrada nos limites 6/8/17/19h, paleta mesclada canal a canal no automático (`themeBlendForHour`/`blendPalettes`/`themePaletteForHour`/`resolveThemePalette` em `shared/viewOptions.ts`), HUD com a travessia e o progresso; troca manual continua imediata; sem mudança de save (o mundo continua na v38)

## Próximas evoluções possíveis
- [ ] Caminhões levando mercadorias entre fábricas
- [ ] Contratos com prazo e multa
- [x] Contratar/demitir moradores — mercado diário por qualificação com candidatura/prova e turno (v0.10.0 + v0.20.0); negociação salarial e desempenho por revisão trimestral (v0.19.0)
- [ ] Comprar máquinas e expandir terrenos pela interface
- [ ] Modelos 3D da Kenney no lugar das formas simples
- [x] Relacionamentos entre casas — namoro determinístico de solteiros adultos, mudança para a casa com vaga, separação rara, `relationshipDay` — save v10 (v0.11.0)
- [ ] Famílias e novas casas (construção em lotes na v0.24.0; aluguel/compra na v0.22.0/v0.23.0; obra por etapas na v0.27.0; prédio com andares na v0.28.0; vila/conjunto na v0.29.0; condomínio com portaria e taxa na v0.30.0; segunda vila/segundo condomínio na v0.33.0; reforma com material e mão de obra na v0.34.0; pedreiro na reforma na v0.35.0; terceira vila/terceiro condomínio na v0.36.0; financiamento/valorização na v0.37.0; venda de casa própria na v0.38.0; pedreiro como profissão formal na v0.39.0; financiamento de segunda moradia na v0.40.0; financiamento de terceira moradia na v0.64.0)
