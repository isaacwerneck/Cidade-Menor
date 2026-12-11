# Cidade Menor — desenho do simulador de cidade

Status: desenho substituído como fonte principal por `docs/REQUISITOS.md`. Isaac decidiu remover gamificação: é um metaverso observável, sem objetivo/recompensa/desbloqueio. Cada fase passa por desenho, revisão, teste de simulação, conferência visual e balanceamento antes da próxima.

## 1. Fantasia central

Começar com uma cidade pequena, poucas pessoas e um terreno enorme. A população estuda, escolhe profissões, disputa empregos, trabalha, consome, forma famílias, compra ou aluga casas, constrói, elege governo, paga impostos, sofre com trânsito, clima, incêndios, doenças e crimes — e, com o tempo, transforma o terreno numa cidade maior.

O jogador observa a cidade viva, inspeciona pessoas e instituições, lê relatórios e pode intervir em pontos definidos. A graça não é controlar cada bonequinho: é ver decisões individuais produzirem consequências coletivas.

## 2. Princípios

1. **Emergência com limites.** Pessoas decidem sozinhas, mas dentro de regras claras de tempo, dinheiro, habilidade, distância e capacidade dos prédios.
2. **Nada nasce do nada.** Casa exige terreno, material, dinheiro e trabalhadores. Emprego exige empresa/instituição com vaga e caixa. Serviço público exige imposto, prédio, veículo e equipe.
3. **Toda profissão precisa de demanda.** Não adianta formar 50 engenheiros se não há obra, nem contratar policiais sem crime, orçamento ou delegacia.
4. **Vida inteira, ritmo jogável.** Infância, escola, faculdade, trabalho, família e aposentadoria existem, mas o relógio precisa comprimir anos sem apagar os eventos importantes.
5. **IA explicável.** Cada pessoa deve conseguir mostrar por que escolheu algo: necessidade, personalidade, dinheiro, distância, habilidade e oportunidade.
6. **Falha visível e recuperável.** Desemprego, falta de moradia, trânsito e falência podem acontecer, mas o sistema precisa mostrar a causa e oferecer caminhos de recuperação.
7. **Performance primeiro.** A simulação roda no servidor, com decisões em intervalos e níveis de detalhe. Nada de LLM por morador.

## 3. Relógio e escala

Proposta inicial para revisar:

- 1 dia do jogo = ciclo completo de sono, escola/trabalho, consumo e lazer.
- 1 ano do jogo = 12 dias jogáveis, um por mês, para envelhecimento e eleições não demorarem demais.
- Velocidades: pausa, normal, rápida e muito rápida.
- Começo: 24–40 moradores, algumas famílias, poucas casas, escola pequena, mercado, oficina/fábricas atuais, prefeitura e áreas de extração.
- Terreno grande dividido em lotes/quadras, com estradas e zonas liberadas conforme população, dinheiro e infraestrutura.

Decisão pendente: o Isaac quer ser observador, prefeito com poderes limitados ou “deus” que pode intervir em qualquer coisa? Recomendação: observador + intervenções pontuais, porque autonomia é o coração da ideia.

## 4. Pessoas

### 4.1 Estágios de vida

- Bebê: depende dos pais/cuidadores.
- Criança: escola, brincar, família, primeiras preferências.
- Adolescente: escola, clube, matéria favorita, amizades, primeiro trabalho leve quando fizer sentido.
- Jovem adulto: faculdade/curso técnico ou entrada direta no mercado.
- Adulto: trabalho, moradia, consumo, relacionamentos, filhos, patrimônio.
- Idoso: aposentadoria, saúde, mentoria, menor ritmo de trabalho.

### 4.2 Atributos

