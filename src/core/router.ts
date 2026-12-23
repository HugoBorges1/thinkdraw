import type { Pt, Rect } from './types'

export type Dir = 'n' | 's' | 'e' | 'w'
export const VEC: Record<Dir, Pt> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } }
const DIRS: Dir[] = ['n', 'e', 's', 'w']
const STUB = 22
const CLEAR = 18
const BEND = 60

const uniq = (v: number[]) => [...new Set(v.map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b)

function crosses(a: Pt, b: Pt, r: Rect): boolean {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  return x1 > r.x && x0 < r.x + r.w && y1 > r.y && y0 < r.y + r.h
}

/** Remove pontos repetidos e colineares. */
export function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of pts) {
    const q = out[out.length - 1]
    if (q && Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) < 0.01) continue
    const o = out[out.length - 2]
    if (o && q && ((Math.abs(o.x - q.x) < 0.01 && Math.abs(q.x - p.x) < 0.01) || (Math.abs(o.y - q.y) < 0.01 && Math.abs(q.y - p.y) < 0.01))) out.pop()
    out.push(p)
  }
  return out
}

/**
 * Caminho em ângulos retos entre dois pontos, desviando de obstáculos.
 * A* sobre uma grade esparsa formada pelas bordas dos obstáculos; cada curva tem custo.
 * `bias` adianta ou atrasa a curva do meio, para setas vizinhas não andarem uma sobre a outra.
 */
export function routeOrtho(a: Pt, da: Dir | null, b: Pt, db: Dir | null, blocks: Rect[], bias = 0): Pt[] {
  const s = da ? { x: a.x + VEC[da].x * STUB, y: a.y + VEC[da].y * STUB } : a
  const t = db ? { x: b.x + VEC[db].x * STUB, y: b.y + VEC[db].y * STUB } : b
  const has = (r: Rect, p: Pt) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h
  const obs = blocks
    .map((r) => ({ x: r.x - CLEAR, y: r.y - CLEAR, w: r.w + 2 * CLEAR, h: r.h + 2 * CLEAR }))
    .filter((r) => !has(r, s) && !has(r, t))

  const flat = da ? da === 'e' || da === 'w' : db ? db === 'e' || db === 'w' : Math.abs(t.x - s.x) >= Math.abs(t.y - s.y)
  const middle = (p: number, q: number) => {
    const m = (p + q) / 2 + bias * (Math.sign(q - p) || 1)
    return Math.min(Math.max(p, q), Math.max(Math.min(p, q), m))
  }
  const mx = middle(s.x, t.x), my = middle(s.y, t.y)
  const xs = [s.x, t.x, mx], ys = [s.y, t.y, my]
  for (const r of obs) { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h) }
  const X = uniq(xs), Y = uniq(ys), W = X.length
  const near = (list: number[], v: number) => list.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs(list[bi] - v) ? i : bi), 0)
  const start = near(Y, s.y) * W + near(X, s.x), goal = near(Y, t.y) * W + near(X, t.x)

  const size = W * Y.length * 4
  const cost = new Float64Array(size).fill(Infinity)
  const from = new Int32Array(size).fill(-1)
  const done = new Uint8Array(size)
  const heap: [number, number][] = []
  const push = (f: number, k: number) => {
    let i = heap.push([f, k]) - 1
    while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p }
    heap[i] = [f, k]
  }
  const pop = () => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++
        if (heap[c][0] >= last[0]) break
        heap[i] = heap[c]; i = c
      }
      heap[i] = last
    }
    return top
  }
  const guess = (node: number) => Math.abs(X[node % W] - t.x) + Math.abs(Y[(node / W) | 0] - t.y)
  DIRS.forEach((d, i) => {
    if (da && d !== da) return
    cost[start * 4 + i] = 0
    push(guess(start), start * 4 + i)
  })
  const wanted = db ? (DIRS.indexOf(db) + 2) % 4 : -1

  let end = -1
  while (heap.length) {
    const [, key] = pop()
    if (done[key]) continue
    done[key] = 1
    const node = key >> 2, dir = key & 3
    if (node === goal) { end = key; break }
    const cx = node % W, cy = (node / W) | 0
    for (let d = 0; d < 4; d++) {
      if (d === (dir + 2) % 4) continue
      const nx = cx + VEC[DIRS[d]].x, ny = cy + VEC[DIRS[d]].y
      if (nx < 0 || ny < 0 || nx >= W || ny >= Y.length) continue
      const p = { x: X[cx], y: Y[cy] }, q = { x: X[nx], y: Y[ny] }
      if (obs.some((r) => crosses(p, q, r))) continue
      const next = ny * W + nx
      let c = cost[key] + Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + (d === dir ? 0 : BEND + 0.05 * (flat ? Math.abs(p.x - mx) : Math.abs(p.y - my)))
      if (next === goal && wanted >= 0 && d !== wanted) c += d === (wanted + 2) % 4 ? BEND * 4 : BEND
      const k = next * 4 + d
      if (c < cost[k]) { cost[k] = c; from[k] = key; push(c + guess(next), k) }
    }
  }

  if (end < 0) {
    const m = (s.x + t.x) / 2
    return simplify([a, s, { x: m, y: s.y }, { x: m, y: t.y }, t, b])
  }
  const mid: Pt[] = []
  for (let k = end; k >= 0; k = from[k]) mid.push({ x: X[(k >> 2) % W], y: Y[((k >> 2) / W) | 0] })
  return simplify([a, ...mid.reverse(), b])
}
