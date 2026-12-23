import type { Pt, Rect } from './types'

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
export const center = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

export function rotate(p: Pt, c: Pt, angle: number): Pt {
  if (!angle) return p
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const dx = p.x - c.x, dy = p.y - c.y
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos }
}

export function rectOf(points: Pt[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of points) {
    if (p.x < x0) x0 = p.x
    if (p.y < y0) y0 = p.y
    if (p.x > x1) x1 = p.x
    if (p.y > y1) y1 = p.y
  }
  return points.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 }
}

export function union(rects: Rect[]): Rect {
  return rectOf(rects.flatMap((r) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }]))
}

export const inflate = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })
export const intersects = (a: Rect, b: Rect) =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
export const contains = (o: Rect, i: Rect) =>
  i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h
export const inRect = (p: Pt, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h

export function corners(r: Rect, angle = 0): Pt[] {
  const c = center(r)
  return [
    { x: r.x, y: r.y }, { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h },
  ].map((p) => rotate(p, c, angle))
}

export function inPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  if (!l2) return dist(p, a)
  const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2, 0, 1)
  return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
}

export function distToPolyline(p: Pt, line: Pt[], closed = false): number {
  let best = line.length === 1 ? dist(p, line[0]) : Infinity
  for (let i = 1; i < line.length; i++) best = Math.min(best, distToSegment(p, line[i - 1], line[i]))
  if (closed && line.length > 2) best = Math.min(best, distToSegment(p, line[line.length - 1], line[0]))
  return best
}

/** Último cruzamento do segmento `from`→`to` com o polígono: onde um conector sai da forma. */
export function exitPoint(from: Pt, to: Pt, poly: Pt[]): Pt | null {
  let best: Pt | null = null, bestT = -1
  const rx = to.x - from.x, ry = to.y - from.y
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], sx = poly[i].x - a.x, sy = poly[i].y - a.y
    const den = rx * sy - ry * sx
    if (Math.abs(den) < 1e-9) continue
    const t = ((a.x - from.x) * sy - (a.y - from.y) * sx) / den
    const u = ((a.x - from.x) * ry - (a.y - from.y) * rx) / den
    if (t >= 0 && t <= 1 && u >= -1e-9 && u <= 1 + 1e-9 && t > bestT) {
      bestT = t
      best = { x: from.x + rx * t, y: from.y + ry * t }
    }
  }
  return best
}

export function cubic(a: Pt, c1: Pt, c2: Pt, b: Pt, t: number): Pt {
  const m = 1 - t
  return {
    x: m * m * m * a.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * b.x,
    y: m * m * m * a.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * b.y,
  }
}

/** Ponto na metade do comprimento de uma polilinha. */
export function midpoint(line: Pt[]): Pt {
  let total = 0
  for (let i = 1; i < line.length; i++) total += dist(line[i - 1], line[i])
  let left = total / 2
  for (let i = 1; i < line.length; i++) {
    const d = dist(line[i - 1], line[i])
    if (d >= left && d > 0) {
      const t = left / d
      return { x: line[i - 1].x + (line[i].x - line[i - 1].x) * t, y: line[i - 1].y + (line[i].y - line[i - 1].y) * t }
    }
    left -= d
  }
  return line[0]
}
