import { create } from 'zustand'
import type { BoardInfo, LibItem, LibraryState } from '../../electron/api'
import { boxBounds, isBox, Scene } from '../core/scene'
import { center, contains, corners, rectOf, union } from '../core/geometry'
import { arrange, type Flow } from '../core/layout'
import { BASE_STYLE, clone, fit, newDoc, newPage, translate, uid } from '../core/model'
import { isFree, newLayer, settle, usable } from '../core/layers'
import type { Theme } from '../core/palette'
import { som } from '../sound/engine'
import type { EventId } from '../sound/events'
import { calm } from './prefs'
import { keyOf } from '../keys'
import type { El, Head, Layer, Page, Pt, Rect, Route, ShapeKind, Style } from '../core/types'
import { mark, tr } from '../i18n'

export type Tool = 'select' | 'hand' | 'shape' | 'text' | 'link' | 'line' | 'draw' | 'eraser'
export interface Camera { x: number; y: number; z: number }
type Dialog = null | 'comandos' | 'texto' | 'exportar' | 'novo' | 'modelo' | 'ajustes' | 'ajuda'
export type SettingsTab = 'aparencia' | 'acesso' | 'quadro' | 'sons' | 'atalhos' | 'boards' | 'sobre'
export type Drawer = null | 'formas' | 'icones' | 'camadas'
/** Documento aberto. Com `library`, é um board da pasta de boards e se salva sozinho. */
export interface Current { id: string; name: string; folder: string; library: boolean; stored: boolean }
export interface Ask { title: string; label: string; value: string; ok: string; run: (value: string) => void }
export interface Pick { title: string; hint: string; without: string[]; run: (board: BoardInfo) => void }
/** Filtro da tela inicial. Coleções usam o próprio nome em `folder`. */
export interface HomeView { tab: 'todos' | 'favoritos' | 'colecao' | 'mapa'; folder: string; q: string; sort: 'modificado' | 'nome' | 'criado' }
interface Snapshot { pages: Page[]; page: string; selection: string[] }
export interface LinkStyle { route: Route; headA: Head; headB: Head }

export interface State {
  view: 'home' | 'board'
  home: HomeView
  doc: Current
  /** Boards percorridos até aqui, para voltar pelo caminho. */
  trail: { id: string; name: string }[]
  lib: LibraryState | null
  /** Nulo até a biblioteca ser lida com sucesso: gravar antes disso apagaria o que está no disco. */
  icons: LibItem[] | null
  /** Por que a pasta de boards não pôde ser lida. */
  libError: string | null
  ask: Ask | null
  pick: Pick | null
  pages: Page[]
  page: string
  selection: string[]
  past: Snapshot[]
  future: Snapshot[]
  saved: Page[]
  path: string | null
  tool: Tool
  shape: ShapeKind
  toolLock: boolean
  style: Style
  link: LinkStyle
  cameras: Record<string, Camera>
  theme: Theme
  grid: boolean
  snap: boolean
  editing: string | null
  dialog: Dialog
  drawer: Drawer
  tab: SettingsTab
  /** Passo do tutorial em andamento. */
  tour: number | null
  /** Camada em que se desenha, por página. */
  layer: Record<string, string>
  /** Lista de fontes aberta ao lado da aparência. */
  fonts: boolean
  /** Sobe quando uma fonte termina de carregar, para tudo ser medido e desenhado de novo. */
  fontTick: number
  toast: { text: string; bad?: boolean; id: number } | null
}

