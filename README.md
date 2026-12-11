# Cidade Menor

Projeto de simulação de cidade autônoma.

Cidade 3D persistente em JavaScript/TypeScript: seis fábricas interdependentes, moradores autônomos com personalidade, necessidades, felicidade, casas, sono, praça e possibilidade de matar trabalho.

## Deixar ligado no PC com atualização automática

```bash
git clone https://github.com/isaacwerneck/Cidade-Menor.git
cd Cidade-Menor
npm run start:auto
```

Deixa esse terminal aberto. O supervisor instala dependências se precisar, sobe cliente + servidor, verifica o GitHub a cada 30 segundos e, quando houver commit novo na branch atual, faz `git pull --ff-only`, instala dependências se `package.json`/`package-lock.json` mudarem e reinicia a cidade com o código novo. O save em `data/world.json` é ignorado pelo Git e preservado.

Se houver arquivo rastreado modificado ou commit local não enviado, ele não sobrescreve nada: avisa no terminal e espera.

## Rodar manualmente

```bash
npm install
npm run dev
```

Depois abre:

```text
http://127.0.0.1:5173
```

Um comando sobe três coisas:

- **CLIENT**: Vite + Three.js, atualiza a tela ao salvar;
- **SERVER**: Node/TypeScript com restart automático ao salvar;
- **TYPES**: TypeScript conferindo erros continuamente.

## Como jogar/observar

- A cidade roda sozinha no servidor e salva em `data/world.json`.
- Clique numa fábrica para entrar no interior; `Esc` ou a porta verde volta para a cidade.
- Moradores têm nome, barra de felicidade, casa, emprego, personalidade, energia, fome, diversão e vida social.
- Alguns moradores preguiçosos podem matar o trabalho, principalmente cansados ou infelizes.
- Fábricas compram insumos umas das outras, produzem por receitas e vendem produtos finais.
- Objetivos desbloqueiam refinador rápido, nova máquina, treinamento e expansão do lote.
- Botões no HUD pausam, mudam a velocidade e reiniciam o mundo.

## Um monitor só

1. Abre esta pasta no VS Code.
2. Roda `npm run dev` no terminal integrado.
3. Abre `http://127.0.0.1:5173` no navegador.
4. No Windows, usa `Win + ←` no VS Code e `Win + →` no navegador.
5. Salva com `Ctrl + S` e olha a metade do jogo atualizar.

## Organização

```text
shared/layout.ts                     posições da cidade, casas e fábricas
shared/types.ts                      tipos compartilhados
client/src/city/                     geração visual da cidade
client/src/interior/                 interior das fábricas
client/src/workers/                  bonequinhos, nomes e felicidade
client/src/main.ts                   sincronização cliente/servidor e HUD
server/src/agents/residents.ts       Utility AI, necessidades e ações
server/src/factories/factories.ts    receitas, máquinas e produção
server/src/economy/market.ts         preços, compra e venda
server/src/simulation/world.ts       relógio, tick, save e orquestração
server/src/simulation/objectives.ts  objetivos e desbloqueios
docs/SIMULADOR-CIDADE.md            desenho e fases do simulador completo
docs/IDEIAS.md                       ideias futuras
docs/BACKLOG.md                      próximos passos
```

## Testar a simulação

```bash
npm test
npm run build
```

O teste simula vários dias e confere produção, vendas, felicidade, necessidades e eventos.
