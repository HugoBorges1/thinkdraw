import { adopt, askRename, followSelection, goHome, hasTarget, openFile, pickLink, pickPortal, redrawThumbs, save, saveOutside, unlink } from './boards'
import { copy, copyPng, cut, paste } from './files'
import { copyCredits, credits, saveSelection } from './icons'
import type { ShapeKind, Style } from './core/types'
import { flushSync } from 'react-dom'
import { actionOf, comboOf, registerKeys } from './keys'
import { setVision } from './core/palette'
import { startTour } from './tour'
import { calm, faceCss, prefs, setPrefs, setSound, solid, themeNow, usePrefs } from './state/prefs'
import { forgetDisplay } from './core/display'
import { isFree } from './core/layers'
import { getLang, localized, tr } from './i18n'
import { SHAPES } from './core/shapes'
import {
  align, applyStyle, cameraOf, distribute, duplicate, elements, fitView, get, group, order, redo, remove, selectAll, selected, set, tidy, toast, toggleLock,
  translateSelection, undo, ungroup, useApp, zoomAt, type Tool, addLayer, hideSelection,
} from './state/store'

export interface Action { id: string; nome: string; grupo: string; keys?: string[]; run: () => void; when?: () => boolean; hidden?: boolean; /** Também funciona na tela inicial. */ home?: boolean }

const some = () => get().selection.length > 0
const many = () => get().selection.length > 1
const tool = (t: Tool, shape?: ShapeKind) => () => set({ tool: t, editing: null, ...(shape ? { shape } : {}), ...(t === 'select' || t === 'hand' ? {} : { selection: [] }) })

let copiedStyle: Partial<Style> | null = null
function copyStyle() {
  const e = selected()[0]
  if (!e) return
  const { stroke, fill, fillStyle, width, dash, finish, opacity, font, fontSize, textColor } = e
  copiedStyle = { stroke, fill, fillStyle, width, dash, finish, opacity, font, fontSize, textColor }
  toast(tr('Estilo copiado'))
}

const setTheme = (theme: 'perola' | 'noite') => setPrefs({ theme })

/** Último ponto clicado: é de lá que o tema novo se espalha. */
let from = { x: innerWidth / 2, y: 0 }
/** Põe as preferências em vigor e acompanha as mudanças, feitas aqui ou no sistema. */
export function loadPrefs() {
  const root = document.documentElement
  const marks = () => {
    const p = prefs(), face = faceCss()
    root.toggleAttribute('data-calmo', calm()); root.toggleAttribute('data-solido', solid()); root.toggleAttribute('data-parado', !p.mist)
    root.toggleAttribute('data-nomes', p.names); root.toggleAttribute('data-amplo', p.airy); root.toggleAttribute('data-contraste', p.contrast === 'alto')
    root.style.setProperty('--interface', face.ui); root.style.setProperty('--escrita', face.own)
  }
  const theme = () => {
    const next = themeNow()
    if (next === get().theme) return
    const swap = () => flushSync(() => set({ theme: next }))
    if (calm() || !document.startViewTransition) { swap(); return }
    const far = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y)), t = document.startViewTransition(swap)
    void t.ready.then(() => root.animate({ clipPath: [`circle(0 at ${from.x}px ${from.y}px)`, `circle(${far}px at ${from.x}px ${from.y}px)`] }, { duration: 380, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {})
  }
  const p = prefs()
  setVision(p.vision)
  set((s) => ({ theme: themeNow(), grid: p.grid, snap: p.snap, style: { ...s.style, finish: p.finish }, drawer: localStorage.getItem('prancheta.formas') === '0' ? null : 'formas' }))
  marks()
  usePrefs.subscribe((n, o) => {
    marks()
    if (n.theme !== o.theme) theme()
    if (n.vision !== o.vision) { setVision(n.vision); set((s) => ({ fontTick: s.fontTick + 1 })); redrawThumbs() }
    if (n.lang !== o.lang) { forgetDisplay(); set((s) => ({ fontTick: s.fontTick + 1 })) }
    if (n.grid !== o.grid || n.snap !== o.snap) set({ grid: n.grid, snap: n.snap })
    if (n.finish !== o.finish) set((s) => ({ style: { ...s.style, finish: n.finish } }))
  })
  for (const q of ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)']) matchMedia(q).addEventListener('change', () => { marks(); theme() })
  addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY } }, true)
  useApp.subscribe((s, o) => { if (s.drawer !== o.drawer) localStorage.setItem('prancheta.formas', s.drawer ? '1' : '0') })
}

const shapeKeys: Partial<Record<ShapeKind, string>> = { rect: 'R', rounded: 'U', ellipse: 'O', diamond: 'D', note: 'N', boundary: 'F', database: 'B' }