const doc = newDoc()
export const blankDoc = (over: Partial<Current> = {}): Current => ({ id: uid(), name: tr('Sem título'), folder: '', library: true, stored: false, ...over })
export const useApp = create<State>(() => ({
  view: 'home', home: { tab: 'todos', folder: '', q: '', sort: 'modificado' }, doc: blankDoc(), trail: [], lib: null, icons: null, libError: null, ask: null, pick: null,
  pages: doc.pages, page: doc.pages[0].id, selection: [], past: [], future: [], saved: doc.pages, path: null,
  tool: 'select', shape: 'rounded', toolLock: false, style: BASE_STYLE, link: { route: 'ortho', headA: 'none', headB: 'arrow' },
  cameras: {}, theme: 'perola', grid: true, snap: true, editing: null, dialog: null, drawer: 'formas', tab: 'aparencia', tour: null, layer: {}, fonts: false, fontTick: 0, toast: null,
}))
export const get = useApp.getState
export const set = useApp.setState

const HOME: Camera = { x: 0, y: 0, z: 1 }
export const elementsOf = (s: State): El[] => s.pages.find((p) => p.id === s.page)?.elements ?? []
export const elements = () => elementsOf(get())
const pageOf = (s: State): Page => s.pages.find((p) => p.id === s.page) ?? s.pages[0]
export const layersOf = (s: State): Layer[] => pageOf(s).layers ?? []
/** Camada em que se desenha: a escolhida ou, sem escolha, a mais alta que aceita desenho. */
export const activeLayer = (s: State): string => {
  const list = layersOf(s), id = s.layer[s.page]
  return list.some((l) => l.id === id) ? id : (list.findLast(usable) ?? list[list.length - 1])?.id ?? ''
}
export const cameraOf = (s: State) => s.cameras[s.page] ?? HOME
export const camera = () => cameraOf(get())
export const setCamera = (c: Camera) => set((s) => ({ cameras: { ...s.cameras, [s.page]: c } }))
export const selected = () => { const ids = new Set(get().selection); return elements().filter((e) => ids.has(e.id)) }
export const isDirty = (s: State) => s.pages !== s.saved

const undoTip = () => { const k = keyOf('desfazer'); return k ? tr('{tecla} desfaz.', { tecla: k }) : tr('Dá para desfazer.') }
let toastId = 0
export function toast(text: string, bad = false, sound: EventId | null = bad ? 'erro' : 'aviso') {
  const id = ++toastId
  if (sound) som(sound)
  set({ toast: { text, bad, id } })
  setTimeout(() => get().toast?.id === id && set({ toast: null }), bad ? 7000 : 2600)
}

// ---- Histórico -------------------------------------------------------------

const snap = (s: State): Snapshot => ({ pages: s.pages, page: s.page, selection: s.selection })
const LIMIT = 200
let gesture: Snapshot | null = null
let lastMerge: { key: string; at: number } | null = null

const withElements = (s: State, list: El[]) => s.pages.map((p) => (p.id === s.page ? settle({ ...p, elements: list }, activeLayer(s)) : p))

/** Altera a página atual e guarda um passo no histórico. `merge` junta ajustes repetidos num passo só. */
export function change(fn: (list: El[]) => El[], extra: Partial<State> = {}, merge?: string) {
  const s = get(), before = elementsOf(s), next = fn(before)
  if (next === before) { if (Object.keys(extra).length) set(extra); return }
  if (gesture) { set({ pages: withElements(s, next), ...extra }); return }
  const joined = merge && lastMerge?.key === merge && Date.now() - lastMerge.at < 900
  lastMerge = merge ? { key: merge, at: Date.now() } : null
  set({ pages: withElements(s, next), past: joined ? s.past : [...s.past, snap(s)].slice(-LIMIT), future: [], ...extra })
}

function changePages(fn: (pages: Page[]) => Page[], extra: Partial<State> = {}) {
  const s = get()
  lastMerge = null
  set({ pages: fn(s.pages), past: [...s.past, snap(s)].slice(-LIMIT), future: [], ...extra })
}

