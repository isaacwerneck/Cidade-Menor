# Cidade Menor — requisitos do metaverso observável

Versão do documento: 1.0 — base para revisão e implementação em fases.
Papel do Isaac: observador. Não há objetivo, recompensa, desbloqueio, pontuação ou vitória.

## 1. Definição do produto

Cidade Menor é um mundo persistente que roda no servidor e pode ser assistido pelo navegador. Pessoas autônomas nascem ou chegam, crescem, estudam, escolhem caminhos, trabalham, consomem, formam famílias, constroem, empreendem, elegem governo, praticam ou não religião e lidam com clima, trânsito, doença, crime e emergências.

O mundo começa pequeno, com pessoas, recursos naturais e pouca ou nenhuma construção. A cidade não é pré-montada pelo jogador: ela emerge das necessidades, do trabalho, do dinheiro, dos materiais e das instituições que as próprias pessoas criam.

## 2. Decisões batidas no martelo

### 2.1 Tempo

Tempo literal igual ao relógio real tornaria construção, escola e vida invisíveis: uma casa levaria meses reais e uma criança levaria anos reais para crescer. Portanto, as **proporções** são realistas, mas o relógio é comprimido.

- **1× = 1 minuto simulado por segundo real.**
- Velocidades do observador: **1×, 2×, 4× e 6×**.
- 1 dia simulado em 1× = 24 minutos reais.
- 1 ano simulado de 365 dias em 1× = aproximadamente 6,1 dias reais.
- 1 ano simulado em 6× = aproximadamente 24,3 horas reais.
- Passo interno da simulação: 0,25 minuto simulado, para movimento e decisões não teleportarem.
- Durações internas usam minutos, horas, dias e anos simulados: dormir cerca de 8h, turno cerca de 8h, aula em horas, obra em dias/semanas conforme tamanho, faculdade em anos.
- Pausar não altera o mundo; fechar o navegador não apaga o save. Se o servidor ficar desligado, ao voltar ele retoma do save, sem inventar anos perdidos.

### 2.2 Começo do mundo

- Mapa procedural com seed registrada.
- Recursos naturais espalhados: madeira, pedra, água, solo fértil, minério, carvão e energia potencial.
- Grupo inicial pequeno de pessoas com idades, famílias, personalidades e habilidades diferentes.
- Estrutura inicial mínima: acampamento/pequenas casas e ferramentas básicas. O restante precisa ser construído.
- Nenhuma profissão, prédio ou instituição surge sem demanda, pessoas qualificadas, material e financiamento.

### 2.3 Autonomia

- IA por Utility AI + máquina de estados + instituições; sem LLM por pessoa.
- Toda decisão importante guarda motivo legível para o observador.
- Personalidade influencia, mas não determina sozinha: dinheiro, saúde, distância, família, educação, religião, cultura e oportunidade também pesam.

## 3. Requisitos funcionais

### RF-01 Mundo procedural
Gerar terreno, água, vegetação, recursos, lotes e rotas a partir de seed; mesma seed gera o mesmo mundo inicial.

### RF-02 Persistência
Salvar mundo, pessoas, prédios, economia, governo, eventos e seed; carregar após reiniciar; migrar save entre versões sem apagar a cidade.

### RF-03 Observação
Pausar, retomar e alternar 1×/2×/4×/6×; mover câmera, aproximar, seguir pessoa e clicar em pessoa, prédio, obra, veículo ou instituição.

### RF-04 Tempo e calendário
Relógio, dia, mês, ano, estações, feriados/eventos recorrentes e envelhecimento coerentes com a definição de tempo.

### RF-05 Pessoas
Identidade, idade, família, personalidade, necessidades, saúde, habilidades, educação, dinheiro, bens, moradia, trabalho, crenças e memória de eventos relevantes.

### RF-06 Ciclo de vida
Bebê, criança, adolescente, jovem adulto, adulto e idoso; nascimento, crescimento, aposentadoria e morte.

### RF-07 Educação
Escola, matérias, matéria favorita, clubes/proficiências, professores, notas, eventos escolares, curso técnico, faculdade, estágio, bolsa/dívida e formatura.

### RF-08 Profissões e emprego
Catálogo amplo de profissões; vagas, requisitos, candidatura, prova/entrevista simplificada, salário, turno, promoção, demissão, desemprego e mudança de carreira.

### RF-09 Moradia e família
Casas de tamanhos/qualidades diferentes, aluguel, compra, manutenção, sair da casa dos pais, relacionamentos, filhos, separação, superlotação e falta de moradia.