- Identidade: nome, idade, família, casa, cor/estilo visual.
- Personalidade: diligência, preguiça, sociabilidade, ambição, coragem, honestidade, paciência, gosto por risco e preferência por ordem/liberdade.
- Necessidades: energia, fome, saúde, diversão, social, segurança e pertencimento.
- Capacidades: inteligência prática, força, criatividade, comunicação e habilidades aprendidas.
- Educação: matéria favorita, clube, curso, notas, proficiências e diplomas.
- Economia: dinheiro, salário, dívidas, bens, casa e custo de vida.
- Memória curta: eventos recentes que afetam humor e decisões, sem virar banco de dados infinito.

### 4.3 Decisão

Utility AI + máquina de estados, evoluindo o sistema atual:

1. Necessidades e obrigações geram urgências.
2. Lugares, empregos, cursos e ações oferecem benefícios e custos.
3. Personalidade, habilidade, dinheiro e distância pesam a pontuação.
4. A pessoa escolhe uma intenção.
5. A máquina de estados executa: andar, esperar, estudar, trabalhar, comprar, dormir, fugir, pedir ajuda etc.
6. O HUD mostra a intenção e o motivo principal.

## 5. Educação e profissões

### 5.1 Escola

- Matérias geram afinidade e habilidade básica.
- Clubes funcionam como proficiência inicial: robótica, música, esporte, desenho, ciências, culinária, construção, primeiros socorros etc.
- Professor é profissão real, com turma, capacidade e qualidade de ensino.
- Eventos: prova, feira, excursão, briga, amizade, descoberta de talento, reprovação e formatura.

### 5.2 Faculdade e curso técnico

- Cursos ligados a profissões: engenharia civil, medicina/enfermagem, direito/segurança, educação, administração, tecnologia, arquitetura, logística e serviços.
- Entrada depende de notas, afinidade, dinheiro/bolsa e vagas.
- Durante o curso: aulas, estágio, eventos, dívida estudantil, desistência e formatura.
- Nem toda profissão exige faculdade. Pedreiro, motorista, vendedor, operário e bombeiro podem usar curso técnico, treinamento ou experiência.

### 5.3 Mercado de trabalho

- Empresas e instituições publicam vagas com salário, turno, habilidade mínima e local.
- Candidatos disputam por currículo, prova prática/entrevista simplificada, distância e personalidade.
- Desemprego gera pressão econômica e pode empurrar migração, crime ou mudança de profissão.
- Promoção, demissão, falência, greve e aposentadoria entram depois do núcleo funcionar.

### 5.4 Famílias de profissão

- Construção: pedreiro, mestre de obras, engenheiro civil, arquiteto, eletricista, encanador.
- Indústria/recursos: minerador, lenhador, fazendeiro, operário, técnico, engenheiro de produção.
- Comércio/serviços: vendedor, caixa, cozinheiro, entregador, mecânico, cabeleireiro.
- Educação: professor, diretor, orientador.
- Saúde: médico, enfermeiro, paramédico/SAMU, farmacêutico.
- Segurança/emergência: policial, bombeiro, guarda de trânsito, investigador.
- Governo: prefeito, vereador, servidor, fiscal, planejador urbano.
- Transporte: motorista de ônibus, caminhoneiro, taxista/entregador.
- Tecnologia/escritório: programador, analista de CRM, contador, administrador.

## 6. Moradia, família e população

- Casas têm dono ou locatário, capacidade, qualidade, preço, manutenção e distância dos serviços.
- Adultos podem sair da casa dos pais, morar juntos, casar, ter filhos, separar-se e envelhecer.
- Falta de casa gera superlotação, moradia precária ou saída da cidade.
- Migração depende de emprego, moradia, segurança, serviços e reputação da cidade.
- Nascimento e morte fecham o ciclo populacional, com cuidado para não virar explosão ou extinção automática.
- Comprar segunda casa só faz sentido se houver aluguel, manutenção, imposto e risco; senão vira dinheiro infinito.

## 7. Terreno, construção e expansão

### 7.1 Terreno

- Mapa em grade/quadras com lotes, estradas, calçadas, áreas verdes, água e recursos naturais.
- Zonas: residencial, comercial, industrial, pública, rural/extração e preservação.
- Expansão exige estrada, energia, água e algum serviço mínimo; não basta pintar o mapa.

