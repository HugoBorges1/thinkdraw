import { Eraser, Eye, Folder, Hand, Layers, Link2, Lock, MousePointer2, Pencil, Redo2, Shapes, Slash, Smile, Star, Type, Undo2, Waypoints, Workflow } from 'lucide-react'
import type { ReactNode } from 'react'
import { localized } from '../i18n'

/** Duas caixas unidas por uma seta: é o único símbolo de conector do app. A seta ↗ fica só para "abrir outro board". */
const ConnectorIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="2" y="3" width="8" height="7" rx="1.5" /><rect x="14" y="14" width="8" height="7" rx="1.5" /><path d="M10 6.500H16.500A1.500 1.500 0 0 1 18 8V13.500M15.500 11L18 13.500L20.500 11" />
  </svg>
)

export interface Sign { icon: ReactNode; nome: string; sobre: string; /** Ação que ele dispara: dá o atalho. */ acao?: string }

/**
 * Vocabulário de símbolos. A barra, as dicas e a central de ajuda leem daqui:
 * um símbolo tem sempre o mesmo nome e a mesma explicação.
 */
export const PANELS: Sign[] = [
  { acao: 'biblioteca', icon: <Shapes size={18} />, nome: 'Formas', sobre: 'Caixas, setas de fluxo e peças de arquitetura para levar até a folha.' },
  { acao: 'icones', icon: <Smile size={18} />, nome: 'Ícones', sobre: 'Os seus ícones e a busca de novos na web.' },
  { acao: 'camadas', icon: <Layers size={18} />, nome: 'Camadas', sobre: 'Separa o desenho em folhas transparentes: oculte, bloqueie e reordene.' },
  { acao: 'diagrama', icon: <Workflow size={18} />, nome: 'Por texto', sobre: 'Escreva quem se liga a quem e receba o diagrama pronto.' },
]
export const TOOLS_SIGNS = {
  select: { acao: 'selecionar', icon: <MousePointer2 size={18} />, nome: 'Selecionar', sobre: 'Clique para escolher, arraste para mover.' },
  hand: { acao: 'mover-tela', icon: <Hand size={18} />, nome: 'Mover', sobre: 'Arrasta a folha. Segurar Espaço faz o mesmo em qualquer ferramenta.' },
  shape: { icon: <Shapes size={18} />, nome: 'Forma', sobre: 'Arraste na folha para criar. Escolha outra no painel Formas.' },
  link: { acao: 'seta', icon: <ConnectorIcon />, nome: 'Conector', sobre: 'Liga duas formas e acompanha quando elas se movem.' },
  line: { acao: 'linha', icon: <Slash size={18} />, nome: 'Linha', sobre: 'Traço reto e solto, sem ponta.' },
  draw: { acao: 'lapis', icon: <Pencil size={18} />, nome: 'Lápis', sobre: 'Desenho à mão livre.' },
  text: { acao: 'texto', icon: <Type size={18} />, nome: 'Texto', sobre: 'Clique onde quer escrever.' },
  eraser: { acao: 'borracha', icon: <Eraser size={18} />, nome: 'Borracha', sobre: 'Passe por cima do que quer apagar.' },
} satisfies Record<string, Sign>
export const HISTORY = { undo: { acao: 'desfazer', icon: <Undo2 size={18} />, nome: 'Desfazer', sobre: 'Volta a última mudança.' }, redo: { acao: 'refazer', icon: <Redo2 size={18} />, nome: 'Refazer', sobre: 'Repõe o que foi desfeito.' } } satisfies Record<string, Sign>

const dot = (body: ReactNode) => <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{body}</svg>
/** Sinais que aparecem em volta do que está selecionado na folha. */
export const ON_SHEET: Sign[] = [
  { icon: dot(<circle cx="13" cy="13" r="4.500" />), nome: 'Ponto de ligação', sobre: 'Um de cada lado da forma. Passe o mouse para ele virar os dois botões abaixo.' },
  { icon: dot(<><circle cx="13" cy="13" r="9.500" fill="currentColor" /><path d="M9 13H17M13 9V17" stroke="var(--opaco)" /></>), nome: 'Criar igual', sobre: 'Um clique cria outra forma igual, já ligada. Arrastar puxa só o conector.' },
  { icon: dot(<><circle cx="13" cy="13" r="9.500" /><rect x="8.300" y="8.700" width="5" height="5" /><circle cx="15.500" cy="15.300" r="2.800" /></>), nome: 'Escolher forma', sobre: 'Abre a caixinha para decidir qual forma nasce ligada.' },
  { icon: dot(<rect x="8.500" y="8.500" width="9" height="9" />), nome: 'Alça', sobre: 'Arraste para mudar o tamanho. Shift mantém a proporção.' },
  { icon: dot(<path d="M18.500 13A5.500 5.500 0 1 1 13 7.500M13 7.500L16 5M13 7.500L16 10" />), nome: 'Girar', sobre: 'Arraste em volta. Shift gira de 15 em 15 graus.' },
  { icon: dot(<><circle cx="13" cy="13" r="9.500" /><path d="M10 16L16 10M11.500 10H16V14.500" /></>), nome: 'Abrir outro board', sobre: 'Este elemento leva a outro board. Clique para ir até lá.' },
]
export const BOARDS_SIGNS: Sign[] = [
  { icon: <Star size={18} />, nome: 'Favorito', sobre: 'Guarda o board na aba Favoritos.' },
  { icon: <Waypoints size={18} />, nome: 'Conexões', sobre: 'Quantos boards se ligam a este. No Mapa, todos aparecem juntos.' },
  { icon: <Folder size={18} />, nome: 'Coleção', sobre: 'Uma pasta de boards. Arraste um cartão até ela.' },
  { icon: <Link2 size={18} />, nome: 'Ligar a um board', sobre: 'Faz uma forma abrir outro board quando clicada.', acao: 'ligar' },
  { icon: <Lock size={18} />, nome: 'Bloqueado', sobre: 'Não se move nem se apaga até ser desbloqueado.' },
  { icon: <Eye size={18} />, nome: 'Visível', sobre: 'Clique para ocultar. Riscado, está oculto e fica fora da exportação.' },
]
localized([...PANELS, ...Object.values(TOOLS_SIGNS), ...Object.values(HISTORY), ...ON_SHEET, ...BOARDS_SIGNS] as Sign[], 'nome', 'sobre')