/** Durante um arraste, as mudanças contam como um único passo. */
export const beginGesture = () => { gesture ??= snap(get()); lastMerge = null }
export function endGesture() {
  const g = gesture
  gesture = null
  if (g && g.pages !== get().pages) set((s) => ({ past: [...s.past, g].slice(-LIMIT), future: [] }))
}
export function cancelGesture() {
  const g = gesture
  gesture = null
  if (g) set({ pages: g.pages, page: g.page, selection: g.selection })
}

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const s = get(), target = s[from][s[from].length - 1]
  if (!target || gesture) return
  lastMerge = null
  set({ ...target, [from]: s[from].slice(0, -1), [to]: [...s[to], snap(s)], editing: null } as Partial<State>)
}
export const undo = () => { if (get().past.length && !gesture) som('desfazer'); travel('past', 'future') }
export const redo = () => { if (get().future.length && !gesture) som('refazer'); travel('future', 'past') }

// ---- Seleção ---------------------------------------------------------------

export function withGroups(ids: string[], list = elements()): string[] {
  const groups = new Set(list.filter((e) => e.group && ids.includes(e.id)).map((e) => e.group))
  return groups.size ? list.filter((e) => ids.includes(e.id) || (e.group && groups.has(e.group))).map((e) => e.id) : ids
}
export const select = (ids: string[]) => set({ selection: ids })
export const selectAll = () => set({ selection: elements().filter(isFree).map((e) => e.id), tool: 'select' })

/** Tudo que acompanha um movimento: a seleção mais o conteúdo das áreas. */
export function movers(ids: string[], list = elements()): Set<string> {
  const out = new Set(ids), scene = Scene.of(list)
  for (const f of list) {
    if (!out.has(f.id) || f.type !== 'shape' || f.kind !== 'boundary') continue
    for (const e of list) if (isFree(e) && e.id !== f.id && (e.type !== 'link' || !(e.a.id && e.b.id)) && contains(f, scene.bounds(e))) out.add(e.id)
  }
  return out
}

// ---- Edição ----------------------------------------------------------------

/** Só os que podem ser mudados: fora os bloqueados, os ocultos e os de camadas bloqueadas. */
const free = (ids: string[]) => { const ok = new Set(elements().filter(isFree).map((e) => e.id)); return ids.filter((id) => ok.has(id)) }

export const patch = (ids: string[], fn: (e: El) => El, merge?: string) => {
  const has = new Set(ids)
  change((list) => list.map((e) => (has.has(e.id) ? fn(e) : e)), {}, merge)
}

/** Aplica um estilo à seleção e o guarda para os próximos elementos. */
export function applyStyle(p: Partial<Style>) {
  const s = get()
  set({ style: { ...s.style, ...p } })
  if (!s.selection.length) return
  const key = Object.keys(p).join()
  const reflow = 'font' in p || 'fontSize' in p
  patch(free(s.selection), (e) => {
    const next = { ...e, ...p } as El
    return reflow ? fit(next) : next
  }, 'style:' + key + s.selection.join())
}
export function applyLink(p: Partial<LinkStyle>) {
  set((s) => ({ link: { ...s.link, ...p } }))
  patch(free(get().selection), (e) => (e.type === 'link' ? { ...e, ...p, ...('route' in p ? { via: [] } : {}) } : e))
}

export function remove(ids: string[]) {
  const list = elements(), gone = new Set(free(ids))
  if (!gone.size) return
  som('apagar')
  const scene = Scene.of(list)
  change((els) => els.filter((e) => !gone.has(e.id)).map((e) => {
    if (e.type !== 'link' || !((e.a.id && gone.has(e.a.id)) || (e.b.id && gone.has(e.b.id)))) return e
    const g = scene.link(e)
    return { ...e, a: e.a.id && gone.has(e.a.id) ? { ...g.a } : e.a, b: e.b.id && gone.has(e.b.id) ? { ...g.b } : e.b }
  }), { selection: get().selection.filter((id) => !gone.has(id)), editing: null })
}