### 7.2 Obra

1. Surge demanda: família sem casa, empresa sem espaço, governo sem escola/hospital.
2. Um dono/governo encomenda projeto e separa orçamento.
3. Engenheiro/arquiteto valida projeto conforme tamanho.
4. Materiais são comprados e transportados.
5. Pedreiros e especialistas constroem por etapas visíveis.
6. Inspeção libera uso; manutenção e desgaste continuam depois.

### 7.3 Recursos

- Madeira, pedra, minério, comida, energia, componentes e produtos finais.
- Extração emprega pessoas, gera transporte, poluição e esgotamento local.
- As seis fábricas atuais viram a base industrial inicial, não o jogo inteiro.

## 8. Economia

- Pessoas recebem salário, pagam moradia, comida, transporte, educação, saúde e lazer.
- Empresas vendem produtos/serviços, pagam salários, insumos, aluguel e impostos; podem lucrar ou falir.
- Preços respondem a estoque, demanda, distância e concorrência, com limites para não explodir.
- Banco/empréstimo entra só depois de renda, dívida e inadimplência estarem claros.
- Relatórios mostram renda média, desemprego, custo de vida, empresas em risco e gargalos de produção.

## 9. Governo e eleições

- Prefeitura arrecada impostos e financia escola, saúde, polícia, bombeiros, estradas e limpeza.
- Eleição periódica com candidatos moradores, propostas simples e voto influenciado por felicidade, emprego, segurança, impostos e personalidade.
- Prefeito eleito escolhe prioridades dentro do orçamento: construir escola, contratar policiais, baixar imposto, expandir estrada etc.
- Governo sem dinheiro corta serviço, atrasa obra ou aumenta imposto; isso afeta aprovação e próxima eleição.
- Leis/políticas são cartas simples com custo, benefício e efeito colateral, não um simulador político infinito.

## 10. Cidade viva: trânsito, clima e emergências

- Trânsito: pedestres, carros, ônibus e caminhões usam rotas; congestionamento atrasa trabalho, escola, entrega e emergência.
- Clima: chuva, tempestade, calor e vento afetam humor, obra, agricultura, energia e acidentes.
- Incêndio: risco por prédio/material/clima; bombeiros precisam de quartel, caminhão, água e equipe.
- Saúde: doença, acidente e envelhecimento geram chamado; SAMU leva ao hospital/clínica.
- Crime: oportunidade, necessidade, honestidade e policiamento influenciam furto/assalto; polícia responde, investiga e pode prender.
- Emergências precisam ser raras o bastante para serem eventos, não ruído constante.

## 11. HUD e relatórios

- Mapa/cidade 3D com câmera livre, zoom e camadas: população, emprego, moradia, trânsito, crime, felicidade, obras e serviços.
- Clique numa pessoa: idade, família, casa, escola/trabalho, necessidades, personalidade, dinheiro, intenção atual e motivo da decisão.
- Clique num prédio: dono, funcionários, vagas, estoque, caixa, capacidade, problemas e histórico curto.
- Painel da cidade: população, desemprego, moradia, renda, felicidade, segurança, saúde, orçamento e aprovação do governo.
- Linha do tempo de eventos importantes: formatura, eleição, obra concluída, incêndio, falência, nascimento e morte.
- Gráficos simples por mês/ano e alertas acionáveis: “12 pessoas sem casa”, “escola lotada”, “bombeiros sem equipe”.
- Filtros e busca por nome/profissão; seguir uma pessoa com a câmera.

## 12. Arquitetura técnica

