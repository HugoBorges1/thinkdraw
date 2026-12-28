import { center, clamp, contains, corners, dist, distToSegment, inflate, inRect, intersects, rectOf, rotate, union } from '../core/geometry'
import { clone, fit, makeLink, makeShape, makeText, newSeed, translate, uid } from '../core/model'
import { drawElement, drawScene, setImageListener } from '../core/paint'
import { FONTS, PAPER } from '../core/palette'
import { anchorPoint, boxBounds, isBox, labelBelow, outlineOf, Scene, sidePoint } from '../core/scene'
import { isFree } from '../core/layers'
import { som } from '../sound/engine'
import { calm, prefs } from '../state/prefs'
import type { Dir } from '../core/router'
import { VEC } from '../core/router'
import { boardCard } from '../core/display'
import { openBoard, targetOf } from '../boards'
import type { BoxEl, DrawEl, El, End, LinkEl, Pt, Rect, ShapeEl, ShapeKind, TextEl } from '../core/types'
import { tr } from '../i18n'
import {
  beginGesture, camera, cameraOf, cancelGesture, change, elements, elementsOf, endGesture, ensureLayer, get, insert, movers, remove, selected, set, setCamera,
  toWorld, useApp, viewport, withGroups, zoomAt, type State,
} from '../state/store'

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
type Guide = { a: Pt; b: Pt }
type Mode =
  | { k: 'pan'; from: Pt; cam: Pt }
  | { k: 'marquee'; from: Pt; to: Pt; keep: string[] }
  | { k: 'move'; from: Pt; start: Map<string, El>; box: Rect; moved: boolean; click: string | null; copied: boolean }
  | { k: 'resize'; handle: Handle; start: El[]; box: Rect }
  | { k: 'rotate'; el: BoxEl }
  | { k: 'shape'; id: string; from: Pt; base: ShapeEl }
  | { k: 'link'; id: string; end: 'a' | 'b'; from: Pt; fresh: boolean; dot?: { el: BoxEl; dir: Dir } }
  | { k: 'via'; id: string; index: number; insert: boolean; from: Pt; moved: boolean }
  | { k: 'draw'; pts: [number, number, number][]; id: string }
  | { k: 'erase'; ids: Set<string> }
  | { k: 'badge'; board: string; from: Pt }
  | { k: 'choose'; dot: Dot; from: Pt }

const SNAP = 7
const GRID = 10
const CURSORS: Record<Handle, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }
const ACCENT = { perola: '#4a5161', noite: '#d7dbe6' }
const GUIDE = { perola: '#a4566b', noite: '#e3a3b1' }

/** Botão + num dos lados da forma selecionada. */
interface Dot { p: Pt; dir: Dir; el: BoxEl }
/** Pedido de escolha da forma nova. `at` é o ponto da janela junto do qual a caixinha abre. */
export interface Sprout { id: string; dir: Dir; at: Pt; repeats: boolean }
/** Distância, na tela, entre o + e o botão que escolhe a forma. */
const CHOOSE = 25

export class Board {
  private mode: Mode | null = null
  private guides: Guide[] = []
  private bind: { el: BoxEl; at: Pt | null } | null = null
  private hover: Pt | null = null
  private space = false
  private frame = 0
  private off: (() => void)[] = []
  onMenu: (at: Pt) => void = () => {}
  onChoose: (s: Sprout) => void = () => {}
  /** Lado cujos botões estão à mostra. O de escolher só existe depois que o ponteiro passa pelo +. */
  private shown: Dir | null = null