/** Garante uma camada que aceite desenho. Falso, com aviso, se todas estiverem bloqueadas ou ocultas. */
export function ensureLayer(): boolean {
  const s = get(), list = layersOf(s), now = list.find((l) => l.id === activeLayer(s))
  if (now && usable(now)) return true
  const next = list.findLast(usable)
  if (!next) { toast(tr('Todas as camadas estão bloqueadas ou ocultas. Libere uma para desenhar.'), true); return false }
  set({ layer: { ...s.layer, [s.page]: next.id } })
  toast(tr(now?.hidden ? mark('Desenhando em {nome}: a camada de antes está oculta.') : mark('Desenhando em {nome}: a camada de antes está bloqueada.'), { nome: next.name }))
  return true
}

/** Põe elementos na página, na camada em uso. Cópias feitas aqui mesmo (`stay`) continuam na camada do original. */
export function insert(list: El[], pick = true, stay = false) {
  if (!list.length || (!stay && !ensureLayer())) return
  if (!stay) list = list.map((e) => ({ ...e, layer: undefined, hidden: undefined }))
  som('criar')
  // Áreas entram atrás de tudo, para não cobrir o que já existe.
  const back = list.filter((e) => e.type === 'shape' && e.kind === 'boundary'), front = list.filter((e) => !back.includes(e))
  change((els) => [...back, ...els, ...front], pick ? { selection: list.map((e) => e.id), tool: 'select' } : {})
}

/** Elementos da seleção, com o conteúdo das áreas, prontos para copiar ou exportar. */
export function picked(): El[] {
  const list = elements(), ids = movers(get().selection)
  return Scene.of(list).extract(list.filter((e) => ids.has(e.id)))
}

export function duplicate(dx = 24, dy = 24) {
  insert(clone(picked(), dx, dy), true, true)
}

export function group() {
  const ids = get().selection
  if (ids.length < 2) return
  const g = uid()
  patch(ids, (e) => ({ ...e, group: g }))
}
export const ungroup = () => patch(get().selection, (e) => { const { group: _, ...rest } = e; return rest as El })
export function toggleLock() {
  const list = selected(), locked = !list.every((e) => e.locked)
  patch(get().selection, (e) => ({ ...e, locked }))
  toast(locked ? tr('Bloqueado. Clique com o botão direito para desbloquear.') : tr('Desbloqueado'))
}

export function order(to: 'front' | 'back' | 'up' | 'down') {
  const ids = new Set(get().selection)
  change((list) => {
    const mine = list.filter((e) => ids.has(e.id)), rest = list.filter((e) => !ids.has(e.id))
    if (to === 'front') return [...rest, ...mine]
    if (to === 'back') return [...mine, ...rest]
    const out = [...list], step = to === 'up' ? 1 : -1
    const idx = out.map((e, i) => (ids.has(e.id) ? i : -1)).filter((i) => i >= 0)
    for (const i of step > 0 ? idx.reverse() : idx) {
      const j = i + step
      if (j >= 0 && j < out.length && !ids.has(out[j].id)) [out[i], out[j]] = [out[j], out[i]]
    }
    return out
  })
}

export type AlignTo = 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom'
function moveBoxes(delta: (r: Rect, all: Rect, id: string) => Pt) {
  const boxes = selected().filter(isBox), all = union(boxes.map(boxBounds))
  const by = new Map<string, Pt>()
  for (const e of boxes) {
    const d = delta(boxBounds(e), all, e.id)
    for (const id of movers([e.id])) if (!by.has(id) || id === e.id) by.set(id, d)
  }
  const moved = new Set(by.keys())
  change((list) => list.map((e) => { const d = by.get(e.id); return d ? translate(e, d.x, d.y, moved) : e }))
}
export function align(to: AlignTo) {
  moveBoxes((r, a) => ({
    x: to === 'left' ? a.x - r.x : to === 'right' ? a.x + a.w - r.x - r.w : to === 'cx' ? center(a).x - center(r).x : 0,
    y: to === 'top' ? a.y - r.y : to === 'bottom' ? a.y + a.h - r.y - r.h : to === 'cy' ? center(a).y - center(r).y : 0,
  }))
}
export function distribute(axis: 'x' | 'y') {
  const size = axis === 'x' ? 'w' : 'h'
  const rects = selected().filter(isBox).map((e) => ({ id: e.id, ...boxBounds(e) })).sort((a, b) => a[axis] - b[axis])
  if (rects.length < 3) return
  const first = rects[0], last = rects[rects.length - 1]
  const gap = (last[axis] + last[size] - first[axis] - rects.reduce((t, r) => t + r[size], 0)) / (rects.length - 1)
  const at = new Map<string, number>()
  let p = first[axis]
  for (const r of rects) { at.set(r.id, p - r[axis]); p += r[size] + gap }
  moveBoxes((_r, _all, id) => { const d = at.get(id) ?? 0; return axis === 'x' ? { x: d, y: 0 } : { x: 0, y: d } })
}