export const ACTIONS: Action[] = [
  { id: 'inicio', nome: 'Meus boards', grupo: 'Boards', keys: ['Ctrl+H'], run: () => void goHome() },
  { id: 'novo', nome: 'Novo board…', grupo: 'Boards', keys: ['Ctrl+N'], run: () => set({ dialog: 'novo' }), home: true },
  { id: 'renomear', nome: 'Renomear board…', grupo: 'Boards', run: () => askRename(get().doc.id, get().doc.name), when: () => get().doc.library },
  { id: 'mapa', nome: 'Mapa de conexões', grupo: 'Boards', run: () => void goHome().then(() => { if (get().view === 'home') set((s) => ({ home: { ...s.home, tab: 'mapa' } })) }), home: true },
  { id: 'portal', nome: 'Colocar portal para outro board…', grupo: 'Boards', keys: ['Shift+B'], run: pickPortal },
  { id: 'ligar', nome: 'Ligar a um board…', grupo: 'Boards', keys: ['Shift+L'], run: pickLink, when: () => selected().some((e) => e.type !== 'board') },
  { id: 'desligar', nome: 'Tirar a ligação', grupo: 'Boards', run: unlink, when: () => selected().some((e) => e.goto) },
  { id: 'seguir', nome: 'Abrir o board ligado', grupo: 'Boards', keys: ['Ctrl+Enter'], run: followSelection, when: hasTarget },
  { id: 'guardar', nome: 'Guardar nos meus boards', grupo: 'Boards', run: () => void adopt(), when: () => !get().doc.library },
  { id: 'abrir', nome: 'Abrir arquivo…', grupo: 'Arquivo', keys: ['Ctrl+O'], run: () => void openFile(), home: true },
  { id: 'salvar', nome: 'Salvar', grupo: 'Arquivo', keys: ['Ctrl+S'], run: () => void save() },
  { id: 'salvar-como', nome: 'Salvar uma cópia em…', grupo: 'Arquivo', keys: ['Ctrl+Shift+S'], run: () => void saveOutside(true) },
  { id: 'exportar', nome: 'Exportar PNG, SVG ou PDF…', grupo: 'Arquivo', keys: ['Ctrl+E'], run: () => set({ dialog: 'exportar' }) },

  { id: 'selecionar', nome: 'Selecionar', grupo: 'Ferramentas', keys: ['V', '1'], run: tool('select') },
  { id: 'mover-tela', nome: 'Mover a folha', grupo: 'Ferramentas', keys: ['H'], run: tool('hand') },
  { id: 'seta', nome: 'Conector (seta)', grupo: 'Ferramentas', keys: ['A'], run: tool('link') },
  { id: 'linha', nome: 'Linha', grupo: 'Ferramentas', keys: ['L'], run: tool('line') },
  { id: 'lapis', nome: 'Lápis', grupo: 'Ferramentas', keys: ['P'], run: tool('draw') },
  { id: 'texto', nome: 'Texto', grupo: 'Ferramentas', keys: ['T'], run: tool('text') },
  { id: 'borracha', nome: 'Borracha', grupo: 'Ferramentas', keys: ['E'], run: tool('eraser') },
  ...(Object.keys(SHAPES) as ShapeKind[]).map((k): Action => ({ id: `forma-${k}`, get nome() { return SHAPES[k].nome }, grupo: 'Formas', keys: shapeKeys[k] ? [shapeKeys[k]] : undefined, run: tool('shape', k) })),

  { id: 'diagrama', nome: 'Diagrama por texto…', grupo: 'Inserir', keys: ['Ctrl+M'], run: () => set({ dialog: 'texto' }) },

  { id: 'modelo', nome: 'Inserir modelo…', grupo: 'Inserir', run: () => set({ dialog: 'modelo' }) },
  { id: 'icones', nome: 'Meus ícones', grupo: 'Inserir', keys: ['I'], run: () => set((s) => ({ drawer: s.drawer === 'icones' ? null : 'icones' })) },
  { id: 'guardar-selecao', nome: 'Guardar seleção na biblioteca…', grupo: 'Inserir', run: saveSelection, when: some },
  { id: 'creditos', nome: 'Copiar créditos dos ícones', grupo: 'Inserir', run: () => void copyCredits(), when: () => credits().length > 0 },

  { id: 'desfazer', nome: 'Desfazer', grupo: 'Editar', keys: ['Ctrl+Z'], run: undo, when: () => get().past.length > 0 },
  { id: 'refazer', nome: 'Refazer', grupo: 'Editar', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], run: redo, when: () => get().future.length > 0 },
  { id: 'recortar', nome: 'Recortar', grupo: 'Editar', keys: ['Ctrl+X'], run: () => void cut(), when: some },
  { id: 'copiar', nome: 'Copiar', grupo: 'Editar', keys: ['Ctrl+C'], run: () => void copy(), when: some },
  { id: 'colar', nome: 'Colar', grupo: 'Editar', keys: ['Ctrl+V'], run: () => void paste() },
  { id: 'duplicar', nome: 'Duplicar', grupo: 'Editar', keys: ['Ctrl+D'], run: () => duplicate(), when: some },
  { id: 'copiar-png', nome: 'Copiar como imagem', grupo: 'Editar', keys: ['Ctrl+Shift+C'], run: () => void copyPng(), when: () => elements().length > 0 },
  { id: 'copiar-estilo', nome: 'Copiar estilo', grupo: 'Editar', keys: ['Ctrl+Alt+C'], run: copyStyle, when: some },
  { id: 'colar-estilo', nome: 'Colar estilo', grupo: 'Editar', keys: ['Ctrl+Alt+V'], run: () => copiedStyle && applyStyle(copiedStyle), when: () => some() && !!copiedStyle },
  { id: 'tudo', nome: 'Selecionar tudo', grupo: 'Editar', keys: ['Ctrl+A'], run: selectAll },
  { id: 'apagar', nome: 'Apagar', grupo: 'Editar', keys: ['Delete', 'Backspace'], run: () => remove(get().selection), when: some },
  { id: 'editar-texto', nome: 'Editar texto', grupo: 'Editar', keys: ['Enter', 'F2'], run: () => { const [e] = selected(); if (e && 'text' in e && e.type !== 'board' && isFree(e)) set({ editing: e.id }) }, when: () => get().selection.length === 1 },

  { id: 'agrupar', nome: 'Agrupar', grupo: 'Organizar', keys: ['Ctrl+G'], run: group, when: many },
  { id: 'desagrupar', nome: 'Desagrupar', grupo: 'Organizar', keys: ['Ctrl+Shift+G'], run: ungroup, when: () => selected().some((e) => e.group) },
  { id: 'camadas', nome: 'Camadas', grupo: 'Organizar', keys: ['C'], run: () => set((s) => ({ drawer: s.drawer === 'camadas' ? null : 'camadas' })) },
  { id: 'camada-nova', nome: 'Nova camada', grupo: 'Organizar', keys: ['Ctrl+Shift+N'], run: () => { addLayer(); set({ drawer: 'camadas' }) } },
  { id: 'ocultar', nome: 'Ocultar seleção', grupo: 'Organizar', run: hideSelection, when: some },
  { id: 'bloquear', nome: 'Bloquear ou desbloquear', grupo: 'Organizar', keys: ['Ctrl+L'], run: toggleLock, when: some },
  { id: 'frente', nome: 'Trazer para a frente', grupo: 'Organizar', keys: ['Ctrl+Shift+]', 'Ctrl+Shift+}'], run: () => order('front'), when: some },
  { id: 'avancar', nome: 'Avançar uma camada', grupo: 'Organizar', keys: ['Ctrl+]'], run: () => order('up'), when: some },
  { id: 'recuar', nome: 'Recuar uma camada', grupo: 'Organizar', keys: ['Ctrl+['], run: () => order('down'), when: some },
  { id: 'fundo', nome: 'Enviar para o fundo', grupo: 'Organizar', keys: ['Ctrl+Shift+[', 'Ctrl+Shift+{'], run: () => order('back'), when: some },
  { id: 'organizar-lr', nome: 'Organizar da esquerda para a direita', grupo: 'Organizar', keys: ['Ctrl+Shift+L'], run: () => tidy('LR') },
  { id: 'organizar-tb', nome: 'Organizar de cima para baixo', grupo: 'Organizar', run: () => tidy('TB') },
  { id: 'al-esq', nome: 'Alinhar à esquerda', grupo: 'Organizar', run: () => align('left'), when: many },
  { id: 'al-cx', nome: 'Centralizar na horizontal', grupo: 'Organizar', run: () => align('cx'), when: many },
  { id: 'al-dir', nome: 'Alinhar à direita', grupo: 'Organizar', run: () => align('right'), when: many },
  { id: 'al-topo', nome: 'Alinhar ao topo', grupo: 'Organizar', run: () => align('top'), when: many },
  { id: 'al-cy', nome: 'Centralizar na vertical', grupo: 'Organizar', run: () => align('cy'), when: many },
  { id: 'al-base', nome: 'Alinhar à base', grupo: 'Organizar', run: () => align('bottom'), when: many },
  { id: 'dist-x', nome: 'Distribuir na horizontal', grupo: 'Organizar', run: () => distribute('x'), when: () => get().selection.length > 2 },
  { id: 'dist-y', nome: 'Distribuir na vertical', grupo: 'Organizar', run: () => distribute('y'), when: () => get().selection.length > 2 },

  { id: 'ver-tudo', nome: 'Ver o desenho inteiro', grupo: 'Exibir', keys: ['Shift+1'], run: () => fitView() },
  { id: 'ver-selecao', nome: 'Aproximar da seleção', grupo: 'Exibir', keys: ['Shift+2'], run: () => fitView(selected(), 2), when: some },
  { id: 'zoom-100', nome: 'Zoom em 100%', grupo: 'Exibir', keys: ['Ctrl+0'], run: () => zoomAt(1) },
  { id: 'zoom-mais', nome: 'Aproximar', grupo: 'Exibir', keys: ['Ctrl+=', 'Ctrl++', 'Ctrl+Shift++'], run: () => zoomAt(cameraOf(get()).z * 1.25) },
  { id: 'zoom-menos', nome: 'Afastar', grupo: 'Exibir', keys: ['Ctrl+-'], run: () => zoomAt(cameraOf(get()).z / 1.25) },
  { id: 'malha', nome: 'Mostrar ou ocultar a malha', grupo: 'Exibir', keys: ['Shift+G'], run: () => setPrefs({ grid: !prefs().grid }) },
  { id: 'encaixe', nome: 'Ligar ou desligar o encaixe', grupo: 'Exibir', keys: ['Shift+S'], run: () => { setPrefs({ snap: !prefs().snap }); toast(get().snap ? tr('Encaixe ligado') : tr('Encaixe desligado')) } },
  { id: 'biblioteca', nome: 'Mostrar ou ocultar as formas', grupo: 'Exibir', keys: ['S'], run: () => set((s) => ({ drawer: s.drawer === 'formas' ? null : 'formas' })) },
  { id: 'tema', nome: 'Alternar entre pérola e noite', grupo: 'Exibir', keys: ['Shift+D'], run: () => setTheme(get().theme === 'perola' ? 'noite' : 'perola'), home: true },
  { id: 'comandos', nome: 'Buscar comandos e textos', grupo: 'Ajuda', keys: ['Ctrl+K', 'Ctrl+F'], run: () => set({ dialog: 'comandos' }), hidden: true, home: true },
  { id: 'ajustes', nome: 'Configurações…', grupo: 'Ajuda', keys: ['Ctrl+,'], run: () => set({ dialog: 'ajustes' }), home: true },
  { id: 'sons', nome: 'Ligar ou desligar os sons', grupo: 'Ajuda', keys: ['Shift+M'], run: () => { setSound({ on: !prefs().sound.on }); toast(prefs().sound.on ? tr('Sons ligados') : tr('Sons desligados')) }, home: true },
  // O nome aparece no idioma para o qual se vai: quem caiu no errado precisa reconhecê-lo.
  { id: 'idioma', nome: 'Mudar para o inglês', grupo: 'Ajuda', run: () => setPrefs({ lang: getLang() === 'pt' ? 'en' : 'pt' }), home: true },
  { id: 'tutorial', nome: 'Tutorial guiado', grupo: 'Ajuda', run: () => void startTour(), home: true },
  { id: 'ajuda', nome: 'Central de ajuda', grupo: 'Ajuda', keys: ['F1'], run: () => set({ dialog: 'ajuda' }), home: true },
  { id: 'atalhos', nome: 'Atalhos do teclado…', grupo: 'Ajuda', keys: ['?', 'Shift+?'], run: () => set({ dialog: 'ajustes', tab: 'atalhos' }), home: true },
]
localized(ACTIONS, 'nome')
export const act = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<string, Action>
export const canRun = (a: Action) => (get().view === 'board' || !!a.home) && (!a.when || a.when())

registerKeys(ACTIONS)
export function handleKey(e: KeyboardEvent): boolean {
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const arrow = arrows[e.key]
  if (arrow && !e.ctrlKey && !e.altKey) {
    if (!some() || get().view === 'home') return false
    const step = e.shiftKey ? 10 : 1
    translateSelection(arrow[0] * step, arrow[1] * step)
    return true
  }
  const combo = comboOf(e), a = combo ? act[actionOf(combo) ?? ''] : undefined
  if (!a) return false
  if (e.repeat && !/^(desfazer|refazer|zoom|avancar|recuar)/.test(a.id)) return true
  if (canRun(a)) a.run()
  return true
}