### RF-10 Construção
Demanda, projeto, orçamento, terreno, materiais, transporte, trabalhadores, etapas visíveis, inspeção, manutenção, reforma e demolição.

### RF-11 Catálogo de construções
Casas, apartamentos, escola, faculdade, hospital/clínica, mercado, lojas, oficina, fábrica, escritório, prefeitura, delegacia, quartel de bombeiros, garagem, fazenda, mina, serraria, usina, templo/igreja/centro espiritual, praça, parque e cemitério.

### RF-12 Móveis e objetos
Pessoas produzem, vendem, compram e usam móveis e objetos: cama, mesa, cadeira, sofá, armário, fogão, geladeira, ferramenta, bicicleta, carro e eletrônicos. Loja de móveis depende de madeira/metal/componentes, artesãos, estoque e clientes.

### RF-13 Recursos e produção
Extração, agricultura, manufatura, estoque, transporte, compra/venda entre empresas e consumo final; recurso natural pode esgotar ou regenerar conforme tipo.

### RF-14 Economia
Salários, preços, custo de vida, lucro, falência, impostos, aluguel, dívida, poupança e relatórios. Dinheiro não nasce do nada fora de regras explícitas de banco/governo.

### RF-15 Governo
Prefeitura, orçamento, impostos, serviços públicos, eleição periódica, candidatos, propostas, aprovação popular e políticas com custo/benefício/efeito colateral.

### RF-16 Religião e cultura
Pessoas podem ter fé, nenhuma fé ou espiritualidade própria; templos/igrejas/centros surgem por demanda e financiamento da comunidade; rituais, feriados, caridade, casamento/funeral e influência em felicidade, pertencimento e voto. Nenhuma religião real é tratada como verdade do sistema.

### RF-17 Transporte e trânsito
Pedestres, bicicletas, carros, ônibus, caminhões e veículos de emergência; rotas, congestionamento, atraso, acidente e transporte de mercadorias.

### RF-18 Clima e ambiente
Chuva, tempestade, calor, vento, estação, poluição, qualidade do ar/água e efeitos em saúde, obra, agricultura, energia e humor.

### RF-19 Emergências e segurança
Incêndio, doença, acidente, furto/assalto, chamado, polícia, bombeiros e SAMU; atendimento depende de equipe, veículo, distância, trânsito e orçamento.

### RF-20 HUD e relatórios
Resumo da cidade, inspetor de pessoa/prédio, camadas do mapa, gráficos por período, alertas, linha do tempo, busca, filtros e explicação das decisões.

### RF-21 História do mundo
Registrar eventos relevantes com data simulada: nascimento, formatura, casamento, obra, abertura/fechamento de empresa, eleição, emergência, morte e marcos populacionais.

### RF-22 Administração do observador
Criar novo mundo com seed, reiniciar com confirmação, exportar/importar save e ver versão do mundo. Sem comandos de trapaça no modo normal.

## 4. Requisitos não funcionais

### RNF-01 Performance
Simulação no servidor; cliente só renderiza/interpola. Decisões caras em intervalos; pathfinding com cache; detalhe reduzido longe da câmera.

### RNF-02 Escala
Começar com dezenas de pessoas e crescer para centenas sem travar o PC do Isaac (GTX 1650/16 GB como referência).

### RNF-03 Determinismo e depuração
Seed registrada; eventos e decisões importantes rastreáveis; bug reproduzível a partir de save + seed + versão.

### RNF-04 Confiabilidade
Save atômico e versionado; atualização automática não apaga mundo; falha de cliente não para servidor.

### RNF-05 Balanceamento
Nenhum loop pode gerar dinheiro, comida, casa ou população infinitos. Escassez e excesso precisam ter causa visível e recuperação possível.

### RNF-06 Legibilidade
Visual simples e bonito, silhuetas claras, cores por função, nomes/ícones legíveis e HUD que explica sem poluir.

### RNF-07 Acessibilidade
Texto legível, contraste, pausa, velocidades, câmera controlável e informações não dependentes só de cor.

### RNF-08 Segurança
Servidor local por padrão; sem expor save/controles para a internet sem autenticação explícita.

### RNF-09 Testabilidade
Cada sistema novo entra com teste de simulação, invariantes e métricas antes/depois.

### RNF-10 Manutenibilidade
Módulos por domínio, tipos compartilhados, catálogos em dados e nenhuma regra importante escondida no cliente.

## 5. Domínios e entidades