/** Reorganiza a seleção (ou a página toda) em camadas. */
export function tidy(flow: Flow) {
  const list = elements(), ids = get().selection.length > 1 ? movers(get().selection) : new Set(list.map((e) => e.id))
  const chosen = list.filter((e) => (ids.has(e.id) || (e.type === 'link' && e.a.id && e.b.id && ids.has(e.a.id) && ids.has(e.b.id))) && isFree(e))
  if (!chosen.some((e) => e.type === 'link' && e.a.id && e.b.id)) { toast(tr('Ligue as formas com setas antes de organizar.'), true); return }
  // Cada forma pertence à menor área que a contém.
  const areas = chosen.filter((e) => e.type === 'shape' && e.kind === 'boundary').sort((a, b) => a.w * a.h - b.w * b.h)
  const groups = new Map<string, string[]>(), taken = new Set<string>()
  for (const f of areas) {
    const kids = chosen.filter((e) => e !== f && e.type !== 'link' && !taken.has(e.id) && contains(f, e)).map((e) => e.id)
    if (kids.length) { groups.set(f.id, kids); kids.forEach((k) => taken.add(k)) }
  }
  const linked = new Set(chosen.flatMap((e) => (e.type === 'link' ? [e.a.id, e.b.id] : [])))
  const loose = new Set(chosen.filter((e) => e.type !== 'link' && !linked.has(e.id) && !groups.has(e.id) && !taken.has(e.id)).map((e) => e.id))
  const out = new Map(arrange(chosen.filter((e) => !loose.has(e.id)), flow, groups).map((e) => [e.id, e]))
  change((els) => els.map((e) => out.get(e.id) ?? e))
}

// ---- Camadas ---------------------------------------------------------------

