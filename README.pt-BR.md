<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/abertura-escuro.svg">
  <img src="docs/abertura-claro.svg" width="320" alt="Uma lâmpada se desenha com um lápis dentro e acende em cima do nome ThinkDraw">
</picture>

**Um quadro para rascunhos rápidos, fluxogramas e arquitetura de software.**<br>
Roda no seu computador, salva arquivos comuns e não pede conta.

[Baixar](https://github.com/HugoBorges1/thinkdraw/releases/latest) &nbsp;|&nbsp; [Instalar](#instalar) &nbsp;|&nbsp; [Como funciona](#como-funciona) &nbsp;|&nbsp; [Contribuir](#contribuir) &nbsp;|&nbsp; [Read in English](README.md)

[![Testes](https://github.com/HugoBorges1/thinkdraw/actions/workflows/tests.yml/badge.svg)](https://github.com/HugoBorges1/thinkdraw/actions/workflows/tests.yml)
[![Versão](https://img.shields.io/github/v/release/HugoBorges1/thinkdraw?label=vers%C3%A3o)](https://github.com/HugoBorges1/thinkdraw/releases/latest)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

</div>

![Uma arquitetura de sistema desenhada no ThinkDraw](docs/pt/arquitetura.png)

## Seu trabalho fica no seu computador

**O ThinkDraw roda localmente. Ele não coleta nenhum dado e não envia seus desenhos para lugar nenhum.**

- Sem conta, sem telemetria, sem estatísticas de uso, sem anúncios e sem nuvem.
- Seus boards são arquivos comuns, na pasta que você escolher. Ninguém mais os vê, a não ser que você compartilhe.
- Funciona com a internet desligada.

Só um recurso, opcional, usa a rede: a aba **Web** do painel de ícones. Quando você busca ali, as palavras digitadas vão para o serviço público [Iconify](https://iconify.design), e os ícones vêm de lá. Se você nunca buscar ali, o ThinkDraw não faz nenhum acesso à rede. Os testes automáticos vigiam a rede e falham se isso mudar.

## O que dá para fazer

**Desenhar e ligar**
- 30 formas para fluxogramas e arquitetura, desenho livre, texto e imagens.
- Os conectores seguem as formas, desviam de obstáculos e mantêm separadas as setas vizinhas.
- O **+** ao lado de uma forma cria a próxima já ligada. O botão junto dele deixa escolher qual forma.
- Três acabamentos para o mesmo desenho: rascunho, caneta e técnico.

**Escrever um diagrama em vez de desenhar**
- `Cliente -> API: HTTPS` vira duas caixas ligadas e já organizadas. Fluxogramas Mermaid também funcionam.

**Organizar muitos boards**
- Coleções, favoritos, busca pelo nome ou pelos textos dos desenhos, e camadas e páginas em cada board.
- Os **portais** mostram um board dentro do outro e levam até ele. O **mapa** mostra como todos se conectam.

**Deixar do seu jeito**
- A interface toda em **português ou inglês**. Troque quando quiser, sem reiniciar.
- Uma biblioteca só sua de ícones, mais uma busca nas coleções abertas do [Iconify](https://iconify.design).
- Qualquer fonte instalada no computador, ou arquivos de fonte que você trouxer.
- Todos os atalhos podem ser trocados, num teclado que aparece na tela.
- Tamanho da interface, fontes para baixa visão e dislexia, contraste alto e paletas para daltonismo.
- Sons criados do zero pelo próprio app, cada um ajustável ou desligado.

**Levar para qualquer lugar**
- Exporta em PNG, SVG ou PDF, ou copia como imagem.

<table>
  <tr>
    <td width="50%"><img src="docs/pt/home.png" alt="Tela inicial no tema noite, com os boards em cartões"></td>
    <td width="50%"><img src="docs/pt/mapa.png" alt="Mapa com linhas entre boards conectados"></td>
  </tr>
  <tr>
    <td align="center">Seus boards, no tema noite</td>
    <td align="center">O mapa de conexões</td>
  </tr>
</table>

## Instalar

Pegue o arquivo do seu sistema na [versão mais recente](https://github.com/HugoBorges1/thinkdraw/releases/latest). Todos são de 64 bits (x64).

| Sistema | Arquivo |
| --- | --- |
| Windows 10 ou mais novo | `ThinkDraw-Setup-<versão>.exe`, ou `ThinkDraw-Portable-<versão>.exe` para usar sem instalar |
| Ubuntu, Debian, Linux Mint, Pop!_OS | `ThinkDraw-<versão>-amd64.deb` |
| Fedora, openSUSE | `ThinkDraw-<versão>-x86_64.rpm` |
| Qualquer outra distribuição | `ThinkDraw-<versão>-x86_64.AppImage` ou `ThinkDraw-<versão>-x64.tar.gz` |

**Windows.** O instalador não tem assinatura digital, então o SmartScreen pode mostrar um aviso. Clique em *Mais informações* e depois em *Executar assim mesmo*.

**Ubuntu, Debian e derivados**

```bash
sudo apt install ./ThinkDraw-*-amd64.deb
```

**Fedora**

```bash
sudo dnf install ./ThinkDraw-*-x86_64.rpm
```

**AppImage**

```bash
chmod +x ThinkDraw-*-x86_64.AppImage
./ThinkDraw-*-x86_64.AppImage
```

> [!IMPORTANT]
> No Ubuntu 24.04 ou mais novo, prefira o `.deb`. O Ubuntu impede que AppImages usem o recurso do sistema de que a área isolada (sandbox) do Chromium depende, então o AppImage abre sem essa camada de proteção. O `.deb` instala a permissão necessária e mantém a área isolada ligada.

Para conferir o que você baixou, compare com o `SHA256SUMS.txt` da mesma versão:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt
```

**Testado em** Windows 11 e Ubuntu 26.04 (pelo WSL) com todos os testes. Os pacotes também foram instalados e abertos em imagens mínimas do Ubuntu 24.04, Debian 13, Fedora 45 e Arch. Ainda sem teste: Windows 10, openSUSE e ambientes Linux de verdade, como GNOME e KDE. Se usar um deles, [conte como foi](https://github.com/HugoBorges1/thinkdraw/issues).

## Primeiros passos

1. Abra o app e escolha **Fazer o tutorial**. Leva dois minutos e acontece num board de verdade.
2. Aperte <kbd>R</kbd> e arraste para desenhar uma caixa. <kbd>Enter</kbd> escreve nela.
3. Aponte para um dos círculos em volta da caixa e clique no **+**.

| Tecla | Faz |
| --- | --- |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Busca comandos, boards e textos |
| <kbd>F1</kbd> | Ajuda, com o significado de cada símbolo |
| <kbd>?</kbd> | Mostra e troca todos os atalhos |
| <kbd>Ctrl</kbd>+<kbd>M</kbd> | Diagrama por texto |
| <kbd>Ctrl</kbd>+<kbd>E</kbd> | Exporta |

## Seus arquivos

- Cada board é um arquivo `.thinkdraw` (JSON legível) na pasta `ThinkDraw`, dentro de Documentos. Dá para escolher outra pasta nas configurações. As coleções são subpastas. Copiar a pasta já é um backup completo.
- As preferências ficam na pasta de configurações do app: `%APPDATA%\ThinkDraw` no Windows e `~/.config/ThinkDraw` no Linux.

## Como funciona

O ThinkDraw é um app Electron escrito em TypeScript. A interface usa React e zustand. O motor do quadro foi escrito para este projeto, sem nenhum framework de desenho por baixo.

```mermaid
flowchart LR
  UI[Interface<br>React] --> Store[Estado e histórico<br>zustand]
  Store --> Scene[Cena<br>rotas, limites, cliques]
  Scene --> List[Lista de desenho]
  List --> Canvas[Canvas 2D]
  List --> SVG[SVG]
  SVG --> PDF[PDF]
  Store -->|IPC tipado| Main[Processo principal<br>arquivos, janelas, área de transferência]
  Main --> Disk[(Pasta de boards)]
```

**Uma lista de desenho, três saídas.** Cada elemento vira uma lista curta de instruções (`src/core/display.ts`). A tela e o SVG leem a mesma lista, e o PDF é feito a partir do SVG. Por isso, o que sai é o que você vê.

**Caminho dos conectores.** Os conectores em ângulo reto usam A\* numa grade esparsa, formada pelas bordas das formas próximas, com um custo por curva (`src/core/router.ts`). Setas que dividem o mesmo lado de uma forma são espalhadas e encaixadas para não se sobrepor.

**Arquivos que sobrevivem a acidentes.** A gravação vai para um arquivo temporário que depois substitui o original, então uma queda nunca deixa meio board. Arquivos de dados ilegíveis são guardados à parte em vez de sobrescritos, e um board que não pôde ser salvo vai para uma cópia de recuperação (`electron/library.ts`).

**Segurança.** A interface roda em área isolada, com contexto separado, sem acesso ao Node e com uma política de conteúdo rígida. O processo principal aceita só uma lista fixa de chamadas tipadas. Ele grava na pasta de boards, na pasta de configurações do app e nos lugares que você escolhe numa janela do sistema. SVGs de fora são limpos antes de entrar na sua biblioteca.

**Paletas para daltonismo.** Foram buscadas por computador com a simulação de visão de Machado (2009), procurando a maior diferença entre as duas cores mais parecidas. Os testes medem essa diferença de novo a cada execução.

**Som.** Cliques, teclas e a música de abertura são calculados a partir de ruído e de senos que se apagam (`src/sound/synth.ts`). Não há nenhum arquivo de áudio.

**Idiomas.** O texto em português no código é a chave, e `src/i18n/en.ts` tem o inglês de cada um. Um teste falha se faltar alguma tradução, e outro abre todas as telas em inglês atrás de português esquecido.

| Pasta | O que tem |
| --- | --- |
| `electron/` | Processo principal: janela, arquivos, área de transferência, busca de ícones |
| `src/core/` | Motor de desenho, sem depender da interface |
| `src/i18n/` | Idiomas da interface |
| `src/state/` | Estado do app, histórico e preferências |
| `src/sound/` | Síntese e eventos de som |
| `src/ui/` | Componentes da interface |
| `tests/` | Testes de unidade |
| `scripts/` | Auxiliares de build e testes de ponta a ponta |

Comentários e nomes no código misturam português e inglês. Alguns ainda dizem `prancheta`, o primeiro nome do projeto. Eles ficam de propósito, para que boards e configurações antigos continuem funcionando.

## Compilar do código

Você precisa do [Node.js](https://nodejs.org) 22 ou mais novo.

```bash
git clone https://github.com/HugoBorges1/thinkdraw.git
cd thinkdraw
npm install
npm start
```

| Comando | Faz |
| --- | --- |
| `npm test` | Testes de unidade |
| `npm run e2e` | Abre o app de verdade e o usa como uma pessoa faria. Num Linux sem tela, rode com `xvfb-run -a` |
| `npm run typecheck` | Confere os tipos |
| `npm run dist` | Gera os pacotes do sistema em que você está, em `release/` |

Para gerar o `.rpm`, também é preciso ter o `rpmbuild`. A fonte da interface não está no repositório porque a licença dela não permite. Sem ela tudo funciona, e a interface usa Barlow. Para acrescentar, veja [src/assets/titan-stele](src/assets/titan-stele/README.md).

## Contribuir

Toda ajuda é bem-vinda, com ou sem código. Bons lugares para começar:

- **Traduzir** a interface para outro idioma. Os textos estão num arquivo só, [src/i18n/en.ts](src/i18n/en.ts), que serve de modelo.
- **Testar** numa distribuição ou ambiente que não está na lista de testados e contar como foi.
- **Experimentar as paletas para daltonismo**, se você for daltônico. Um simulador só vai até certo ponto.
- **Relatar problemas** e sugerir ideias nas [issues](https://github.com/HugoBorges1/thinkdraw/issues). Pode ser em português ou em inglês.

Para mandar código:

1. Se a mudança for grande, abra uma issue antes, para combinarmos o rumo.
2. Faça um fork do repositório e crie um branch.
3. Rode `npm run typecheck`, `npm test` e `npm run e2e`. Acrescente um teste para o que mudou.
4. Abra um pull request dizendo o que muda para quem usa o app.

**Contribua só com trabalho seu**, ou com algo cuja licença permita. Não mande código, ícones, fontes ou outro material tirado de outro produto, nem aprendido descompilando um.

## Sobre o projeto

O ThinkDraw é gratuito, de código aberto e sem fins lucrativos. Não tem anúncios, plano pago nem [coleta de dados](#seu-trabalho-fica-no-seu-computador).

Ele foi inspirado na experiência de usar ferramentas como Excalidraw, Whimsical e draw.io, e foi escrito do zero. **Não houve engenharia reversa, descompilação nem cópia de softwares semelhantes.** O ThinkDraw não tem ligação com nenhum deles, e os nomes pertencem aos seus donos.

## Licença

O código usa a [licença MIT](LICENSE). Duas fontes ficam de fora e seguem os próprios termos:

| Fonte | Onde aparece | Termos |
| --- | --- | --- |
| [Bitsumishi](src/assets/bitsumishi/readme.txt), de Levi | A fonte de desenho "Título" | Gratuita só para projetos **não comerciais**. Tire-a antes de usar este código comercialmente |
| [Titan Stele](src/assets/titan-stele/license.txt), da xType | Textos da interface | Uso livre nos textos fixos de um app. O arquivo da fonte não pode ser redistribuído, por isso não está neste repositório |

Todas as outras bibliotecas e fontes são de código aberto. Os avisos delas vão junto com o app, em `THIRD-PARTY-LICENSES.txt`.