- Mundo: seed, relógio, clima, terreno, lotes, recursos, rotas.
- Pessoa: corpo, mente, família, educação, trabalho, bens, crenças.
- Família/lar: membros, casa, renda, despesas, objetos.
- Prédio/lote: dono, uso, capacidade, qualidade, manutenção, ocupantes.
- Empresa/instituição: caixa, funcionários, vagas, estoque, serviços/produtos.
- Obra: projeto, orçamento, materiais, equipe, etapas, prazo.
- Governo: orçamento, impostos, políticas, eleição, serviços.
- Veículo/rota: dono, capacidade, destino, carga, estado.
- Evento: data, tipo, participantes, causa, consequência.

## 6. Catálogos mínimos

### Profissões
Pedreiro, mestre de obras, engenheiro civil, arquiteto, eletricista, encanador, minerador, lenhador, fazendeiro, operário, artesão/moveleiro, vendedor, cozinheiro, entregador, mecânico, professor, médico, enfermeiro, paramédico, policial, bombeiro, motorista, programador, contador, administrador, servidor público, prefeito, vereador e líder espiritual.

### Construções
Acampamento, casa pequena/média/grande, apartamento, escola, faculdade, clínica/hospital, mercado, loja de móveis, oficina, fábrica, escritório, prefeitura, delegacia, bombeiros, templo, praça, parque, fazenda, mina, serraria, usina e garagem.

### Bens
Comida, roupa, cama, mesa, cadeira, sofá, armário, fogão, geladeira, ferramenta, bicicleta, carro, computador, celular e materiais de construção.

## 7. Invariantes de balanceamento

1. Pessoa não ocupa dois lugares nem dois empregos de turno integral ao mesmo tempo.
2. Prédio não funciona sem capacidade, equipe mínima e insumos quando aplicável.
3. Obra não avança sem material, trabalhador e acesso ao lote.
4. Empresa não paga salário infinito com caixa negativo.
5. Governo não presta serviço sem orçamento, prédio e equipe.
6. População não cresce sem moradia/comida; também não deve extinguir por um único evento comum.
7. Preço pode variar, mas dentro de limites que evitam inflação/deflação explosiva.
8. Emergência é evento relevante, não ruído constante.
9. Religião influencia pessoas e comunidade, sem virar bônus mágico.
10. Toda escassez importante aparece em relatório/alerta com causa provável.

## 8. Arquitetura

```text
shared/       tipos, catálogos e geração procedural determinística
server/       simulação autoritativa, IA, economia, governo, save
client/       Three.js, câmera, interpolação, HUD e relatórios
docs/         requisitos, desenho, backlog e decisões
scripts/      supervisor com atualização automática pelo GitHub
```

Sistemas do servidor: tempo, pessoas, educação, trabalho, moradia, construção, produção, economia, governo, religião/cultura, transporte, clima, emergências, eventos e relatórios.

## 9. Fases e critérios de aceite

### Fase 0 — Fundação observável
Sem gamificação; tempo definido; velocidades 1/2/4/6; seed; mapa procedural com recursos; save versionado; HUD de observação.
Aceite: abrir, assistir, pausar, acelerar, reiniciar servidor e continuar do mesmo mundo.

### Fase 1 — Pessoas e vida
Idade, família, necessidades, personalidade, saúde, moradia inicial e rotina.
Aceite: pessoas envelhecem e mantêm rotina coerente em simulação longa.

### Fase 2 — Educação e profissões
Escola, clubes, faculdade/técnico, vagas e disputa por emprego.
Aceite: criança cresce, estuda, escolhe caminho e trabalha numa profissão coerente.

### Fase 3 — Construção e bens
Lotes, obra por etapas, casas variadas, móveis, lojas e produção.
Aceite: demanda gera obra; obra consome material/trabalho; casa pronta é ocupada e mobiliada.

### Fase 4 — Economia, governo e religião
Empresas, impostos, eleição, serviços públicos, templos e cultura.
Aceite: orçamento e eleição mudam a cidade de forma visível.

### Fase 5 — Transporte, clima e emergências
Veículos, trânsito, chuva/tempestade, incêndio, crime, polícia, bombeiros e SAMU.
Aceite: emergência gera chamado, deslocamento, atendimento e consequência.

### Fase 6 — Relatórios e história
Camadas, gráficos, alertas, linha do tempo, busca e inspetores completos.
Aceite: dá para entender por que a cidade está bem ou mal sem ler código.

### Fase 7 — Conteúdo e balanceamento
Mais prédios, profissões, eventos, visuais e ajuste fino com várias seeds.
Aceite: mundos diferentes sobrevivem e contam histórias diferentes.

## 10. Processo de revisão

Cada fase só fecha com: requisitos revisados, implementação, typecheck, teste de simulação longa, build, conferência visual, métricas, commit SemVer no Cidade-Menor e atualização automática no PC do Isaac.