function dropLost() {
  const ok = new Set(elements().filter((e) => !e.off && !e.held).map((e) => e.id))
  set((s) => ({ selection: s.selection.filter((id) => ok.has(id)) }))
}
/** Muda as camadas da página (e, se preciso, os elementos). O que ficou fora de alcance sai da seleção. */
function changeLayers(fn: (layers: Layer[]) => Layer[], list?: (els: El[]) => El[], extra: Partial<State> = {}) {
  const active = activeLayer(get())
  changePages((pages) => pages.map((p) => (p.id === get().page ? settle({ ...p, layers: fn(p.layers ?? []), elements: list ? list(p.elements) : p.elements }, active) : p)), { editing: null, ...extra })
  dropLost()
}
export const pickLayer = (id: string) => set((s) => ({ layer: { ...s.layer, [s.page]: id } }))
export function addLayer() {
  const s = get(), list = layersOf(s), used = new Set(list.map((l) => l.name)), at = list.findIndex((l) => l.id === activeLayer(s)) + 1
  let n = list.length + 1
  const name = () => tr('Camada {n}', { n })
  while (used.has(name())) n++
  const l = newLayer(name())
  changeLayers((all) => [...all.slice(0, at), l, ...all.slice(at)], undefined, { layer: { ...s.layer, [s.page]: l.id } })
}
export const renameLayer = (id: string, name: string) => { const n = name.trim().slice(0, 80); if (n && n !== layersOf(get()).find((l) => l.id === id)?.name) changeLayers((all) => all.map((l) => (l.id === id ? { ...l, name: n } : l))) }
export const toggleLayer = (id: string, what: 'hidden' | 'locked') => changeLayers((all) => all.map((l) => (l.id === id ? { ...l, [what]: l[what] ? undefined : true } : l)))
/** `to` é a posição final, contada do fundo para a frente. */
export function moveLayer(id: string, to: number) {
  const list = layersOf(get()), from = list.findIndex((l) => l.id === id), at = Math.max(0, Math.min(list.length - 1, to))
  if (from >= 0 && from !== at) changeLayers((all) => { const l = all[from], rest = all.filter((x) => x !== l); return [...rest.slice(0, at), l, ...rest.slice(at)] })
}
export function removeLayer(id: string) {
  const s = get(), l = layersOf(s).find((x) => x.id === id)
  if (!l || layersOf(s).length < 2) return
  const list = elements(), scene = Scene.of(list), rest = scene.extract(list.filter((e) => e.layer !== id)), n = list.length - rest.length
  changeLayers((all) => all.filter((x) => x.id !== id), () => rest)
  toast(n ? `${tr(n === 1 ? mark('{nome} apagada com 1 elemento.') : mark('{nome} apagada com {n} elementos.'), { nome: l.name, n })} ${undoTip()}` : tr('{nome} apagada', { nome: l.name }))
}
/** Leva elementos para uma camada: ao topo dela ou logo atrás de `behind`. */
export function moveToLayer(ids: string[], layer: string, behind?: string) {
  const has = new Set(ids.filter((id) => id !== behind))
  if (!has.size) return
  change((list) => {
    const mine = list.filter((e) => has.has(e.id)).map((e) => ({ ...e, layer })), rest = list.filter((e) => !has.has(e.id)), at = behind ? rest.findIndex((e) => e.id === behind) : -1
    return at < 0 ? [...rest, ...mine] : [...rest.slice(0, at), ...mine, ...rest.slice(at)]
  })
  dropLost()
}
export function toggleElement(id: string, what: 'hidden' | 'locked') {
  change((list) => list.map((e) => (e.id === id ? { ...e, [what]: e[what] ? undefined : true } : e)))
  dropLost()
}
export function hideSelection() {
  const ids = new Set(get().selection)
  change((list) => list.map((e) => (ids.has(e.id) ? { ...e, hidden: true } : e)))
  dropLost()
  toast(tr('Oculto. Para mostrar de novo, use o painel Camadas.'))
}

// ---- Páginas ---------------------------------------------------------------

export function addPage(name?: string, list: El[] = []) {
  const p = newPage(name ?? tr('Página {n}', { n: get().pages.length + 1 }), list)
  changePages((pages) => [...pages, p], { page: p.id, selection: [], editing: null })
}
export function removePage(id: string) {
  const s = get()
  if (s.pages.length < 2) return
  const i = s.pages.findIndex((p) => p.id === id), rest = s.pages.filter((p) => p.id !== id)
  changePages(() => rest, { page: s.page === id ? rest[Math.max(0, i - 1)].id : s.page, selection: [], editing: null })
  toast(`${tr('Página apagada.')} ${undoTip()}`)
}
export const renamePage = (id: string, name: string) => changePages((l) => l.map((p) => (p.id === id ? { ...p, name } : p)))
export function duplicatePage(id: string) {
  const s = get(), i = s.pages.findIndex((p) => p.id === id), src = s.pages[i]
  const p = newPage(`${src.name} ${tr('(cópia)')}`, clone(src.elements), src.layers)
  changePages((l) => [...l.slice(0, i + 1), p, ...l.slice(i + 1)], { page: p.id, selection: [] })
}
export function movePage(id: string, to: number) {
  changePages((l) => { const p = l.find((x) => x.id === id)!, rest = l.filter((x) => x !== p); return [...rest.slice(0, to), p, ...rest.slice(to)] })
}
export const goToPage = (id: string) => set({ page: id, selection: [], editing: null })