  constructor(private root: HTMLElement, private base: HTMLCanvasElement, private top: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, k: K | string, fn: (e: any) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, fn, o)
      this.off.push(() => t.removeEventListener(k, fn, o))
    }
    on(top, 'pointerdown', this.down)
    on(top, 'pointermove', this.move)
    on(top, 'pointerup', this.up)
    on(top, 'pointercancel', this.cancel)
    on(top, 'pointerleave', () => { this.hover = null; this.shown = null; this.draw() })
    on(top, 'dblclick', this.double)
    on(top, 'contextmenu', (e: MouseEvent) => { e.preventDefault(); this.context(e) })
    on(top, 'wheel', this.wheel, { passive: false })
    on(window, 'keydown', (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e) && !(e.target as HTMLElement).closest?.('button, dialog, [role=menu]')) { e.preventDefault(); this.space = true; this.cursor() } })
    on(window, 'keyup', (e: KeyboardEvent) => { if (e.code === 'Space') { this.space = false; this.cursor() } })
    on(window, 'blur', () => { this.space = false })
    const ro = new ResizeObserver(() => this.resize())
    ro.observe(root)
    this.off.push(() => ro.disconnect(), useApp.subscribe((s, p) => { if (s.pages !== p.pages) this.follow(s, p); this.draw(); this.cursor() }))
    setImageListener(() => this.draw())
    this.resize()
  }

  destroy() { this.off.forEach((f) => f()); setImageListener(() => {}); cancelAnimationFrame(this.frame) }
  get busy() { return !!this.mode }

  private resize() {
    const r = this.root.getBoundingClientRect(), d = devicePixelRatio || 1
    Object.assign(viewport, { x: r.left, y: r.top, w: r.width, h: r.height })
    for (const c of [this.base, this.top]) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d) }
    this.paint()
  }

  /** Quem acabou de nascer cresce um pouco até o tamanho; quem saiu se apaga. Só no quadro: nada disso vai para o arquivo. */
  private born = new Map<string, number>()
  private gone: { list: El[]; all: readonly El[]; t: number } | null = null
  private follow(s: State, p: State) {
    // Trocar de board ou de página não é criar; e, no meio de um arraste, a forma já está na mão.
    if (s.page !== p.page || s.doc.id !== p.doc.id || this.mode || calm()) return
    const now = elementsOf(s), before = elementsOf(p)
    if (now === before || now.length === before.length) return
    const had = new Set(before.map((e) => e.id)), has = new Set(now.map((e) => e.id)), t = performance.now()
    const fresh = now.filter((e) => !had.has(e.id)), left = before.filter((e) => !has.has(e.id) && !e.off)
    if (fresh.length < 300) for (const e of fresh) this.born.set(e.id, t)
    if (left.length && left.length < 300) this.gone = { list: left, all: before, t }
  }
  private pose = (e: El) => {
    const t = this.born.get(e.id)
    if (t === undefined) return null
    const k = Math.min(1, (performance.now() - t) / 190), out = 1 - (1 - k) ** 4
    if (k >= 1) this.born.delete(e.id)
    return { alpha: Math.min(1, out * 1.4), scale: 0.94 + 0.06 * out }
  }

  // ---- Desenho -------------------------------------------------------------

  draw() { if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.paint() }) }

  private paint() {
    const s = get(), c = cameraOf(s), d = devicePixelRatio || 1, list = elementsOf(s)
    const ctx = this.base.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    // O papel é o degradê da folha, atrás do quadro.
    ctx.clearRect(0, 0, this.base.width, this.base.height)
    ctx.setTransform(d, 0, 0, d, 0, 0)
    if (s.grid) this.paintGrid(ctx)
    ctx.setTransform(d * c.z, 0, 0, d * c.z, -c.x * c.z * d, -c.y * c.z * d)
    const view = { x: c.x, y: c.y, w: viewport.w / c.z, h: viewport.h / c.z }
    const editing = list.find((e) => e.id === s.editing)
    // O texto em edição aparece no campo de digitação; o resto da forma continua desenhado.
    const shown = editing && 'text' in editing
      ? list.map((e) => (e === editing ? this.blank(editing) : e)) : list
    drawScene(ctx, shown, s.theme, view, this.mode?.k === 'erase' ? this.mode.ids : undefined, editing?.type === 'text' ? editing.id : null, this.born.size ? this.pose : undefined)
    if (this.gone) {
      const k = (performance.now() - this.gone.t) / 130, old = Scene.of(this.gone.all)
      if (k < 1) for (const e of this.gone.list) drawElement(ctx, e, old, s.theme, 1 - k, e.type === 'link' ? 1 : 1 - 0.04 * k)
      else this.gone = null
    }
    if (this.born.size || this.gone) this.draw()
    this.paintTop()
  }

  private blankCache: { src: El; out: El } | null = null
  private blank(e: El): El {
    if (this.blankCache?.src !== e) this.blankCache = { src: e, out: { ...e, text: '' } as El }
    return this.blankCache.out
  }

  private paintGrid(ctx: CanvasRenderingContext2D) {
    const s = get(), c = cameraOf(s)
    let step = 20
    while (step * c.z < 14) step *= 5
    const g = step * c.z, dark = s.theme === 'noite'
    const x0 = Math.floor(c.x / step), y0 = Math.floor(c.y / step)
    for (let i = x0; (i * step - c.x) * c.z < viewport.w; i++) for (let j = y0; (j * step - c.y) * c.z < viewport.h; j++) {
      const major = i % 5 === 0 && j % 5 === 0
      ctx.fillStyle = dark ? (major ? '#535866' : '#30343e') : major ? '#a9adb8' : '#d3d5dc'
      const r = major ? 1.9 : Math.min(1.5, g / 12)
      ctx.fillRect(Math.round((i * step - c.x) * c.z - r / 2), Math.round((j * step - c.y) * c.z - r / 2), r, r)
    }
  }

  private paintTop() {
    const s = get(), c = cameraOf(s), d = devicePixelRatio || 1, ctx = this.top.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.top.width, this.top.height)
    ctx.setTransform(d, 0, 0, d, 0, 0)
    const accent = ACCENT[s.theme], guide = GUIDE[s.theme], paper = PAPER[s.theme]
    const S = (p: Pt) => ({ x: (p.x - c.x) * c.z, y: (p.y - c.y) * c.z })
    const poly = (pts: Pt[], close = true) => {
      ctx.beginPath()
      pts.map(S).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
      if (close) ctx.closePath()
      ctx.stroke()
    }
    const dot = (p: Pt, r: number, fill = paper) => { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.stroke() }
    ctx.lineWidth = 1.25
    ctx.strokeStyle = accent

    if (this.bind) {
      ctx.save(); ctx.lineWidth = 2; ctx.globalAlpha = 0.9
      poly(outlineOf(this.bind.el, 4 / c.z))
      ctx.restore()
      for (const v of SIDES) dot(S(anchorPoint(this.bind.el, v.u, v.v)), 4)
      if (this.bind.at) dot(S(this.bind.at), 6, accent)
    }

    const picks = s.editing ? [] : selected(), scene = Scene.of(elements())
    for (const e of picks) {
      if (e.type === 'link') continue
      ctx.setLineDash(e.locked ? [4, 4] : [])
      poly(corners(inflate(e, 4 / c.z), e.angle).map((p) => p))
    }
    ctx.setLineDash([])
    const still = !this.mode || this.mode.k === 'resize' || this.mode.k === 'rotate'
    if (picks.length > 1) {
      const r = union(picks.map((e) => scene.bounds(e)))
      ctx.setLineDash([5, 4]); poly(corners(inflate(r, 10 / c.z))); ctx.setLineDash([])
    }
    if (still && s.tool === 'select' && picks.length && !picks.some((e) => e.locked)) {
      for (const h of this.handles()) {
        const p = S(h.p)
        ctx.beginPath(); ctx.rect(p.x - 4, p.y - 4, 8, 8); ctx.fillStyle = paper; ctx.fill(); ctx.stroke()
      }
      const rot = this.rotateHandle()
      if (rot) {
        const p = S(rot)
        ctx.beginPath(); ctx.arc(p.x, p.y, 5, -0.4, Math.PI * 1.35); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(p.x + 1.5, p.y - 1.5); ctx.lineTo(p.x + 4.8, p.y - 2); ctx.lineTo(p.x + 6.8, p.y + 1.4); ctx.stroke()
      }
      if (!this.mode) for (const q of this.dots()) {
        const p = S(q.p), open = this.shown === q.dir
        if (!open) { ctx.save(); ctx.globalAlpha = 0.55; dot(p, 4.5); ctx.restore(); continue }
        const p2 = this.chooseAt(q), first = !this.hover || dist(this.hover, p) <= dist(this.hover, p2)
        ctx.save()
        ctx.lineCap = 'round'
        dot(p, 9, first ? accent : paper)
        ctx.strokeStyle = first ? paper : accent; ctx.lineWidth = 1.8
        ctx.beginPath(); ctx.moveTo(p.x - 4, p.y); ctx.lineTo(p.x + 4, p.y); ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x, p.y + 4); ctx.stroke()
        ctx.strokeStyle = accent; ctx.lineWidth = 1.25
        dot(p2, 9, first ? paper : accent)
        ctx.strokeStyle = first ? accent : paper; ctx.lineWidth = 1.3
        ctx.strokeRect(p2.x - 4.5, p2.y - 4, 4.6, 4.6)
        ctx.beginPath(); ctx.arc(p2.x + 2.3, p2.y + 2.2, 2.7, 0, 7); ctx.stroke()
        const flat = q.dir === 'e' || q.dir === 'w', c0 = first ? p : p2
        this.tip(ctx, first && q.el.type !== 'board' ? tr('Criar igual') : tr('Escolher forma'), flat ? { x: c0.x, y: c0.y - 26 } : { x: c0.x + 18, y: c0.y }, flat ? 'center' : 'left')
        ctx.restore()
      }
    }
    for (const e of picks) if (e.type === 'link') {
      const g = scene.link(e)
      ctx.save(); ctx.globalAlpha = 0.3; ctx.lineWidth = Math.max(5, e.width * c.z + 5); ctx.lineJoin = 'round'; poly(g.line, false); ctx.restore()
      if (picks.length === 1 && !e.locked) {
        for (const m of this.vias(e)) { ctx.save(); ctx.globalAlpha = m.real ? 1 : 0.6; dot(S(m.p), m.real ? 5 : 4); ctx.restore() }
        dot(S(g.a), 6); dot(S(g.b), 6)
      }
    }

    if (s.tool === 'select' && !this.mode) for (const b of this.badges()) {
      const p = S(b.p), near = !!this.hover && dist(this.hover, p) < 13
      ctx.save()
      ctx.lineWidth = 1.25; ctx.lineCap = ctx.lineJoin = 'round'
      dot(p, near ? 12 : 10, near ? accent : paper)
      ctx.strokeStyle = near ? paper : accent; ctx.lineWidth = 1.6
      ctx.beginPath(); ctx.moveTo(p.x - 3.2, p.y + 3.2); ctx.lineTo(p.x + 3.2, p.y - 3.2); ctx.moveTo(p.x - 1.4, p.y - 3.4); ctx.lineTo(p.x + 3.4, p.y - 3.4); ctx.lineTo(p.x + 3.4, p.y + 1.4); ctx.stroke()
      if (near) {
        const name = boardCard(b.board)?.name ?? tr('Board não encontrado')
        this.tip(ctx, name, { x: p.x, y: p.y - 30 }, 'center')
      }
      ctx.restore()
    }

    ctx.strokeStyle = guide
    ctx.lineWidth = 1
    for (const g of this.guides) poly([g.a, g.b], false)
    if (this.mode?.k === 'marquee') {
      const r = rectOf([this.mode.from, this.mode.to])
      ctx.strokeStyle = accent
      ctx.fillStyle = accent + '18'
      const p = S(r)
      ctx.fillRect(p.x, p.y, r.w * c.z, r.h * c.z); ctx.strokeRect(p.x, p.y, r.w * c.z, r.h * c.z)
    }
  }

  /** Etiqueta com o que o botão sob o ponteiro faz. */
  private tip(ctx: CanvasRenderingContext2D, text: string, at: Pt, align: 'center' | 'left') {
    const theme = get().theme
    ctx.font = `500 13px ${FONTS.texto.css}`
    const w = ctx.measureText(text).width + 18, x = align === 'center' ? at.x - w / 2 : at.x
    ctx.fillStyle = ACCENT[theme]
    ctx.beginPath(); ctx.roundRect(x, at.y - 12, w, 24, 7); ctx.fill()
    ctx.fillStyle = PAPER[theme]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(text, x + w / 2, at.y + 0.5)
  }

  // ---- Alças ---------------------------------------------------------------

  private handles(): { h: Handle; p: Pt }[] {
    const picks = selected()
    if (!picks.length || picks.some((e) => e.locked)) return []
    const pad = 4 / camera().z
    let box: Rect, angle = 0, names: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
    if (picks.length === 1) {
      const e = picks[0]
      if (e.type === 'link') return []
      box = e; angle = e.angle
      if (e.type === 'text') names = ['nw', 'ne', 'se', 'sw', 'e', 'w']
      const z = camera().z
      if (e.w * z < 40) names = names.filter((n) => n !== 'n' && n !== 's')
      if (e.h * z < 40) names = names.filter((n) => n !== 'e' && n !== 'w' || e.type === 'text')
    } else {
      if (!picks.some(isBox)) return []
      const scene = Scene.of(elements())
      box = inflate(union(picks.map((e) => scene.bounds(e))), 6 / camera().z)
      names = ['nw', 'ne', 'se', 'sw']
    }
    const o = inflate(box, pad), c = center(o)
    return names.map((h) => ({
      h, p: rotate({ x: h.includes('w') ? o.x : h.includes('e') ? o.x + o.w : c.x, y: h.includes('n') ? o.y : h.includes('s') ? o.y + o.h : c.y }, c, angle),
    }))
  }

  private rotateHandle(): Pt | null {
    const [e, more] = selected()
    if (!e || more || e.type === 'link') return null
    const off = 20 / camera().z
    return rotate({ x: e.x + e.w + off, y: e.y - off }, center(e), e.angle)
  }

  /** Botões que levam a outro board: um em cada portal ou elemento ligado. */
  private badges(): { p: Pt; board: string }[] {
    if (camera().z < 0.25 || get().editing) return []
    const list = elements(), scene = Scene.of(list), out: { p: Pt; board: string }[] = []
    for (const e of list) {
      const board = e.off ? undefined : targetOf(e)
      if (!board) continue
      if (e.type === 'link') { const m = scene.link(e).mid; out.push({ board, p: { x: m.x, y: m.y - 22 / camera().z } }) } else { const r = boxBounds(e); out.push({ board, p: { x: r.x + r.w - Math.min(20 / camera().z, r.w / 4), y: r.y } }) }
    }
    return out
  }

  /** Bolinhas de conexão rápida: clicar cria uma forma ligada, arrastar cria uma seta. */
  private dots(): Dot[] {
    const [e, more] = selected()
    if (!e || more || !['shape', 'icon', 'board'].includes(e.type) || e.type === 'link' || (e.type === 'shape' && e.kind === 'boundary') || e.locked || e.angle) return []
    const off = 24 / camera().z, c = center(e)
    const below = 'text' in e && e.text && labelBelow(e) ? Scene.of(elements()).visual(e) : e
    return [
      { dir: 'n', el: e, p: { x: c.x, y: e.y - off } }, { dir: 's', el: e, p: { x: c.x, y: below.y + below.h + off } },
      { dir: 'e', el: e, p: { x: e.x + e.w + off, y: c.y } }, { dir: 'w', el: e, p: { x: e.x - off, y: c.y } },
    ]
  }

  /** Centro, na tela, do botão que escolhe a forma: logo depois do +, para fora. */
  private chooseAt(q: Dot): Pt {
    const c = camera(), v = VEC[q.dir]
    return { x: (q.p.x - c.x) * c.z + v.x * CHOOSE, y: (q.p.y - c.y) * c.z + v.y * CHOOSE }
  }
  /** Mostra os dois botões ao chegar no + e os mantém enquanto o ponteiro estiver sobre um deles ou entre os dois. */
  private reveal() {
    const h = this.hover
    this.shown = (h && !this.mode && get().tool === 'select' && this.dots().find((q) => {
      const p2 = this.chooseAt(q), v = VEC[q.dir], p = { x: p2.x - v.x * CHOOSE, y: p2.y - v.y * CHOOSE }
      return dist(h, p) < 12 || (this.shown === q.dir && distToSegment(h, p, p2) < 13)
    })?.dir) || null
  }
  private ask(q: Dot) {
    const p = this.chooseAt(q)
    this.onChoose({ id: q.el.id, dir: q.dir, at: { x: p.x + viewport.x, y: p.y + viewport.y }, repeats: q.el.type !== 'board' })
  }

  private vias(e: LinkEl): { p: Pt; index: number; real: boolean }[] {
    const g = Scene.of(elements()).link(e)
    const real = e.via.map((p, index) => ({ p, index, real: true }))
    if (!e.via.length) return [{ p: g.mid, index: 0, real: false }]
    if (e.route === 'ortho') return real
    const stops = [g.a, ...e.via, g.b]
    return [...real, ...stops.slice(1).map((p, i) => ({ p: { x: (p.x + stops[i].x) / 2, y: (p.y + stops[i].y) / 2 }, index: i, real: false }))]
  }

  // ---- Encaixe -------------------------------------------------------------

  /** Aproxima uma área de bordas e centros vizinhos; sem vizinhos, usa a malha. */
  private snapBox(r: Rect, skip: Set<string>, e: PointerEvent, xs = [0, 0.5, 1], ys = [0, 0.5, 1]): Pt {
    this.guides = []
    if (e.ctrlKey || !get().snap) return { x: 0, y: 0 }
    const c = camera(), tol = SNAP / c.z, view = { x: c.x, y: c.y, w: viewport.w / c.z, h: viewport.h / c.z }
    let bx = tol, by = tol, dx: number | null = null, dy: number | null = null
    const others: Rect[] = []
    for (const o of elements()) {
      if (o.off || o.type === 'link' || o.type === 'draw' || skip.has(o.id)) continue
      const b = boxBounds(o)
      if (intersects(b, view)) others.push(b)
    }
    for (const o of others) {
      for (const u of xs) for (const v of [0, 0.5, 1]) { const d = o.x + o.w * v - (r.x + r.w * u); if (Math.abs(d) < bx) { bx = Math.abs(d); dx = d } }
      for (const u of ys) for (const v of [0, 0.5, 1]) { const d = o.y + o.h * v - (r.y + r.h * u); if (Math.abs(d) < by) { by = Math.abs(d); dy = d } }
    }
    const grid = (v: number) => Math.round(v / GRID) * GRID - v
    const out = { x: dx ?? (get().grid && xs.length ? grid(r.x + r.w * xs[0]) : 0), y: dy ?? (get().grid && ys.length ? grid(r.y + r.h * ys[0]) : 0) }
    const m = { x: r.x + out.x, y: r.y + out.y, w: r.w, h: r.h }
    for (const o of others) {
      if (dx !== null) for (const u of xs) for (const v of [0, 0.5, 1]) {
        const x = o.x + o.w * v
        if (Math.abs(x - (m.x + m.w * u)) < 0.01) this.guides.push({ a: { x, y: Math.min(o.y, m.y) }, b: { x, y: Math.max(o.y + o.h, m.y + m.h) } })
      }
      if (dy !== null) for (const u of ys) for (const v of [0, 0.5, 1]) {
        const y = o.y + o.h * v
        if (Math.abs(y - (m.y + m.h * u)) < 0.01) this.guides.push({ a: { x: Math.min(o.x, m.x), y }, b: { x: Math.max(o.x + o.w, m.x + m.w), y } })
      }
    }
    return out
  }

  /** Um tique quando a forma passa a se alinhar com outra. */
  private aligned = ''
  private tick() {
    const now = this.guides.map((g) => (g.a.x === g.b.x ? `x${Math.round(g.a.x)}` : `y${Math.round(g.a.y)}`)).join()
    if (now && now !== this.aligned) som('encaixe')
    this.aligned = now
  }

  private endAt(p: Pt, e: PointerEvent, not?: string): End {
    this.bind = null
    if (e.ctrlKey) return p
    const z = camera().z
    let el = Scene.of(elements()).at(p, 10 / z, (x) => x.type !== 'link' && x.type !== 'draw') as BoxEl | null
    if (!el || el.id === not) return p
    const near = SIDES.map((v) => ({ v, p: anchorPoint(el, v.u, v.v) })).find((a) => dist(a.p, p) < 13 / z)
    this.bind = { el, at: near?.p ?? null }
    return near ? { ...p, id: el.id, u: near.v.u, v: near.v.v } : { ...p, id: el.id }
  }

  // ---- Ponteiro ------------------------------------------------------------

  private local = (e: MouseEvent): Pt => ({ x: e.clientX - viewport.x, y: e.clientY - viewport.y })

  private down = (e: PointerEvent) => {
    if (this.mode) return
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    const s = get(), sp = this.local(e), p = toWorld(sp), z = camera().z
    this.hover = sp
    if (e.button === 1 || (e.button === 0 && (this.space || s.tool === 'hand'))) {
      e.preventDefault()
      this.start(e, { k: 'pan', from: sp, cam: camera() })
      return
    }
    if (e.button !== 0) return
    const list = elements(), scene = Scene.of(list)
    // Antes de criar algo, a camada em uso precisa aceitar.
    if (['draw', 'shape', 'link', 'line'].includes(s.tool) && !ensureLayer()) return

    if (s.tool === 'draw') {
      const id = uid(), pts: [number, number, number][] = [[p.x, p.y, e.pressure || 0.5]]
      beginGesture()
      const el: DrawEl = { ...s.style, fill: 'none', id, type: 'draw', x: p.x, y: p.y, w: 1, h: 1, bw: 1, bh: 1, angle: 0, seed: newSeed(), pts: [[0, 0, 0.5]] }
      change((l) => [...l, el], { selection: [] })
      this.start(e, { k: 'draw', id, pts })
      return
    }
    if (s.tool === 'eraser') {
      this.start(e, { k: 'erase', ids: new Set() })
      this.move(e)
      return
    }
    if (s.tool === 'text') {
      const hit = scene.at(p, 4 / z, (x) => isFree(x) && (x.type === 'text' || x.type === 'shape') && !(x.type === 'shape' && x.kind === 'boundary'))
      if (hit) set({ tool: 'select', selection: [hit.id], editing: hit.id })
      else this.newText(p)
      e.preventDefault()
      return
    }
    if (s.tool === 'shape') {
      beginGesture()
      const snapd = this.snapBox({ ...p, w: 0, h: 0 }, new Set(), e, [0], [0]), at = { x: p.x + snapd.x, y: p.y + snapd.y }
      const el = this.newShape(at)
      const small = { ...el, w: 1, h: 1 }
      change((l) => (el.kind === 'boundary' ? [small, ...l] : [...l, small]), { selection: [] })
      this.start(e, { k: 'shape', id: el.id, from: at, base: el })
      return
    }
    if (s.tool === 'link' || s.tool === 'line') {
      beginGesture()
      const a = this.endAt(p, e), l = this.newLink(a, { ...p })
      change((els) => [...els, l], { selection: [l.id] })
      this.start(e, { k: 'link', id: l.id, end: 'b', from: p, fresh: true })
      return
    }

    // Seleção
    const picks = selected(), near = (q: Pt | null | undefined, r: number) => !!q && dist(q, p) <= r / z
    const badge = this.badges().reverse().find((b) => near(b.p, 12))
    const grip = badge && !e.shiftKey ? this.handles().find((x) => near(x.p, 8) && dist(x.p, p) < dist(badge.p, p)) : null
    if (badge && !grip) { this.start(e, { k: 'badge', board: badge.board, from: sp }); return }
    if (picks.length && !e.shiftKey) {
      if (near(this.rotateHandle(), 11) && !picks[0].locked) { beginGesture(); this.start(e, { k: 'rotate', el: picks[0] as BoxEl }); return }
      const h = this.handles().find((x) => near(x.p, 8))
      if (h) {
        beginGesture()
        const box = picks.length === 1 ? { ...(picks[0] as BoxEl) } : union(picks.map((x) => scene.bounds(x)))
        this.start(e, { k: 'resize', handle: h.h, start: picks, box: { x: box.x, y: box.y, w: box.w, h: box.h } })
        return
      }
      const pickDot = this.dots().find((x) => this.shown === x.dir && dist(this.chooseAt(x), sp) < 12)
      if (pickDot) { this.start(e, { k: 'choose', dot: pickDot, from: sp }); return }
      const q = this.dots().find((x) => near(x.p, 12))
      if (q && ensureLayer()) {
        beginGesture()
        const v = SIDES.find((x) => x.dir === q.dir)!, l = this.newLink({ ...sidePoint(q.el, q.dir), id: q.el.id, u: v.u, v: v.v }, p)
        change((els) => [...els, l], { selection: [l.id] })
        this.start(e, { k: 'link', id: l.id, end: 'b', from: p, fresh: true, dot: { el: q.el, dir: q.dir } })
        return
      }
      const one = picks.length === 1 && picks[0].type === 'link' && !picks[0].locked ? picks[0] : null
      if (one) {
        const g = scene.link(one)
        for (const end of ['a', 'b'] as const) if (near(g[end], 9)) {
          beginGesture(); this.start(e, { k: 'link', id: one.id, end, from: p, fresh: false }); return
        }
        const m = this.vias(one).find((x) => near(x.p, 9))
        if (m && !(g.label && !m.real && inRect(p, g.label))) { beginGesture(); this.start(e, { k: 'via', id: one.id, index: m.index, insert: !m.real, from: p, moved: false }); return }
      }
    }
    const hit = scene.at(p, 6 / z, isFree)
    if (!hit) {
      const box = picks.length > 1 ? union(picks.map((x) => scene.bounds(x))) : null
      if (!(box && inRect(p, box) && !e.shiftKey)) {
        if (!e.shiftKey) set({ selection: [] })
        this.start(e, { k: 'marquee', from: p, to: p, keep: e.shiftKey ? s.selection : [] })
        return
      }
    }
    let click: string | null = null
    if (hit) {
      const ids = withGroups([hit.id])
      if (e.shiftKey) {
        const has = s.selection.includes(hit.id)
        set({ selection: has ? s.selection.filter((id) => !ids.includes(id)) : [...new Set([...s.selection, ...ids])] })
        if (has) return
      } else if (!s.selection.includes(hit.id)) set({ selection: ids })
      else if (picks.length > ids.length) click = hit.id
    }
    const ids = movers(get().selection), start = new Map(list.filter((x) => ids.has(x.id)).map((x) => [x.id, x]))
    const boxes = [...start.values()].filter(isBox)
    beginGesture()
    if (hit && !s.selection.includes(hit.id)) som('selecionar')
    this.start(e, { k: 'move', from: p, start, box: union((boxes.length ? boxes : [...start.values()]).map((x) => scene.bounds(x))), moved: false, click, copied: false })
  }

  private start(e: PointerEvent, m: Mode) {
    this.mode = m
    this.top.setPointerCapture(e.pointerId)
    this.cursor()
    this.draw()
  }

  private live(ids: Iterable<string>, fn: (e: El) => El) {
    const has = new Set(ids)
    change((l) => l.map((x) => (has.has(x.id) ? fn(x) : x)))
  }

  private move = (e: PointerEvent) => {
    const sp = this.local(e), p = toWorld(sp), m = this.mode, z = camera().z
    this.hover = sp
    if (!m) {
      if (['link', 'line'].includes(get().tool)) this.endAt(p, e)
      else this.bind = null
      this.reveal()
      this.cursor(e)
      this.draw()
      return
    }
    switch (m.k) {
      case 'pan': setCamera({ z, x: m.cam.x - (sp.x - m.from.x) / z, y: m.cam.y - (sp.y - m.from.y) / z }); break
      case 'marquee': {
        m.to = p
        const r = rectOf([m.from, p]), list = elements(), scene = Scene.of(list)
        // Áreas só entram quando cercadas por inteiro; o resto basta encostar.
        const ids = list.filter((x) => {
          if (!isFree(x)) return false
          const b = scene.bounds(x)
          if (contains(r, b)) return true
          if (x.type === 'shape' && x.kind === 'boundary') return false
          return x.type === 'link' ? scene.link(x).line.some((q) => inRect(q, r)) : intersects(r, b)
        }).map((x) => x.id)
        set({ selection: [...new Set([...m.keep, ...withGroups(ids, list)])] })
        break
      }
      case 'move': {
        if (!m.moved && dist(m.from, p) * z < 4) return
        m.moved = true
        if (e.altKey && !m.copied) {
          m.copied = true
          const copy = clone(Scene.of(elements().map((x) => m.start.get(x.id) ?? x)).extract([...m.start.values()]))
          const sel = new Set(get().selection), keys = [...m.start.keys()]
          change((l) => [...l.map((x) => m.start.get(x.id) ?? x), ...copy], { selection: copy.filter((_, i) => sel.has(keys[i])).map((x) => x.id) })
          m.start = new Map(copy.map((x) => [x.id, x]))
        }
        let dx = p.x - m.from.x, dy = p.y - m.from.y
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
        const s = this.snapBox({ ...m.box, x: m.box.x + dx, y: m.box.y + dy }, new Set(m.start.keys()), e)
        this.tick()
        if (!(e.shiftKey && !dx)) dx += s.x
        if (!(e.shiftKey && !dy)) dy += s.y
        const moved = new Set(m.start.keys())
        this.live(moved, (x) => translate(m.start.get(x.id)!, dx, dy, moved))
        break
      }
      case 'resize': this.resizeTo(m, p, e); break
      case 'rotate': {
        const c = center(m.el), r0 = Math.atan2(-m.el.h / 2, m.el.w / 2)
        let a = Math.atan2(p.y - c.y, p.x - c.x) - r0
        const step = e.shiftKey ? Math.PI / 12 : 0
        if (step) a = Math.round(a / step) * step
        else { const q = Math.round(a / (Math.PI / 2)) * (Math.PI / 2); if (Math.abs(a - q) < 0.05) a = q }
        a = ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI
        this.live([m.el.id], (x) => ({ ...x, angle: Math.abs(a) < 1e-6 ? 0 : a }))
        break
      }
      case 'shape': {
        const s = this.snapBox({ ...p, w: 0, h: 0 }, new Set([m.id]), e, [0], [0])
        let w = p.x + s.x - m.from.x, h = p.y + s.y - m.from.y
        if (e.shiftKey) { const k = Math.max(Math.abs(w), Math.abs(h)); w = k * (Math.sign(w) || 1); h = k * (Math.sign(h) || 1) }
        this.live([m.id], (x) => ({ ...x, x: Math.min(m.from.x, m.from.x + w), y: Math.min(m.from.y, m.from.y + h), w: Math.max(1, Math.abs(w)), h: Math.max(1, Math.abs(h)) } as El))
        break
      }
      case 'link': {
        const link = elements().find((x) => x.id === m.id) as LinkEl, other = link[m.end === 'a' ? 'b' : 'a']
        const end = this.endAt(p, e, other.id)
        if (!end.id && e.shiftKey) {
          const g = Scene.of(elements()).link(link), o = m.end === 'a' ? g.b : g.a, d = dist(o, p), st = Math.PI / 12
          const a = Math.round(Math.atan2(p.y - o.y, p.x - o.x) / st) * st
          end.x = o.x + d * Math.cos(a); end.y = o.y + d * Math.sin(a)
        } else if (!end.id) { const s = this.snapBox({ ...p, w: 0, h: 0 }, new Set(), e, [0], [0]); end.x += s.x; end.y += s.y } else this.guides = []
        this.live([m.id], (x) => ({ ...x, [m.end]: end } as El))
        break
      }
      case 'via': {
        if (!m.moved && dist(m.from, p) * z < 3) return
        const s = this.snapBox({ ...p, w: 0, h: 0 }, new Set(), e, [0], [0]), q = { x: p.x + s.x, y: p.y + s.y }
        const add = m.insert && !m.moved
        m.moved = true
        this.live([m.id], (x) => {
          if (x.type !== 'link') return x
          const via = [...x.via]
          via.splice(m.index, add ? 0 : 1, q)
          return { ...x, via }
        })
        break
      }
      case 'draw': {
        for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
          const q = toWorld(this.local(c))
          m.pts.push([q.x, q.y, c.pointerType === 'pen' ? c.pressure : 0.5])
        }
        // O grafite só soa enquanto anda.
        if (Math.hypot(e.movementX, e.movementY) > 1.5) som('riscar')
        if (e.shiftKey) m.pts = [m.pts[0], m.pts[m.pts.length - 1]]
        const r = rectOf(m.pts.map(([x, y]) => ({ x, y }))), w = Math.max(1, r.w), h = Math.max(1, r.h)
        this.live([m.id], (x) => ({ ...x, x: r.x, y: r.y, w, h, bw: w, bh: h, pts: m.pts.map(([a, b, c]) => [a - r.x, b - r.y, c]) } as El))
        break
      }
      case 'erase': {
        const scene = Scene.of(elements())
        for (const x of elements()) if (isFree(x) && !m.ids.has(x.id) && scene.hit(x, p, 6 / z) === 2) withGroups([x.id]).forEach((id) => m.ids.add(id))
        break
      }
    }
    this.draw()
  }

  private resizeTo(m: Extract<Mode, { k: 'resize' }>, p: Pt, e: PointerEvent) {
    const { handle: h, box, start } = m, solo = start.length === 1 ? (start[0] as BoxEl) : null
    const angle = solo?.angle ?? 0, c = center(box), pad = 4 / camera().z
    let q = rotate(p, c, -angle)
    q = { x: q.x + (h.includes('w') ? pad : h.includes('e') ? -pad : 0), y: q.y + (h.includes('n') ? pad : h.includes('s') ? -pad : 0) }
    if (!angle) {
      const s = this.snapBox({ ...q, w: 0, h: 0 }, new Set(start.map((x) => x.id)), e, /[ew]/.test(h) ? [0] : [], /[ns]/.test(h) ? [0] : [])
      q = { x: q.x + s.x, y: q.y + s.y }
    }
    let x0 = box.x, y0 = box.y, x1 = box.x + box.w, y1 = box.y + box.h
    if (h.includes('w')) x0 = Math.min(q.x, x1 - 8)
    if (h.includes('e')) x1 = Math.max(q.x, x0 + 8)
    if (h.includes('n')) y0 = Math.min(q.y, y1 - 8)
    if (h.includes('s')) y1 = Math.max(q.y, y0 + 8)
    const corner = h.length === 2
    const keep = corner && (e.shiftKey || !solo || solo.type === 'text' || ((solo.type === 'image' || solo.type === 'icon') && !e.altKey))
    if (keep) {
      const k = Math.max((x1 - x0) / box.w, (y1 - y0) / box.h)
      if (h.includes('w')) x0 = x1 - box.w * k; else x1 = x0 + box.w * k
      if (h.includes('n')) y0 = y1 - box.h * k; else y1 = y0 + box.h * k
    }
    let nb = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    const k = nb.w / box.w
    if (solo) {
      if (angle) {
        // Mantém parado o lado oposto à alça, mesmo com a forma girada.
        const nc = rotate(center(nb), c, angle)
        nb = { ...nb, x: nc.x - nb.w / 2, y: nc.y - nb.h / 2 }
      }
      this.live([solo.id], () => {
        if (solo.type === 'text') return corner ? fit({ ...solo, ...nb, fontSize: clamp(solo.fontSize * k, 4, 400) }) : fit({ ...solo, x: nb.x, w: Math.max(24, nb.w), auto: false })
        return { ...solo, ...nb } as El
      })
      return
    }
    const map = new Map(start.map((x) => [x.id, x])), at = (o: Pt) => ({ x: nb.x + (o.x - box.x) * k, y: nb.y + (o.y - box.y) * k })
    this.live(map.keys(), (cur) => {
      const x = map.get(cur.id)!
      if (x.type === 'link') return { ...x, a: { ...x.a, ...at(x.a) }, b: { ...x.b, ...at(x.b) }, via: x.via.map(at) }
      return { ...x, ...at(x), w: x.w * k, h: x.h * k, fontSize: x.type === 'text' ? x.fontSize * k : x.fontSize } as El
    })
  }

  private up = (e: PointerEvent) => {
    const m = this.mode
    if (!m) return
    const p = toWorld(this.local(e)), z = camera().z, s = get()
    this.mode = null
    this.guides = []
    this.bind = null
    const done = (extra = {}) => { endGesture(); set({ ...(s.toolLock ? {} : { tool: 'select' as const }), ...extra }) }
    switch (m.k) {
      case 'move':
        endGesture()
        if (m.moved) som('soltar')
        if (!m.moved && m.click) set({ selection: withGroups([m.click]) })
        break
      case 'resize': {
        // A forma nunca fica menor que o próprio texto.
        const ids = new Set(m.start.map((x) => x.id))
        change((l) => l.map((x) => (ids.has(x.id) && x.type === 'shape' ? fit(x) : x)))
        endGesture()
        break
      }
      case 'rotate': case 'via': endGesture(); break
      case 'shape': {
        const el = elements().find((x) => x.id === m.id) as ShapeEl
        const tiny = el.w * z < 6 && el.h * z < 6
        this.live([m.id], (x) => fit(tiny ? { ...m.base, x: m.from.x - m.base.w / 2, y: m.from.y - m.base.h / 2 } : (x as ShapeEl)))
        done({ selection: [m.id] })
        som('criar')
        break
      }
      case 'link': {
        const l = elements().find((x) => x.id === m.id) as LinkEl
        if (m.fresh && dist(m.from, p) * z < 6) {
          cancelGesture()
          // Um portal não se repete: ali o + já pergunta qual é a forma.
          if (m.dot?.el.type === 'board') this.ask({ el: m.dot.el, dir: m.dot.dir, p: m.from })
          else if (m.dot) this.sprout(m.dot.el.id, m.dot.dir)
          break
        }
        som('conectar')
        if (m.fresh) done({ selection: [l.id] })
        else endGesture()
        break
      }
      case 'draw': endGesture(); break
      case 'erase': if (m.ids.size) remove([...m.ids]); break
      case 'choose': if (dist(m.from, this.local(e)) < 8) this.ask(m.dot); break
      case 'badge': if (dist(m.from, this.local(e)) < 6) void openBoard(m.board); break
    }
    this.cursor(e)
    this.draw()
  }

  private cancel = () => {
    if (this.mode && this.mode.k !== 'pan' && this.mode.k !== 'marquee' && this.mode.k !== 'erase' && this.mode.k !== 'badge' && this.mode.k !== 'choose') cancelGesture()
    this.mode = null; this.guides = []; this.bind = null
    this.cursor(); this.draw()
  }
  /** Esc: desfaz o arraste em curso. Devolve falso se não havia nenhum. */
  abort(): boolean { if (!this.mode) return false; this.cancel(); return true }

  private double = (e: MouseEvent) => {
    if (get().tool !== 'select') return
    const p = toWorld(this.local(e)), hit = Scene.of(elements()).at(p, 6 / camera().z, isFree)
    if (!hit) { this.newText(p); return }
    if (hit.type === 'board') { void openBoard(hit.board); return }
    if (hit.type === 'draw' || hit.type === 'image') { set({ selection: [hit.id] }); return }
    if (hit.type === 'shape' && hit.kind === 'boundary' && Scene.of(elements()).hit(hit, p, 0) === 0) return
    set({ selection: [hit.id], editing: hit.id })
  }

  private context(e: MouseEvent) {
    this.cancel()
    const sp = this.local(e), q = get().tool === 'select' ? this.dots().find((x) => dist(x.p, toWorld(sp)) * camera().z < 12 || (this.shown === x.dir && dist(this.chooseAt(x), sp) < 12)) : null
    if (q) { this.ask(q); return }
    const p = toWorld(this.local(e)), hit = Scene.of(elements()).at(p, 6 / camera().z, (x) => !x.held)
    if (hit && !get().selection.includes(hit.id)) set({ selection: withGroups([hit.id]) })
    if (!hit) set({ selection: [] })
    set({ tool: 'select', editing: null })
    this.onMenu({ x: e.clientX, y: e.clientY })
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    const c = camera(), unit = e.deltaMode === 1 ? 32 : 1
    if ((e.ctrlKey || e.metaKey) !== (prefs().wheel === 'zoom' && !e.shiftKey)) { zoomAt(c.z * Math.exp(-clamp(e.deltaY * unit, -120, 120) * 0.0022), this.local(e)); return }
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
    setCamera({ ...c, x: c.x + (dx * unit) / c.z, y: c.y + (dy * unit) / c.z })
  }

  private cursor(e?: PointerEvent) {
    const s = get(), m = this.mode
    let c = 'default'
    if (m?.k === 'pan') c = 'grabbing'
    else if (this.space || s.tool === 'hand') c = 'grab'
    else if (m?.k === 'move') c = 'move'
    else if (m?.k === 'resize') c = CURSORS[m.handle]
    else if (m?.k === 'rotate') c = 'grabbing'
    else if (s.tool === 'text') c = 'text'
    else if (s.tool !== 'select') c = 'crosshair'
    else if (e && !m) {
      const p = toWorld(this.local(e)), z = camera().z, near = (q: Pt | null, r: number) => !!q && dist(q, p) <= r / z
      const h = this.handles().find((x) => near(x.p, 8)), picks = selected()
      const b = this.badges().find((x) => near(x.p, 12))
      if (b && !(h && dist(h.p, p) < dist(b.p, p))) c = 'pointer'
      else if (near(this.rotateHandle(), 11)) c = 'grab'
      else if (h) c = CURSORS[h.h]
      else if (this.shown) c = 'pointer'
      else if (picks.length === 1 && picks[0].type === 'link' && this.vias(picks[0]).some((v) => near(v.p, 9))) c = 'pointer'
      else if (Scene.of(elements()).at(p, 6 / z, isFree)) c = 'move'
    } else if (!m) return
    this.top.style.cursor = c
  }

  // ---- Criação -------------------------------------------------------------

  newShape(at: Pt, kind = get().shape): ShapeEl {
    const s = get().style
    return makeShape(kind, at.x, at.y, { ...s, ...(kind === 'boundary' ? { fill: undefined } : kind === 'note' && s.fill === 'none' ? { fill: undefined } : {}), align: kind === 'table' ? 'left' : 'center' } as Partial<ShapeEl>)
  }

  private newLink(a: End, b: End): LinkEl {
    const s = get(), line = s.tool === 'line'
    return makeLink(a, b, { ...s.style, fill: 'none', fontSize: Math.min(s.style.fontSize, 15), ...s.link, ...(line ? { route: 'straight', headA: 'none', headB: 'none' } : {}) })
  }

  private newText(p: Pt) {
    if (!ensureLayer()) return
    const s = get().style
    const t: TextEl = makeText(p.x, p.y - s.fontSize * 0.7, '', { ...s, fill: 'none', align: 'left' })
    beginGesture()
    change((l) => [...l, t], { selection: [t.id], editing: t.id, tool: 'select' })
  }

  /** Cria ao lado uma forma já ligada: igual à atual ou, com `kind`, da forma pedida e com o mesmo estilo. */
  sprout(id: string, dir: Dir, kind?: ShapeKind) {
    const el = elements().find((x) => x.id === id)
    if (!isBox(el) || !ensureLayer()) return
    const next = this.freeSpot(el, dir, kind ? this.variant(el, kind) : ({ ...el, id: uid(), seed: newSeed(), text: '', group: undefined, goto: undefined } as BoxEl))
    const l = this.newLink({ x: el.x, y: el.y, id }, { x: next.x, y: next.y, id: next.id })
    // As tabelas já vêm com um texto de exemplo, que fica selecionado para trocar.
    som('conectar')
    change((els) => [...els, l, next], { selection: [next.id], editing: next.id })
  }

  private variant(el: BoxEl, kind: ShapeKind): BoxEl {
    if (el.type !== 'shape') return fit(this.newShape({ x: 0, y: 0 }, kind))
    const { stroke, fill, fillStyle, width, dash, finish, opacity, font, fontSize, textColor, layer } = el
    // Uma nota sem preenchimento não parece nota: nesse caso ela mantém a cor dela.
    return fit(makeShape(kind, 0, 0, { stroke, fill: kind === 'note' && fill === 'none' ? undefined : fill, fillStyle, width, dash, finish, opacity, font, fontSize, textColor, layer, align: kind === 'table' ? 'left' : 'center' }))
  }

  /** Coloca a forma nova alinhada à atual; se o lugar estiver ocupado, procura outro ao lado. */
  private freeSpot(el: BoxEl, dir: Dir, made: BoxEl): BoxEl {
    const v = VEC[dir], gap = v.x ? 90 : 70, c = center(el)
    const list = elements().filter((x) => isBox(x) && !x.off && !(x.type === 'shape' && x.kind === 'boundary')) as BoxEl[]
    const x = v.x > 0 ? el.x + el.w + gap : v.x < 0 ? el.x - gap - made.w : c.x - made.w / 2
    const y = v.y > 0 ? el.y + el.h + gap : v.y < 0 ? el.y - gap - made.h : c.y - made.h / 2
    for (let i = 0; i < 12; i++) {
      const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1), at = { ...made, x: x + (v.x ? 0 : k * (made.w + 40)), y: y + (v.x ? k * (made.h + 40) : 0) }
      if (!list.some((o) => intersects(inflate(boxBounds(o), 6), at))) return at
    }
    return { ...made, x, y }
  }

  /** Solta uma forma da biblioteca no quadro. */
  place(kind: ShapeEl['kind'], at: Pt) {
    const e = this.newShape(at, kind)
    insert([fit({ ...e, x: Math.round((at.x - e.w / 2) / GRID) * GRID, y: Math.round((at.y - e.h / 2) / GRID) * GRID })])
  }
}

const SIDES: { dir: Dir; u: number; v: number }[] = [{ dir: 'n', u: 0.5, v: 0 }, { dir: 'e', u: 1, v: 0.5 }, { dir: 's', u: 0.5, v: 1 }, { dir: 'w', u: 0, v: 0.5 }]

export const typing = (e: Event) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'color'].includes((t as HTMLInputElement).type)))
}
