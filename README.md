# Prancheta

Mesa de desenho para Windows: do rascunho à arquitetura de software. Roda no seu computador, sem conta e sem internet.

![Arquitetura de sistema feita na Prancheta](docs/arquitetura.png)

## O que faz

- **Três acabamentos.** O mesmo desenho pode ser rascunho, caneta ou técnico. Troque a qualquer momento.
- **30 formas**, das básicas às de arquitetura: banco, fila, nuvem, servidor, função, tabela com campos e outras.
- **Conectores que acompanham as formas**, desviam do que está no caminho e aceitam rótulos.
- **Conexão rápida.** Selecione uma forma e clique na bolinha ao lado para criar a próxima já ligada.
- **Diagrama por texto** (`Ctrl+M`). Escreva `Site -> API (api): HTTPS` e receba o desenho pronto. Também lê fluxogramas Mermaid (nós, setas, rótulos e subgraphs).
- **Organização automática** (`Ctrl+Shift+L`), alinhamento, distribuição, grupos, camadas e bloqueio.
- **Páginas**, busca de comandos e textos (`Ctrl+K`), desfazer e recuperação do que não foi salvo.
- **Exporta PNG, SVG e PDF**, com fundo transparente em PNG e SVG.
- **Dois temas:** papel e [planta azul](docs/planta.png).

`F1` mostra todos os atalhos.

## Instalar

Requer Windows 10 ou 11 de 64 bits. Gere os arquivos com `npm run dist`; eles saem na pasta `release`:

- `Prancheta-Instalador-<versão>.exe` instala o app e associa os arquivos `.prancheta`.
- `Prancheta-Portatil-<versão>.exe` roda sem instalar.

O executável não tem assinatura digital, então o Windows pode mostrar o aviso do SmartScreen na primeira vez.

## Desenvolver

Requer Node.js 22 ou mais novo.

| Comando | Para quê |
| --- | --- |
| `npm install` | Baixa as dependências |
| `npm start` | Compila e abre o app |
| `npm test` | Testes do motor de desenho |
| `npm run e2e` | Testes no app real, com mouse e teclado |
| `npm run dist` | Gera o instalador e a versão portátil |
| `npm run check:dist` | Confere o executável gerado |

### Como o código se divide

- `src/core`: motor sem interface. Cada elemento vira uma lista de instruções (`display.ts`), que a tela (`paint.ts`) e o SVG (`svg.ts`) interpretam. `router.ts` traça os conectores e `dsl.ts` lê os diagramas por texto.
- `src/state`: documento, histórico, seleção e câmera.
- `src/ui`: quadro interativo e painéis.
- `electron`: janela, arquivos e área de transferência. A interface roda isolada e só fala com o sistema por `electron/api.ts`.

O arquivo `.prancheta` é JSON legível.

## Licença

[MIT](LICENSE). Inspirada em Excalidraw, Whimsical e draw.io, escrita do zero e sem vínculo com eles. As bibliotecas usadas têm licenças livres, reunidas em `LICENCAS-DE-TERCEIROS.txt` junto do app.
