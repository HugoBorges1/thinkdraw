import { center, corners, cubic, dist, distToPolyline, exitPoint, inflate, inPolygon, inRect, intersects, midpoint, rectOf, rotate } from './geometry'
import { routeOrtho, VEC, type Dir } from './router'
import { below, shapeGeo, SHAPES } from './shapes'
import { layoutText } from './text'
import type { BoxEl, El, End, LinkEl, Pt, Rect } from './types'

export interface LinkGeo {
  /** Traçado como caminho SVG, já recuado para as pontas cheias. */
  d: string
  /** Traçado aproximado por segmentos, para cliques e medidas. */
  line: Pt[]
  a: Pt
  b: Pt
  /** Direção em que cada ponta aponta (para fora da linha). */
  angA: number
  angB: number
  mid: Pt
  label: Rect | null
}

export const LABEL_WIDTH = 220
const GAP = 5
const n = (v: number) => Math.round(v * 100) / 100

export const isBox = (e: El | undefined): e is BoxEl => !!e && e.type !== 'link'

/** Texto que fica embaixo do elemento, em coordenadas locais. */
export function labelBelow(e: BoxEl): Rect | null {
  if (e.type === 'icon') return below(e.w, e.h)
  return e.type === 'shape' && SHAPES[e.kind].below ? shapeGeo(e.kind, e.w, e.h).text : null
}

/** Contorno da forma em coordenadas do quadro. */
export function outlineOf(e: BoxEl, grow = 0): Pt[] {
  const c = center(e)
  const local = e.type === 'shape' ? shapeGeo(e.kind, e.w, e.h).outline : corners({ x: 0, y: 0, w: e.w, h: e.h })
  const sx = e.w ? (e.w + 2 * grow) / e.w : 1, sy = e.h ? (e.h + 2 * grow) / e.h : 1
  return local.map((p) => rotate({ x: c.x + (p.x - e.w / 2) * sx, y: c.y + (p.y - e.h / 2) * sy }, c, e.angle))
}

export const boxBounds = (e: BoxEl): Rect => (e.angle ? rectOf(corners(e, e.angle)) : { x: e.x, y: e.y, w: e.w, h: e.h })

export function anchorPoint(e: BoxEl, u: number, v: number): Pt {
  return rotate({ x: e.x + u * e.w, y: e.y + v * e.h }, center(e), e.angle)
}

const SIDE_UV: Record<Dir, [number, number]> = { n: [0.5, 0], s: [0.5, 1], e: [1, 0.5], w: [0, 0.5] }

/** Ponto de saída num dos lados, encostado no contorno real da forma. `slide` corre ao longo do lado. */
export function sidePoint(e: BoxEl, dir: Dir, slide = 0): Pt {
  const r = boxBounds(e), v = VEC[dir], m = center(e), c = v.x ? { x: m.x, y: m.y + slide } : { x: m.x + slide, y: m.y }
  const far = { x: c.x + v.x * (r.w + 10), y: c.y + v.y * (r.h + 10) }
  return exitPoint(c, far, outlineOf(e)) ?? anchorPoint(e, ...SIDE_UV[dir])
}

function sideOf(e: BoxEl, u: number, v: number): Dir {
  const p = anchorPoint(e, u, v), r = boxBounds(e)
  const d: [number, Dir][] = [
    [Math.abs(p.y - r.y), 'n'], [Math.abs(p.y - r.y - r.h), 's'], [Math.abs(p.x - r.x), 'w'], [Math.abs(p.x - r.x - r.w), 'e'],
  ]
  return d.sort((x, y) => x[0] - y[0])[0][1]
}

/** Lados mais naturais para ligar duas áreas. */
export function pickSides(a: Rect, b: Rect): [Dir, Dir] {
  const gx = Math.max(b.x - a.x - a.w, a.x - b.x - b.w)
  const gy = Math.max(b.y - a.y - a.h, a.y - b.y - b.h)
  const ca = center(a), cb = center(b)
  const horizontal = gx >= 0 && gy >= 0 ? gx >= gy : gx >= gy
  if (horizontal) return cb.x >= ca.x ? ['e', 'w'] : ['w', 'e']
  return cb.y >= ca.y ? ['s', 'n'] : ['n', 's']
}

const shift = (p: Pt, d: Dir, by: number): Pt => ({ x: p.x + VEC[d].x * by, y: p.y + VEC[d].y * by })
const pathOf = (pts: Pt[]) => 'M' + pts.map((p) => `${n(p.x)} ${n(p.y)}`).join('L')

