import { create } from 'zustand'
import type { BoardInfo, LibItem, LibraryState } from '../../electron/api'
import { boxBounds, isBox, Scene } from '../core/scene'
import { center, contains, corners, rectOf, union } from '../core/geometry'
import { arrange, type Flow } from '../core/layout'
import { BASE_STYLE, clone, fit, newDoc, newPage, translate, uid } from '../core/model'
import type { Theme } from '../core/palette'
import type { El, Head, Page, Pt, Rect, Route, ShapeKind, Style } from '../core/types'

export type Tool = 'select' | 'hand' | 'shape' | 'text' | 'link' | 'line' | 'draw' | 'eraser'
export interface Camera { x: number; y: number; z: number }
export type Dialog = null | 'comandos' | 'texto' | 'exportar' | 'atalhos'
export type Drawer = null | 'formas' | 'icones'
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
  toast: { text: string; bad?: boolean; id: number } | null
}

const doc = newDoc()
export const blankDoc = (over: Partial<Current> = {}): Current => ({ id: uid(), name: 'Sem título', folder: '', library: true, stored: false, ...over })
export const useApp = create<State>(() => ({
  view: 'home', home: { tab: 'todos', folder: '', q: '', sort: 'modificado' }, doc: blankDoc(), trail: [], lib: null, icons: null, libError: null, ask: null, pick: null,
  pages: doc.pages, page: doc.pages[0].id, selection: [], past: [], future: [], saved: doc.pages, path: null,
  tool: 'select', shape: 'rounded', toolLock: false, style: BASE_STYLE, link: { route: 'ortho', headA: 'none', headB: 'arrow' },
  cameras: {}, theme: 'perola', grid: true, snap: true, editing: null, dialog: null, drawer: 'formas', toast: null,
}))
export const get = useApp.getState
export const set = useApp.setState

export const HOME: Camera = { x: 0, y: 0, z: 1 }
export const elementsOf = (s: State): El[] => s.pages.find((p) => p.id === s.page)?.elements ?? []
export const elements = () => elementsOf(get())
export const cameraOf = (s: State) => s.cameras[s.page] ?? HOME
export const camera = () => cameraOf(get())
export const setCamera = (c: Camera) => set((s) => ({ cameras: { ...s.cameras, [s.page]: c } }))
export const selected = () => { const ids = new Set(get().selection); return elements().filter((e) => ids.has(e.id)) }
export const isDirty = (s: State) => s.pages !== s.saved

let toastId = 0
export function toast(text: string, bad = false) {
  const id = ++toastId
  set({ toast: { text, bad, id } })
  setTimeout(() => get().toast?.id === id && set({ toast: null }), bad ? 7000 : 2600)
}

// ---- Histórico -------------------------------------------------------------

const snap = (s: State): Snapshot => ({ pages: s.pages, page: s.page, selection: s.selection })
const LIMIT = 200
let gesture: Snapshot | null = null
let lastMerge: { key: string; at: number } | null = null

const withElements = (s: State, list: El[]) => s.pages.map((p) => (p.id === s.page ? { ...p, elements: list } : p))

/** Altera a página atual e guarda um passo no histórico. `merge` junta ajustes repetidos num passo só. */
export function change(fn: (list: El[]) => El[], extra: Partial<State> = {}, merge?: string) {
  const s = get(), before = elementsOf(s), next = fn(before)
  if (next === before) { if (Object.keys(extra).length) set(extra); return }
  if (gesture) { set({ pages: withElements(s, next), ...extra }); return }
  const joined = merge && lastMerge?.key === merge && Date.now() - lastMerge.at < 900
  lastMerge = merge ? { key: merge, at: Date.now() } : null
  set({ pages: withElements(s, next), past: joined ? s.past : [...s.past, snap(s)].slice(-LIMIT), future: [], ...extra })
}

