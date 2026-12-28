# ThinkDraw

Boards para Windows: do rascunho à arquitetura de software, conectados entre si. Roda no seu computador, sem conta. Só a busca de ícones na web usa a internet.

Já se chamou Prancheta: arquivos `.prancheta`, a pasta de boards e os ajustes de quem usava continuam funcionando.

![Home do ThinkDraw no tema noite](docs/home.png)

## O que faz

**Boards**
- **Comece em branco** ou por um modelo (`Ctrl+N`).
- **Home** com miniaturas, coleções, favoritos e busca por nome ou por texto dentro dos desenhos.
- **Conexões.** Coloque um portal (`Shift+B`) e veja um board dentro do outro, ligue qualquer forma a um board (`Shift+L`) ou conecte dois boards arrastando no **Mapa**.
- **Salvamento automático** em `Documentos\ThinkDraw`. Cada board é um arquivo `.thinkdraw`, e cada coleção é uma pasta. Dá para mudar o lugar na home.

**Ícones**
- **Biblioteca pessoal** (`I`): importe SVG, PNG, JPG ou WebP, ou guarde um pedaço do seu desenho para usar de novo.
- **Busca na web** pelo catálogo aberto [Iconify](https://iconify.design). Um clique guarda o ícone na sua biblioteca, com autor e licença.
- Ícones de uma cor só aceitam a cor do traço. "Copiar créditos dos ícones" monta a lista de autores.

**Desenho**
- **Camadas** (`C`): crie, renomeie, reordene, oculte e bloqueie, ou arraste objetos de uma para outra.
- **Qualquer fonte:** todas as instaladas no Windows, mais arquivos TTF, OTF ou WOFF que você trouxer. O SVG leva a fonte junto quando o autor dela permite.
- **Três acabamentos:** o mesmo desenho pode ser rascunho, caneta ou técnico.
- **30 formas**, conectores que desviam do que está no caminho, páginas, grupos e alinhamento.
- **Diagrama por texto** (`Ctrl+M`): escreva `Site -> API (api): HTTPS`. Também lê fluxogramas Mermaid.
- **Exporta** PNG, SVG e PDF.

![Mapa de conexões entre boards](docs/mapa.png)

![Arquitetura de sistema feita no ThinkDraw](docs/arquitetura.png)

**Fácil de aprender**
- **Tutorial guiado** de dois minutos, feito num board de verdade. Ele avança quando você acerta.
- **Central de ajuda** (`F1`) com o passo a passo das tarefas e o significado de cada símbolo.
- A barra lateral mostra o nome de cada ferramenta, e o rodapé diz o que dá para fazer agora.

**Acessibilidade e atalhos** (`Ctrl+,`)
- Fonte da interface (inclusive Atkinson Hyperlegible, OpenDyslexic ou qualquer uma do computador), tamanho de 85% a 150%, letras espaçadas e contraste alto.
- **Paletas para daltonismo** (deuteranopia, protanopia, tritanopia e tons de cinza), buscadas com um simulador de visão e conferidas em teste. Valem para a folha, os painéis e a exportação.
- **Atalhos configuráveis** (`?`): um teclado mostra o que cada tecla faz, e qualquer ação pode ganhar outra combinação.

**Sons e aparência** (`Ctrl+,`)
- **26 efeitos** de mouse, teclado mecânico e papelaria em 24 interações, e 3 músicas de abertura. Tudo é calculado pelo app em `src/sound/synth.ts`, sem gravações.
- Escolha um conjunto pronto ou mude o som, o volume, o tom, o brilho e a duração de cada interação. Também dá para usar os seus arquivos.
- Tema, animações, transparência, malha, encaixe e rodinha do mouse ficam na mesma janela. `Shift+M` liga e desliga os sons.

`?` mostra todos os atalhos. `Shift+D` alterna entre os temas pérola e noite.

## Instalar

Requer Windows 10 ou 11 de 64 bits. Gere os arquivos com `npm run dist`; eles saem na pasta `release`:

- `ThinkDraw-Instalador-<versão>.exe` instala o app e associa os arquivos `.thinkdraw`.
- `ThinkDraw-Portatil-<versão>.exe` roda sem instalar.

O executável não tem assinatura digital, então o Windows pode mostrar o aviso do SmartScreen na primeira vez.

## Desenvolver

Requer Node.js 22 ou mais novo.

| Comando | Para quê |
| --- | --- |
| `npm install` | Baixa as dependências |
| `npm start` | Compila e abre o app |
| `npm test` | Testes do motor, dos arquivos e da busca de ícones |
| `npm run e2e` | Testes no app real, com mouse e teclado (usa a internet para a busca de ícones) |
| `npm run dist` | Gera o instalador e a versão portátil |
| `npm run check:dist` | Confere o executável gerado |

### Como o código se divide

- `src/core`: motor sem interface. Cada elemento vira uma lista de instruções (`display.ts`), que a tela (`paint.ts`) e o SVG (`svg.ts`) interpretam. `router.ts` traça os conectores, `dsl.ts` lê os diagramas por texto, `graph.ts` monta o mapa e `svgclean.ts` limpa os SVGs importados.
- `src/state`, `src/boards.ts`, `src/icons.ts`: documento, histórico, navegação, salvamento e biblioteca.
- `src/sound`: `synth.ts` calcula os sons, `events.ts` diz qual toca em cada interação e `engine.ts` toca.
- `src/keys.ts`: atalhos. Menus, dicas e textos perguntam a tecla daqui, então acompanham as trocas do usuário.
- `src/core/vision.ts`: paletas para daltonismo. `src/ui/signs.tsx`: nome e explicação de cada símbolo.
- `src/ui`: home, mapa, quadro e painéis.
- `electron`: janela, pasta de boards (`library.ts`), busca de ícones (`iconify.ts`) e área de transferência. A interface roda isolada e só fala com o sistema por `electron/api.ts`.

## Licença

O código é [MIT](LICENSE). Inspirada em Excalidraw, Whimsical e draw.io, escrita do zero e sem vínculo com eles.

**As fontes são exceção.**

- **Titan Stele** (interface), da xType: gratuita, inclusive para uso comercial, nos textos fixos do app. Ela não pode ser oferecida para desenhar nem ter o arquivo publicado, por isso **não está no repositório**. [Como obter](src/assets/titan-stele/LEIA-ME.md); sem ela, a interface usa Barlow.
- **Bitsumishi** (opção "Título" nos desenhos e nome dos portais), de Levi: gratuita só para projetos **não comerciais** ([aviso do autor](src/assets/bitsumishi/readme.txt)). O arquivo original segue intacto; os acentos são desenhados pelo app na memória. Para uso comercial, peça autorização ao autor ou troque a fonte em `src/fonts.ts`.

As demais bibliotecas e fontes têm licenças livres, reunidas em `LICENCAS-DE-TERCEIROS.txt` junto do app. Cada ícone importado da web segue a licença do próprio conjunto.