function roundedPath(pts: Pt[], radius: number): string {
  let d = `M${n(pts[0].x)} ${n(pts[0].y)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const r = Math.min(radius, dist(p, a) / 2, dist(p, b) / 2)
    const da = dist(p, a) || 1, db = dist(p, b) || 1
    const s = { x: p.x + ((a.x - p.x) / da) * r, y: p.y + ((a.y - p.y) / da) * r }
    const e = { x: p.x + ((b.x - p.x) / db) * r, y: p.y + ((b.y - p.y) / db) * r }
    const k = 0.4477
    d += `L${n(s.x)} ${n(s.y)}C${n(p.x + (s.x - p.x) * k)} ${n(p.y + (s.y - p.y) * k)} ${n(p.x + (e.x - p.x) * k)} ${n(p.y + (e.y - p.y) * k)} ${n(e.x)} ${n(e.y)}`
  }
  const z = pts[pts.length - 1]
  return d + `L${n(z.x)} ${n(z.y)}`
}

/** Quanto a linha recua para não atravessar uma ponta cheia. */
function trimFor(head: LinkEl['headA'], width: number): number {
  const s = headSize(width)
  return head === 'triangle' ? s * 0.8 : head === 'diamond' ? s * 1.5 : head === 'dot' ? s * 0.6 : 0
}
export const headSize = (width: number) => 8 + width * 2.2

function pull(p: Pt, toward: Pt, by: number): Pt {
  const d = dist(p, toward)
  if (!by || d <= by + 1) return p
  return { x: p.x + ((toward.x - p.x) / d) * by, y: p.y + ((toward.y - p.y) / d) * by }
}

/** Lugar de cada ponta quando várias setas dividem o mesmo lado de uma forma. */
interface Port { sa: Dir; sb: Dir; oa: number; ob: number; bias: number; na: number; nb: number }
const PORT_GAP = 26
const LANE = 12

function sidesOf(l: LinkEl, ra: Rect, rb: Rect): [Dir, Dir] {
  const first = l.via[0], last = l.via[l.via.length - 1]
  return [pickSides(ra, first ? { ...first, w: 0, h: 0 } : rb)[0], pickSides(rb, last ? { ...last, w: 0, h: 0 } : ra)[0]]
}

let linkCache = new WeakMap<LinkEl, { key: string; geo: LinkGeo }>()
let sceneCache = new WeakMap<readonly El[], Scene>()
export const forgetScenes = () => { linkCache = new WeakMap(); sceneCache = new WeakMap() }

export class Scene {
  readonly map = new Map<string, El>()
  private geos = new Map<string, LinkGeo>()
  private ports: Map<string, Port> | null = null

  private constructor(readonly elements: readonly El[]) {
    for (const e of elements) this.map.set(e.id, e)
  }

  static of(elements: readonly El[]): Scene {
    let s = sceneCache.get(elements)
    if (!s) sceneCache.set(elements, (s = new Scene(elements)))
    return s
  }

  box(id: string | undefined): BoxEl | undefined {
    const e = id ? this.map.get(id) : undefined
    return isBox(e) ? e : undefined
  }

  private portOf(l: LinkEl): Port {
    if (!this.ports) this.ports = this.placePorts()
    return this.ports.get(l.id)!
  }

  private placePorts(): Map<string, Port> {
    const out = new Map<string, Port>()
    const sides = new Map<string, { l: LinkEl; end: 'a' | 'b'; to: number; box: BoxEl; dir: Dir }[]>()
    for (const l of this.elements) {
      if (l.type !== 'link') continue
      // Setas ocultas não reservam lugar ao lado das visíveis.
      const A = this.box(l.a.id), B = this.box(l.b.id)
      const ra = A ? boxBounds(A) : { ...l.a, w: 0, h: 0 }, rb = B ? boxBounds(B) : { ...l.b, w: 0, h: 0 }
      const [sa, sb] = sidesOf(l, ra, rb)
      out.set(l.id, { sa, sb, oa: 0, ob: 0, bias: 0, na: 1, nb: 1 })
      if (l.route !== 'ortho' || l.off) continue
      const add = (end: 'a' | 'b', box: BoxEl | undefined, dir: Dir, other: Rect) => {
        if (!box || l[end].u !== undefined) return
        const key = box.id + dir, to = VEC[dir].x ? center(other).y : center(other).x
        const list = sides.get(key)
        if (list) list.push({ l, end, to, box, dir })
        else sides.set(key, [{ l, end, to, box, dir }])
      }
      add('a', A, sa, rb)
      add('b', B, sb, ra)
    }
    for (const list of sides.values()) {
      const n = list.length, { box, dir } = list[0], r = boxBounds(box), size = VEC[dir].x ? r.h : r.w, mid = VEC[dir].x ? center(r).y : center(r).x
      if (n < 2) continue
      list.sort((p, q) => p.to - q.to)
      const gap = Math.min(PORT_GAP, (size * 0.66) / (n - 1))
      list.forEach((p, i) => {
        const port = out.get(p.l.id)!, k = i - (n - 1) / 2, before = p.to < mid
        // Curvas aninhadas: quem vai mais longe vira primeiro na saída e por último na chegada.
        if (p.end === 'a') { port.oa = k * gap; port.na = n; port.bias += (before ? k : -k) * LANE } else { port.ob = k * gap; port.nb = n; port.bias += (before ? -k : k) * LANE }
      })
    }
    return out
  }

  link(l: LinkEl): LinkGeo {
    const hit = this.geos.get(l.id)
    if (hit) return hit
    const A = this.box(l.a.id), B = this.box(l.b.id)
    const blocks = l.route === 'ortho' ? this.obstacles(l, A, B) : []
    const sig = (r: Rect & { angle?: number }) => `${r.x},${r.y},${r.w},${r.h},${r.angle ?? 0}`
    const port = this.portOf(l)
    const key = `${port.oa},${port.ob},${port.bias},${port.na},${port.nb}|` + [A, B, ...blocks].map((e) => (e ? sig(e) + ('kind' in e ? e.kind : '') : '-')).join('|')
    const old = linkCache.get(l)
    const geo = old?.key === key ? old.geo : computeLink(l, A, B, blocks, port)
    linkCache.set(l, { key, geo })
    this.geos.set(l.id, geo)
    return geo
  }

  /** Formas no caminho de um conector. Áreas que contêm uma das pontas não atrapalham. */
  private obstacles(l: LinkEl, A?: BoxEl, B?: BoxEl): Rect[] {
    const ra = A ? boxBounds(A) : { ...l.a, w: 0, h: 0 }, rb = B ? boxBounds(B) : { ...l.b, w: 0, h: 0 }
    const zone = inflate(rectOf([...corners(ra), ...corners(rb)]), 30)
    const ca = center(ra), cb = center(rb)
    const others: Rect[] = []
    for (const e of this.elements) {
      if (e.off || e.type === 'link' || e.type === 'draw' || e.type === 'text' || e === A || e === B || (e.type === 'shape' && e.kind === 'boundary')) continue
      const r = boxBounds(e)
      if (intersects(r, zone) && !inRect(ca, r) && !inRect(cb, r)) others.push(r)
    }
    others.sort((p, q) => dist(center(p), center(zone)) - dist(center(q), center(zone)))
    return [A && ra, B && rb].filter((r): r is Rect => !!r).concat(others.slice(0, 14))
  }

  /** Recorte da cena: a ponta ligada a algo que ficou de fora passa a valer pela posição em que está agora. */
  extract(list: readonly El[]): El[] {
    const ids = new Set(list.map((e) => e.id))
    return list.map((e) => {
      if (e.type !== 'link') return e
      const loose = (p: End) => !!p.id && !ids.has(p.id)
      if (!loose(e.a) && !loose(e.b)) return e
      const g = this.link(e)
      return { ...e, a: loose(e.a) ? { ...g.a } : e.a, b: loose(e.b) ? { ...g.b } : e.b }
    })
  }

  bounds(e: El): Rect {
    if (e.type !== 'link') return boxBounds(e)
    const g = this.link(e), r = rectOf(g.line)
    return g.label ? rectOf([...corners(r), ...corners(g.label)]) : r
  }

  /** Área visível, incluindo textos que ficam fora da forma. */
  visual(e: El): Rect {
    const r = this.bounds(e)
    const t = isBox(e) && 'text' in e && e.text ? labelBelow(e) : null
    if (t && isBox(e) && 'text' in e) {
      const l = layoutText(e.text, e.font, e.fontSize, t.w)
      return rectOf([...corners(r), ...corners({ x: e.x + e.w / 2 - l.width / 2, y: e.y + t.y, w: l.width, h: l.height })])
    }
    return inflate(r, e.type === 'link' ? headSize(e.width) : e.width / 2 + 2)
  }

  /** 2 = acerto direto; 1 = interior vazio; 0 = fora. */
  hit(e: El, p: Pt, tol: number): 0 | 1 | 2 {
    if (e.type === 'link') {
      const g = this.link(e)
      return (g.label && inRect(p, g.label)) || distToPolyline(p, g.line) <= tol + e.width / 2 ? 2 : 0
    }
    if (!inRect(p, inflate(this.visual(e), tol))) return 0
    const c = center(e), q = rotate(p, c, -e.angle)
    const local = { x: q.x - e.x, y: q.y - e.y }
    const low = 'text' in e && e.text ? labelBelow(e) : null
    if (low && 'text' in e) {
      const l = layoutText(e.text, e.font, e.fontSize, low.w)
      if (inRect(local, { x: e.w / 2 - l.width / 2, y: low.y, w: l.width, h: l.height })) return 2
    }
    if (e.type === 'text' || e.type === 'image' || e.type === 'icon' || e.type === 'board') return inRect(q, inflate(e, 2)) ? 2 : 0
    if (e.type === 'draw') {
      const sx = e.w / (e.bw || 1), sy = e.h / (e.bh || 1)
      const line = e.pts.map(([x, y]) => ({ x: e.x + x * sx, y: e.y + y * sy }))
      return distToPolyline(q, line) <= tol + e.width ? 2 : 0
    }
    const geo = shapeGeo(e.kind, e.w, e.h)
    const edge = distToPolyline(local, geo.outline, true) <= tol + e.width / 2
    if (e.kind === 'boundary') {
      const w = layoutText(e.text, e.font, e.fontSize, geo.text.w, true).width
      return edge || (e.text && inRect(local, { ...geo.text, w: w + 6 })) ? 2 : 0
    }
    if (edge) return 2
    return inPolygon(local, geo.outline) ? (e.fill === 'none' && !e.text ? 1 : 2) : 0
  }

  /** Elemento sob o ponteiro: o mais alto, mas uma forma vazia cede a vez ao que está atrás dela. */
  at(p: Pt, tol: number, accept: (e: El) => boolean = () => true): El | null {
    let weak: El | null = null
    for (let i = this.elements.length - 1; i >= 0; i--) {
      const e = this.elements[i]
      if (e.off || !accept(e)) continue
      const h = this.hit(e, p, tol)
      if (h === 2) return e
      if (h === 1) weak ??= e
    }
    return weak
  }
}

function endInfo(end: End, el: BoxEl | undefined, side: Dir, slide: number): { p: Pt; dir: Dir | null } {
  if (!el) return { p: { x: end.x, y: end.y }, dir: null }
  if (end.u !== undefined && end.v !== undefined) return { p: anchorPoint(el, end.u, end.v), dir: sideOf(el, end.u, end.v) }
  return { p: sidePoint(el, side, slide), dir: side }
}

function computeLink(l: LinkEl, A: BoxEl | undefined, B: BoxEl | undefined, blocks: Rect[], port: Port): LinkGeo {
  const ra = A ? boxBounds(A) : { ...l.a, w: 0, h: 0 }, rb = B ? boxBounds(B) : { ...l.b, w: 0, h: 0 }
  const last = l.via[l.via.length - 1]
  let ea = endInfo(l.a, A, port.sa, port.oa)
  const eb = endInfo(l.b, B, port.sb, port.ob)
  const tA = trimFor(l.headA, l.width), tB = trimFor(l.headB, l.width)
  let line: Pt[], d: string, a: Pt, b: Pt

  if (l.route === 'ortho') {
    if (!l.via.length && A && ea.dir && eb.dir && l.a.u === undefined && l.b.u === undefined) {
      // Quase alinhados: uma reta fica melhor que um degrau pequeno.
      const flat = !!VEC[ea.dir].x, off = flat ? eb.p.y - ea.p.y : eb.p.x - ea.p.x, size = flat ? ra.h : ra.w
      if (VEC[ea.dir].x === -VEC[eb.dir].x && off && Math.abs(off) <= (port.na > 1 ? 13 : size * 0.3) && Math.abs(port.oa + off) < size * 0.4) ea = endInfo(l.a, A, port.sa, port.oa + off)
    }
    a = ea.dir ? shift(ea.p, ea.dir, GAP) : ea.p
    b = eb.dir ? shift(eb.p, eb.dir, GAP) : eb.p
    const stops = [a, ...l.via, b]
    line = []
    for (let i = 1; i < stops.length; i++) {
      line.push(...routeOrtho(stops[i - 1], i === 1 ? ea.dir : null, stops[i], i === stops.length - 1 ? eb.dir : null, blocks, port.bias))
    }
    const all = simplifyKeep(line)
    line = all
    const cut = [...all]
    cut[0] = pull(all[0], all[1] ?? all[0], tA)
    cut[cut.length - 1] = pull(all[all.length - 1], all[all.length - 2] ?? all[0], tB)
    d = roundedPath(cut, 12)
  } else if (l.route === 'curve' && !l.via.length) {
    a = ea.dir ? shift(ea.p, ea.dir, GAP) : ea.p
    b = eb.dir ? shift(eb.p, eb.dir, GAP) : eb.p
    const [sa, sb] = pickSides(ra, rb)
    const reach = Math.max(30, Math.min(160, dist(a, b) * 0.45))
    const c1 = shift(a, ea.dir ?? sa, reach), c2 = shift(b, eb.dir ?? sb, reach)
    line = Array.from({ length: 25 }, (_, i) => cubic(a, c1, c2, b, i / 24))
    const p = pull(a, c1, tA), q = pull(b, c2, tB)
    d = `M${n(p.x)} ${n(p.y)}C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(q.x)} ${n(q.y)}`
  } else {
    // Reta (ou curva com pontos): sai pelo contorno, mirando o próximo ponto.
    const ca = A && l.a.u === undefined ? center(ra) : ea.p, cb = B && l.b.u === undefined ? center(rb) : eb.p
    const nextA = l.via[0] ?? cb, nextB = last ?? ca
    a = A && l.a.u === undefined ? exitPoint(ca, nextA, outlineOf(A, GAP)) ?? ca : ea.p
    b = B && l.b.u === undefined ? exitPoint(cb, nextB, outlineOf(B, GAP)) ?? cb : eb.p
    const pts = [a, ...l.via, b]
    const cut = [...pts]
    cut[0] = pull(a, pts[1], tA)
    cut[cut.length - 1] = pull(b, pts[pts.length - 2], tB)
    if (l.route === 'curve') {
      line = []
      d = `M${n(cut[0].x)} ${n(cut[0].y)}`
      for (let i = 0; i < cut.length - 1; i++) {
        const p0 = cut[i - 1] ?? cut[i], p1 = cut[i], p2 = cut[i + 1], p3 = cut[i + 2] ?? p2
        const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
        const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
        d += `C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(p2.x)} ${n(p2.y)}`
        for (let k = i ? 1 : 0; k <= 12; k++) line.push(cubic(p1, c1, c2, p2, k / 12))
      }
      line[0] = a
      line[line.length - 1] = b
    } else {
      line = pts
      d = pathOf(cut)
    }
  }

  const back = (list: Pt[]) => list.find((p) => dist(p, list[0]) > 3) ?? list[list.length - 1]
  const pa = back(line), pb = back([...line].reverse())
  const mid = l.route === 'ortho' && !l.via.length ? labelSpot(l, line, port) : midpoint(line)
  let label: Rect | null = null
  if (l.text) {
    const t = layoutText(l.text, l.font, l.fontSize, LABEL_WIDTH)
    label = { x: mid.x - t.width / 2 - 6, y: mid.y - t.height / 2 - 2, w: t.width + 12, h: t.height + 4 }
  }
  return { d, line, a, b, angA: Math.atan2(a.y - pa.y, a.x - pa.x), angB: Math.atan2(b.y - pb.y, b.x - pb.x), mid, label }
}

/** Centro do trecho mais livre para o rótulo: longe do tronco que a seta divide com as vizinhas. */
function labelSpot(l: LinkEl, line: Pt[], port: Port): Pt {
  const t = layoutText(l.text || ' ', l.font, l.fontSize, LABEL_WIDTH)
  const segs = line.slice(1).map((b, i) => {
    const a = line[i], flat = Math.abs(a.y - b.y) < 0.5
    return { a, b, room: dist(a, b) - (flat ? t.width + 30 : t.height + 26), len: dist(a, b) }
  })
  const fits = segs.filter((s) => s.room >= 0)
  const pick = !fits.length ? segs.reduce((x, y) => (y.len > x.len ? y : x))
    : port.na > port.nb ? fits[fits.length - 1] : port.nb > port.na ? fits[0] : fits.reduce((x, y) => (y.len > x.len ? y : x))
  return { x: (pick.a.x + pick.b.x) / 2, y: (pick.a.y + pick.b.y) / 2 }
}

function simplifyKeep(pts: Pt[]): Pt[] {
  const out = pts.filter((p, i) => !i || dist(p, pts[i - 1]) > 0.5)
  return out.length > 1 ? out : [pts[0], pts[pts.length - 1]]
}