export function changePages(fn: (pages: Page[]) => Page[], extra: Partial<State> = {}) {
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
export const undo = () => travel('past', 'future')
export const redo = () => travel('future', 'past')

// ---- Seleção ---------------------------------------------------------------

export function withGroups(ids: string[], list = elements()): string[] {
  const groups = new Set(list.filter((e) => e.group && ids.includes(e.id)).map((e) => e.group))
  return groups.size ? list.filter((e) => ids.includes(e.id) || (e.group && groups.has(e.group))).map((e) => e.id) : ids
}
export const select = (ids: string[]) => set({ selection: ids })
export const selectAll = () => set({ selection: elements().filter((e) => !e.locked).map((e) => e.id), tool: 'select' })

/** Tudo que acompanha um movimento: a seleção mais o conteúdo das áreas. */
export function movers(ids: string[], list = elements()): Set<string> {
  const out = new Set(ids), scene = Scene.of(list)
  for (const f of list) {
    if (!out.has(f.id) || f.type !== 'shape' || f.kind !== 'boundary') continue
    for (const e of list) if (!e.locked && e.id !== f.id && (e.type !== 'link' || !(e.a.id && e.b.id)) && contains(f, scene.bounds(e))) out.add(e.id)
  }
  return out
}

// ---- Edição ----------------------------------------------------------------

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
  patch(s.selection.filter((id) => !elements().find((e) => e.id === id)?.locked), (e) => {
    const next = { ...e, ...p } as El
    return reflow ? fit(next) : next
  }, 'style:' + key + s.selection.join())
}
export function applyLink(p: Partial<LinkStyle>) {
  set((s) => ({ link: { ...s.link, ...p } }))
  patch(get().selection, (e) => (e.type === 'link' ? { ...e, ...p, ...('route' in p ? { via: [] } : {}) } : e))
}

export function remove(ids: string[]) {
  const list = elements(), gone = new Set(ids.filter((id) => !list.find((e) => e.id === id)?.locked))
  if (!gone.size) return
  const scene = Scene.of(list)
  change((els) => els.filter((e) => !gone.has(e.id)).map((e) => {
    if (e.type !== 'link' || !((e.a.id && gone.has(e.a.id)) || (e.b.id && gone.has(e.b.id)))) return e
    const g = scene.link(e)
    return { ...e, a: e.a.id && gone.has(e.a.id) ? { ...g.a } : e.a, b: e.b.id && gone.has(e.b.id) ? { ...g.b } : e.b }
  }), { selection: get().selection.filter((id) => !gone.has(id)), editing: null })
}