export function loadPages(pages: Page[], doc: Current, path: string | null = null, dirty = false) {
  gesture = null; lastMerge = null
  pages = pages.map((p) => settle(p))
  set({ pages, page: pages[0].id, saved: dirty ? [] : pages, doc, path, past: [], future: [], selection: [], editing: null, cameras: {}, layer: {}, fonts: false, tool: 'select', dialog: null, view: 'board' })
}

// ---- Câmera ----------------------------------------------------------------

export const viewport = { x: 0, y: 0, w: 800, h: 600 }
export const toWorld = (p: Pt, c = camera()): Pt => ({ x: p.x / c.z + c.x, y: p.y / c.z + c.y })
export const toScreen = (p: Pt, c = camera()): Pt => ({ x: (p.x - c.x) * c.z, y: (p.y - c.y) * c.z })
const MIN_ZOOM = 0.05, MAX_ZOOM = 12

export function zoomAt(z: number, at: Pt = { x: viewport.w / 2, y: viewport.h / 2 }) {
  const c = camera(), w = toWorld(at, c), nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
  setCamera({ z: nz, x: w.x - at.x / nz, y: w.y - at.y / nz })
}
let glide = 0
/** Leva a câmera até lá com um movimento curto. Qualquer gesto do usuário interrompe. */
function moveCamera(to: Camera) {
  cancelAnimationFrame(glide)
  const from = camera(), page = get().page
  if (calm() || document.hidden) { setCamera(to); return }
  let start = 0, last = from
  const step = (now: number) => {
    start ||= now
    if (get().page !== page || (last !== from && camera() !== last)) return
    const t = Math.min(1, (now - start) / 320), k = 1 - (1 - t) ** 3
    const z = from.z * (to.z / from.z) ** k
    // Interpola o centro da tela, para o desenho não balançar enquanto o zoom muda.
    const mid = (c: Camera) => ({ x: c.x + viewport.w / 2 / c.z, y: c.y + viewport.h / 2 / c.z }), a = mid(from), b = mid(to)
    last = t === 1 ? to : { z, x: a.x + (b.x - a.x) * k - viewport.w / 2 / z, y: a.y + (b.y - a.y) * k - viewport.h / 2 / z }
    setCamera(last)
    if (t < 1) glide = requestAnimationFrame(step)
  }
  glide = requestAnimationFrame(step)
}
export function fitView(list: El[] = elements(), max = 1.25, smooth = true) {
  list = list.filter((e) => !e.off)
  if (!list.length) { setCamera(HOME); return }
  const scene = Scene.of(elements())
  const r = rectOf(list.flatMap((e) => corners(scene.map.has(e.id) ? scene.visual(e) : Scene.of(list).visual(e))))
  const s = get(), left = s.drawer ? 262 : 16, right = s.selection.length ? 268 : 16, top = 16, bottom = 16
  const w = Math.max(200, viewport.w - left - right), h = Math.max(200, viewport.h - top - bottom)
  const z = Math.min(max, Math.max(MIN_ZOOM, Math.min(w / (r.w + 60), h / (r.h + 60))))
  const to = { z, x: r.x + r.w / 2 - (left + w / 2) / z, y: r.y + r.h / 2 - (top + h / 2) / z }
  if (smooth) moveCamera(to)
  else setCamera(to)
}
export const viewCenter = () => toWorld({ x: viewport.w / 2, y: viewport.h / 2 })

export function translateSelection(dx: number, dy: number) {
  const ids = movers(free(get().selection))
  if (ids.size) change((l) => l.map((e) => (ids.has(e.id) ? translate(e, dx, dy, ids) : e)), {}, 'setas')
}