- Servidor autoritativo em TypeScript; cliente Three.js apenas renderiza e interpola.
- Entidades separadas: pessoa, família, prédio, lote, empresa, instituição, vaga, curso, veículo, obra, recurso e evento.
- Sistemas em módulos: tempo, necessidades, educação, trabalho, moradia, construção, economia, governo, transporte, clima, emergências e relatórios.
- Decisões caras em intervalos diferentes: movimento todo tick; escolha de ação a cada poucos segundos; emprego/educação/governo em ciclos maiores.
- Pathfinding em grade/grafo de estradas com cache; multidões longe da câmera usam detalhe reduzido.
- Save versionado com migração, para atualização automática não apagar a cidade do Isaac.
- Aleatoriedade com seed registrada, para reproduzir bug e comparar balanceamento.
- Testes de simulação longa: população, emprego, moradia, dinheiro, felicidade e serviços dentro de limites saudáveis.

## 13. Fases de implementação

### Fase 0 — Fundação

- Modelo de dados novo, relógio/ano, lotes/quadras, pathfinding, save versionado e inspetor básico.
- Critério de saída: cidade atual roda no modelo novo sem perder moradores/fábricas.

### Fase 1 — Vida, escola e trabalho

- Idade/estágios, escola, clube, matéria favorita, curso técnico/faculdade simples, vagas e disputa por emprego.
- Critério de saída: uma criança cresce, estuda, escolhe caminho e entra num trabalho coerente.

### Fase 2 — Casa, família e população

- Aluguel/compra, sair de casa, relacionamentos, filhos, migração, nascimento/morte e aposentadoria.
- Critério de saída: população se renova sem explodir nem sumir em simulação longa.

### Fase 3 — Construção e expansão

- Demanda por prédio, projeto, orçamento, materiais, obra por etapas, profissões de construção e novas quadras.
- Critério de saída: cidade pequena constrói casas/serviços sozinha quando há dinheiro, material e trabalhadores.

### Fase 4 — Economia completa e governo

- Empresas/serviços, impostos, orçamento público, eleição, prefeito e políticas simples.
- Critério de saída: eleição muda prioridades e o orçamento afeta serviços de forma visível.

### Fase 5 — Trânsito, clima e emergências

- Veículos/rotas, congestionamento, chuva/tempestade, incêndio, SAMU, polícia e crime.
- Critério de saída: emergência gera chamado, deslocamento, atendimento e consequência sem travar a cidade.

### Fase 6 — HUD, relatórios e história da cidade

- Camadas do mapa, inspetores completos, gráficos, alertas, linha do tempo e seguir pessoa.
- Critério de saída: dá para entender por que a cidade está bem ou mal sem ler código.

### Fase 7 — Conteúdo e balanceamento

- Mais profissões, prédios, eventos, nomes, visuais, sons e ajustes de ritmo.
- Critério de saída: várias cidades geradas com seeds diferentes sobrevivem e contam histórias diferentes.

## 14. Revisão de cada fase

Antes de implementar:

- O que entra, o que fica fora e qual decisão do Isaac ainda falta?
- Quais entidades e regras novas aparecem?
- Que loop econômico/social isso cria?
- Como pode quebrar: escassez, excesso, travamento, inflação, extinção ou explosão populacional?

Depois de implementar:

- Typecheck, build e teste de simulação longa.
- Conferência visual no navegador.
- Relatório de métricas antes/depois.
- Commit com SemVer e resumo no repositório Cidade-Menor.
- Atualização automática no PC do Isaac pelo `start:auto`.

## 15. Decisões para o Isaac revisar primeiro

1. Papel do jogador: observador, prefeito ou intervenção livre?
2. Ritmo: 1 ano = 12 dias está bom ou rápido demais?
3. Começo: cidade já com famílias/escola ou colonos adultos construindo do zero?
4. Realismo: morte, crime e falência podem ser duros ou devem ser leves?
5. Expansão: moradores decidem tudo sozinhos ou governo/jogador aprova novas quadras?
6. Visual: manter bonequinhos simples e cidade legível ou investir cedo em modelos mais bonitos?

Recomendação da Kiss: observador com intervenções pontuais, 1 ano = 12 dias, começo com famílias e estrutura mínima, consequências reais mas recuperáveis, expansão decidida por demanda + governo, e visual simples até a simulação ficar boa.