export function insert(list: El[], pick = true) {
  if (!list.length) return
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
  insert(clone(picked(), dx, dy))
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
  toast(locked ? 'Bloqueado. Clique com o botão direito para desbloquear.' : 'Desbloqueado')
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
function moveBoxes(delta: (r: Rect, all: Rect) => Pt) {
  const boxes = selected().filter(isBox), all = union(boxes.map(boxBounds))
  const by = new Map<string, Pt>()
  for (const e of boxes) {
    const d = delta(boxBounds(e), all)
    for (const id of movers([e.id])) if (!by.has(id) || id === e.id) by.set(id, d)
  }
  change((list) => list.map((e) => { const d = by.get(e.id); return d ? translate(e, d.x, d.y, new Set(by.keys())) : e }))
}
export function align(to: AlignTo) {
  moveBoxes((r, a) => ({
    x: to === 'left' ? a.x - r.x : to === 'right' ? a.x + a.w - r.x - r.w : to === 'cx' ? center(a).x - center(r).x : 0,
    y: to === 'top' ? a.y - r.y : to === 'bottom' ? a.y + a.h - r.y - r.h : to === 'cy' ? center(a).y - center(r).y : 0,
  }))
}
export function distribute(axis: 'x' | 'y') {
  const size = axis === 'x' ? 'w' : 'h'
  const rects = selected().filter(isBox).map(boxBounds).sort((a, b) => a[axis] - b[axis])
  if (rects.length < 3) return
  const first = rects[0], last = rects[rects.length - 1]
  const gap = (last[axis] + last[size] - first[axis] - rects.reduce((t, r) => t + r[size], 0)) / (rects.length - 1)
  const at = new Map<string, number>()
  let p = first[axis]
  for (const r of rects) { at.set(`${r.x},${r.y}`, p - r[axis]); p += r[size] + gap }
  moveBoxes((r) => { const d = at.get(`${r.x},${r.y}`) ?? 0; return axis === 'x' ? { x: d, y: 0 } : { x: 0, y: d } })
}

/** Reorganiza a seleção (ou a página toda) em camadas. */
export function tidy(flow: Flow) {
  const list = elements(), ids = get().selection.length > 1 ? movers(get().selection) : new Set(list.map((e) => e.id))
  const chosen = list.filter((e) => (ids.has(e.id) || (e.type === 'link' && e.a.id && e.b.id && ids.has(e.a.id) && ids.has(e.b.id))) && !e.locked)
  if (!chosen.some((e) => e.type === 'link' && e.a.id && e.b.id)) { toast('Ligue as formas com setas antes de organizar.', true); return }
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

// ---- Páginas ---------------------------------------------------------------

export function addPage(name?: string, list: El[] = []) {
  const p = newPage(name ?? `Página ${get().pages.length + 1}`, list)
  changePages((pages) => [...pages, p], { page: p.id, selection: [], editing: null })
}
export function removePage(id: string) {
  const s = get()
  if (s.pages.length < 2) return
  const i = s.pages.findIndex((p) => p.id === id), rest = s.pages.filter((p) => p.id !== id)
  changePages(() => rest, { page: s.page === id ? rest[Math.max(0, i - 1)].id : s.page, selection: [], editing: null })
  toast('Página apagada. Ctrl+Z desfaz.')
}
export const renamePage = (id: string, name: string) => changePages((l) => l.map((p) => (p.id === id ? { ...p, name } : p)))
export function duplicatePage(id: string) {
  const s = get(), i = s.pages.findIndex((p) => p.id === id), src = s.pages[i]
  const p = newPage(src.name + ' (cópia)', clone(src.elements))
  changePages((l) => [...l.slice(0, i + 1), p, ...l.slice(i + 1)], { page: p.id, selection: [] })
}
export function movePage(id: string, to: number) {
  changePages((l) => { const p = l.find((x) => x.id === id)!, rest = l.filter((x) => x !== p); return [...rest.slice(0, to), p, ...rest.slice(to)] })
}
export const goToPage = (id: string) => set({ page: id, selection: [], editing: null })

export function loadPages(pages: Page[], doc: Current, path: string | null = null, dirty = false) {
  gesture = null; lastMerge = null
  set({ pages, page: pages[0].id, saved: dirty ? [] : pages, doc, path, past: [], future: [], selection: [], editing: null, cameras: {}, tool: 'select', dialog: null, view: 'board' })
}

// ---- Câmera ----------------------------------------------------------------

export const viewport = { x: 0, y: 0, w: 800, h: 600 }
export const toWorld = (p: Pt, c = camera()): Pt => ({ x: p.x / c.z + c.x, y: p.y / c.z + c.y })
export const toScreen = (p: Pt, c = camera()): Pt => ({ x: (p.x - c.x) * c.z, y: (p.y - c.y) * c.z })
export const MIN_ZOOM = 0.05, MAX_ZOOM = 12

export function zoomAt(z: number, at: Pt = { x: viewport.w / 2, y: viewport.h / 2 }) {
  const c = camera(), w = toWorld(at, c), nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
  setCamera({ z: nz, x: w.x - at.x / nz, y: w.y - at.y / nz })
}
let glide = 0
/** Leva a câmera até lá com um movimento curto. Qualquer gesto do usuário interrompe. */
export function moveCamera(to: Camera) {
  cancelAnimationFrame(glide)
  const from = camera(), page = get().page
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { setCamera(to); return }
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
  const ids = movers(get().selection.filter((id) => !elements().find((e) => e.id === id)?.locked))
  if (ids.size) change((l) => l.map((e) => (ids.has(e.id) ? translate(e, dx, dy, ids) : e)), {}, 'setas')
}
