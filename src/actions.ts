import { copy, copyPng, cut, newFile, openFile, paste, saveFile } from './files'
import type { ShapeKind, Style } from './core/types'
import { SHAPES } from './core/shapes'
import {
  align, applyStyle, cameraOf, distribute, duplicate, elements, fitView, get, group, order, redo, remove, selectAll, selected, set, tidy, toast, toggleLock,
  translateSelection, undo, ungroup, useApp, zoomAt, type Tool,
} from './state/store'

export interface Action { id: string; nome: string; grupo: string; keys?: string[]; run: () => void; when?: () => boolean; hidden?: boolean }

const some = () => get().selection.length > 0
const many = () => get().selection.length > 1
const tool = (t: Tool, shape?: ShapeKind) => () => set({ tool: t, editing: null, ...(shape ? { shape } : {}), ...(t === 'select' || t === 'hand' ? {} : { selection: [] }) })

let copiedStyle: Partial<Style> | null = null
function copyStyle() {
  const e = selected()[0]
  if (!e) return
  const { stroke, fill, fillStyle, width, dash, finish, opacity, font, fontSize, textColor } = e
  copiedStyle = { stroke, fill, fillStyle, width, dash, finish, opacity, font, fontSize, textColor }
  toast('Estilo copiado')
}

const LAST = 'prancheta.tema'
export function setTheme(theme: 'papel' | 'planta') { set({ theme }); localStorage.setItem(LAST, theme) }
export function loadPrefs() {
  const t = localStorage.getItem(LAST)
  set({
    theme: t === 'planta' || t === 'papel' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'planta' : 'papel',
    grid: localStorage.getItem('prancheta.malha') !== '0', snap: localStorage.getItem('prancheta.encaixe') !== '0', library: localStorage.getItem('prancheta.formas') !== '0',
  })
  useApp.subscribe((s, p) => {
    if (s.grid !== p.grid) localStorage.setItem('prancheta.malha', s.grid ? '1' : '0')
    if (s.snap !== p.snap) localStorage.setItem('prancheta.encaixe', s.snap ? '1' : '0')
    if (s.library !== p.library) localStorage.setItem('prancheta.formas', s.library ? '1' : '0')
  })
}

const shapeKeys: Partial<Record<ShapeKind, string>> = { rect: 'R', rounded: 'U', ellipse: 'O', diamond: 'D', note: 'N', boundary: 'F', database: 'B' }

export const ACTIONS: Action[] = [
  { id: 'novo', nome: 'Novo desenho', grupo: 'Arquivo', keys: ['Ctrl+N'], run: () => void newFile() },
  { id: 'abrir', nome: 'Abrir…', grupo: 'Arquivo', keys: ['Ctrl+O'], run: () => void openFile() },
  { id: 'salvar', nome: 'Salvar', grupo: 'Arquivo', keys: ['Ctrl+S'], run: () => void saveFile() },
  { id: 'salvar-como', nome: 'Salvar como…', grupo: 'Arquivo', keys: ['Ctrl+Shift+S'], run: () => void saveFile(true) },
  { id: 'exportar', nome: 'Exportar PNG, SVG ou PDF…', grupo: 'Arquivo', keys: ['Ctrl+E'], run: () => set({ dialog: 'exportar' }) },

  { id: 'selecionar', nome: 'Selecionar', grupo: 'Ferramentas', keys: ['V', '1'], run: tool('select') },
  { id: 'mover-tela', nome: 'Mover a tela', grupo: 'Ferramentas', keys: ['H'], run: tool('hand') },
  { id: 'seta', nome: 'Conector', grupo: 'Ferramentas', keys: ['A'], run: tool('link') },
  { id: 'linha', nome: 'Linha', grupo: 'Ferramentas', keys: ['L'], run: tool('line') },
  { id: 'lapis', nome: 'Desenho livre', grupo: 'Ferramentas', keys: ['P'], run: tool('draw') },
  { id: 'texto', nome: 'Texto', grupo: 'Ferramentas', keys: ['T'], run: tool('text') },
  { id: 'borracha', nome: 'Borracha', grupo: 'Ferramentas', keys: ['E'], run: tool('eraser') },
  ...(Object.keys(SHAPES) as ShapeKind[]).map((k): Action => ({ id: `forma-${k}`, nome: SHAPES[k].nome, grupo: 'Formas', keys: shapeKeys[k] ? [shapeKeys[k]] : undefined, run: tool('shape', k) })),

  { id: 'diagrama', nome: 'Diagrama por texto…', grupo: 'Inserir', keys: ['Ctrl+M'], run: () => set({ dialog: 'texto' }) },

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
  { id: 'editar-texto', nome: 'Editar texto', grupo: 'Editar', keys: ['Enter', 'F2'], run: () => { const [e] = selected(); if (e && 'text' in e && !e.locked) set({ editing: e.id }) }, when: () => get().selection.length === 1 },

  { id: 'agrupar', nome: 'Agrupar', grupo: 'Organizar', keys: ['Ctrl+G'], run: group, when: many },
  { id: 'desagrupar', nome: 'Desagrupar', grupo: 'Organizar', keys: ['Ctrl+Shift+G'], run: ungroup, when: () => selected().some((e) => e.group) },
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
  { id: 'malha', nome: 'Mostrar ou ocultar a malha', grupo: 'Exibir', keys: ['Shift+G'], run: () => set((s) => ({ grid: !s.grid })) },
  { id: 'encaixe', nome: 'Ligar ou desligar o encaixe', grupo: 'Exibir', keys: ['Shift+S'], run: () => { set((s) => ({ snap: !s.snap })); toast(get().snap ? 'Encaixe ligado' : 'Encaixe desligado') } },
  { id: 'biblioteca', nome: 'Mostrar ou ocultar as formas', grupo: 'Exibir', keys: ['S'], run: () => set((s) => ({ library: !s.library })) },
  { id: 'tema', nome: 'Alternar entre papel e planta azul', grupo: 'Exibir', keys: ['Shift+D'], run: () => setTheme(get().theme === 'papel' ? 'planta' : 'papel') },
  { id: 'comandos', nome: 'Buscar comandos e textos', grupo: 'Ajuda', keys: ['Ctrl+K', 'Ctrl+F'], run: () => set({ dialog: 'comandos' }), hidden: true },
  { id: 'atalhos', nome: 'Atalhos do teclado', grupo: 'Ajuda', keys: ['F1', '?', 'Shift+?'], run: () => set({ dialog: 'atalhos' }) },
]
export const act = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<string, Action>
export const canRun = (a: Action) => !a.when || a.when()

const byKey = new Map(ACTIONS.flatMap((a) => (a.keys ?? []).map((k) => [k, a] as const)))

export function handleKey(e: KeyboardEvent): boolean {
  const mods = (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '')
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const arrow = arrows[e.key]
  if (arrow && !e.ctrlKey && !e.altKey) {
    if (!some()) return false
    const step = e.shiftKey ? 10 : 1
    translateSelection(arrow[0] * step, arrow[1] * step)
    return true
  }
  const digit = /^Digit(\d)$/.exec(e.code)?.[1]
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key
  const a = byKey.get(mods + key) ?? (digit ? byKey.get(mods + digit) : undefined)
  if (!a) return false
  if (e.repeat && !/^(desfazer|refazer|zoom|avancar|recuar)/.test(a.id)) return true
  if (canRun(a)) a.run()
  return true
}

