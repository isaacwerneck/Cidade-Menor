# Cidade Menor — arte, personalização e variedade

Documento de planejamento registrado em 2026-12-11 a pedido do Isaac.
Diretriz permanente: sempre refinar e melhorar os gráficos, deixar o mundo
mais detalhado e ampliar opções visuais e de mecânicas, sem perder
legibilidade nem performance no PC de referência (GTX 1650/16 GB).

Este documento complementa `docs/REQUISITOS.md` e `docs/MUNDO-E-ESCALA.md`.

## 1. Princípios

1. **Detalhe com função:** cada refinamento visual deve ajudar a reconhecer
   pessoa, lugar, estado, profissão, riqueza, idade, clima ou atividade.
2. **Variedade combinatória:** poucas peças bem feitas combinadas geram muitas
   pessoas, roupas, casas e fábricas diferentes, sem explodir memória.
3. **Identidade persistente:** aparência da pessoa e da empresa muda por
   motivo (idade, dinheiro, moda, reforma, expansão), não aleatoriamente a
   cada carregamento.
4. **LOD por zoom:** perto, detalhe; longe, silhueta/cor/fluxo agregado.
   Gráfico bonito não pode travar a simulação.
5. **Nada só cosmético quando der para ligar à simulação:** roupa tem custo,
   tecido, profissão e clima; fachada tem manutenção; máquina tem função.

## 2. Pessoas únicas

Cada pessoa tem aparência própria, gerada por seed individual e salva:
- altura, porte e proporção conforme idade;
- tom de pele, formato de rosto e traços simples legíveis;
- cabelo: vários cortes, comprimentos, cores e grisalho com a idade;
- barba/bigode quando aplicável;
- óculos, chapéu, boné e acessórios;
- roupa de rua, trabalho, escola, esporte, festa, frio/chuva e uniforme;
- mochila, bolsa, ferramenta ou objeto conforme atividade;
- animação e postura variando por idade, cansaço, humor e profissão.

Filhos podem herdar traços dos pais com variação. Pessoa pode cortar/pintar
cabelo, comprar roupa nova, usar uniforme da empresa e mudar estilo conforme
dinheiro, idade, cultura, religião, clima e moda da cidade.

## 3. Roupas e criação de moda

### 3.1 Kit de geração de roupas
Catálogo combinável de peças:
- parte de cima, parte de baixo, vestido/saia, casaco, sapato, chapéu e acessório;
- tecido, cor, estampa, qualidade, durabilidade e preço;
- estilo: básico, trabalho, social, esportivo, praia, frio, festa, religioso,
  escolar e uniforme profissional.

### 3.2 Quem cria
- Costureiro, estilista, alfaiate e fábrica têxtil podem criar coleções novas
  combinando peças/cores/estampas do kit.
- Criação exige tecido, tempo, habilidade, oficina/loja e clientes.
- Moda pode pegar ou fracassar conforme preço, qualidade, cultura, clima,
  estação e divulgação; loja pode ficar famosa ou falir.
- Moradores compram conforme necessidade, dinheiro, gosto, profissão e clima.
  Roupa gasta, rasga, fica pequena em criança e precisa reposição.

## 4. Fábricas e empresas personalizadas

Cada empresa/fábrica tem identidade visual e funcional própria:
- nome, logo simples, cor da fachada, placa e iluminação;
- tamanho, andares, galpões, chaminé, silo, pátio, estacionamento e doca;
- máquinas conforme ramo, com layout interno próprio;
- uniforme dos funcionários e veículos com cor/logo da empresa;
- estado de conservação: nova, usada, suja, reformada, abandonada;
- expansão por módulos quando houver demanda, dinheiro, terreno e obra.

Ramos podem variar além das fábricas iniciais: alimentos, têxtil/roupas,
móveis, construção, metalurgia, eletrônicos, veículos, química, reciclagem,
gráfica, brinquedos e outros que surgirem por demanda e tecnologia local.

## 5. Casas, prédios e cidade mais detalhada

- Casas com telhado, varanda, garagem, jardim, cerca, cor e conservação próprios.
- Prédios com sacadas, janelas acesas, ar-condicionado, placa, portaria e
  manutenção visível.
- Ruas com calçada, faixa, poste, árvore, banco, lixeira, ponto de ônibus,
  placa e iluminação noturna.
- Praça/parque com caminho, fonte, quadra, brinquedo e pessoas usando.
- Água com margem, ponte, píer, barco e reflexo simples; relevo com vegetação
  conforme altitude/umidade.
- Dia/noite, sombra, chuva, neblina, janela acesa e farol mudam a leitura da
  cidade sem esconder informação importante.

## 6. Opções visuais do observador

- Qualidade gráfica: baixo/médio/alto, sombras, densidade de vegetação e
  distância de detalhe.
- Camadas: nomes, recursos, uso do solo, transporte, obras, alertas e preço
  da terra.
- Seguir pessoa/veículo, focar prédio, modo foto e esconder HUD.
- Paletas/temas legíveis, sem depender só de cor para informação crítica.

## 7. Mecânicas ligadas à personalização

- Reputação de marca/loja/fábrica influencia cliente e contratação.
- Uniforme e equipamento influenciam segurança/produtividade onde fizer sentido.
- Reforma de fachada/casa custa dinheiro/material e pode valorizar imóvel.
- Moda, cultura e religião influenciam compra e pertencimento, sem virar
  bônus mágico.
- Empresa pode encomendar logo, uniforme, veículo e fachada de profissionais
  locais, gerando trabalho para designer, pintor, costureiro e oficina.

## 8. Onde entra nas fases

- **Contínuo, toda fase:** cada sistema novo entra com visual legível, variação
  mínima e teste de performance; refinamento gráfico é tarefa permanente.
- **Fase 1/2:** aparência única, cabelo/roupa por idade e uniforme escolar/
  profissional.
- **Fase 3:** casas/prédios/fábricas personalizadas, reforma, fachada e móveis.
- **Fase 4:** marca, moda, loja de roupas, reputação e cultura de consumo.
- **Fase 6:** opções visuais, camadas, modo foto e inspetor de aparência/empresa.
- **Fase 7:** mais peças do kit, mais ramos, eventos de moda e balanceamento
  visual com várias seeds.

Aceite geral: duas pessoas lado a lado são reconhecíveis como indivíduos;
duas fábricas do mesmo ramo não parecem clones; uma roupa nova criada na
cidade pode ser produzida, vendida e vestida; tudo isso sem travar no PC de
referência e sem quebrar save antigo.
