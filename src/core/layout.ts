import dagre from '@dagrejs/dagre'
import { Scene } from './scene'
import { SHAPES } from './shapes'
import { layoutText } from './text'
import type { BoxEl, El, LinkEl, ShapeEl } from './types'

export type Flow = 'LR' | 'TB' | 'RL' | 'BT'

/**
 * Organiza formas e conectores em camadas. `groups` liga o id de uma área aos ids que ela contém;
 * a área é redimensionada em volta do conteúdo.
 */
export function arrange(elements: El[], flow: Flow, groups = new Map<string, string[]>()): El[] {
  const scene = Scene.of(elements)
  const boxes = elements.filter((e): e is BoxEl => e.type !== 'link' && !groups.has(e.id))
  const ids = new Set(boxes.map((e) => e.id))
  const links = elements.filter((e): e is LinkEl => e.type === 'link' && !!e.a.id && !!e.b.id && ids.has(e.a.id) && ids.has(e.b.id))
  if (!boxes.length) return elements

  const g = new dagre.graphlib.Graph({ multigraph: true, compound: true })
  g.setGraph({ rankdir: flow, nodesep: 56, ranksep: 96, edgesep: 28, marginx: 0, marginy: 0 })
  g.setDefaultEdgeLabel(() => ({}))
  const extra = (e: BoxEl) => (e.type === 'shape' && SHAPES[e.kind].below && e.text ? scene.visual(e) : e)
  for (const e of boxes) { const r = extra(e); g.setNode(e.id, { width: r.w, height: r.h }) }
  for (const [id, kids] of groups) {
    g.setNode(id, {})
    for (const k of kids) if (ids.has(k) || groups.has(k)) g.setParent(k, id)
  }
  for (const l of links) {
    const t = l.text ? layoutText(l.text, l.font, l.fontSize, 220) : { width: 0, height: 0 }
    g.setEdge(l.a.id!, l.b.id!, { width: t.width + 8, height: t.height, labelpos: 'c' }, l.id)
  }
  dagre.layout(g)

  // Mantém o desenho perto de onde estava.
  const x0 = Math.min(...boxes.map((e) => e.x)), y0 = Math.min(...boxes.map((e) => e.y))
  const at = new Map<string, { x: number; y: number }>()
  for (const e of boxes) {
    const p = g.node(e.id), r = extra(e)
    at.set(e.id, { x: p.x - r.w / 2 + (e.x - r.x), y: p.y - r.h / 2 + (e.y - r.y) })
  }
  const nx = Math.min(...[...at.values()].map((p) => p.x)), ny = Math.min(...[...at.values()].map((p) => p.y))
  const moved = elements.map((e) => {
    const p = at.get(e.id)
    if (p) return { ...e, x: Math.round(p.x - nx + x0), y: Math.round(p.y - ny + y0) } as El
    if (e.type === 'link' && links.includes(e)) return { ...e, via: [] }
    return e
  })
  if (!groups.size) return moved

  const placed = Scene.of(moved)
  const areas = new Map<string, { x: number; y: number; w: number; h: number }>()
  const wrap = (id: string): { x: number; y: number; w: number; h: number } | null => {
    if (areas.has(id)) return areas.get(id)!
    const rects = groups.get(id)!.map((k) => (groups.has(k) ? wrap(k) : placed.map.has(k) ? placed.visual(placed.map.get(k)!) : null)).filter((r) => !!r)
    if (!rects.length) return null
    const x = Math.min(...rects.map((r) => r.x)) - 24, y = Math.min(...rects.map((r) => r.y)) - 46
    const r = { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) + 24 - x, h: Math.max(...rects.map((r) => r.y + r.h)) + 24 - y }
    areas.set(id, r)
    return r
  }
  return moved.map((e) => (groups.has(e.id) && wrap(e.id) ? ({ ...e, ...wrap(e.id)! } as ShapeEl) : e))
}
