import dagre from '@dagrejs/dagre'
import type { BoardInfo, Relation } from '../../electron/api'
import type { Pt } from './types'

export const NODE = { w: 200, h: 156 }
/** `made` = conexão criada no mapa; as outras vêm de portais e atalhos dentro dos desenhos. */
export interface Edge { id: string; a: string; b: string; text: string; made: boolean }

export function edgesOf(boards: readonly BoardInfo[], relations: readonly Relation[]): Edge[] {
  const ids = new Set(boards.map((b) => b.id))
  const made = relations.filter((r) => ids.has(r.a) && ids.has(r.b)).map((r) => ({ ...r, made: true }))
  const drawn = boards.flatMap((b) => b.links.filter((to) => ids.has(to) && to !== b.id).map((to) => ({ id: `${b.id}>${to}`, a: b.id, b: to, text: '', made: false })))
  return [...drawn, ...made]
}

/** Vizinhos de um board: quem ele cita, quem o cita e quem foi ligado a ele no mapa. */
export function neighbours(id: string, boards: readonly BoardInfo[], relations: readonly Relation[]) {
  const by = new Map(boards.map((b) => [b.id, b])), pick = (l: string[]) => [...new Set(l)].map((x) => by.get(x)).filter((b): b is BoardInfo => !!b && b.id !== id)
  return {
    to: pick(by.get(id)?.links ?? []),
    from: pick(boards.filter((b) => b.links.includes(id)).map((b) => b.id)),
    made: relations.filter((r) => r.a === id || r.b === id).flatMap((r) => { const b = by.get(r.a === id ? r.b : r.a); return b ? [{ relation: r, board: b }] : [] }),
  }
}

/** Posição de cada board no mapa. Quem já foi arrastado fica onde está; o resto se organiza em volta. */
export function placeBoards(boards: readonly BoardInfo[], edges: readonly Edge[], saved: Record<string, Pt>): Record<string, Pt> {
  const out: Record<string, Pt> = {}
  for (const b of boards) if (saved[b.id]) out[b.id] = saved[b.id]
  const free = boards.filter((b) => !out[b.id])
  if (!free.length) return out
  const ids = new Set(free.map((b) => b.id)), mine = edges.filter((e) => ids.has(e.a) && ids.has(e.b)), tied = new Set(mine.flatMap((e) => [e.a, e.b]))
  let bottom = Object.values(out).reduce((m, p) => Math.max(m, p.y + NODE.h + 70), 0)
  if (tied.size) {
    const g = new dagre.graphlib.Graph({ multigraph: true })
    g.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 130 })
    g.setDefaultEdgeLabel(() => ({}))
    for (const id of tied) g.setNode(id, { width: NODE.w, height: NODE.h })
    for (const e of mine) g.setEdge(e.a, e.b, {}, e.id)
    dagre.layout(g)
    let low = 0
    for (const id of tied) { const p = g.node(id); out[id] = { x: Math.round(p.x - NODE.w / 2), y: Math.round(p.y - NODE.h / 2 + bottom) }; low = Math.max(low, out[id].y + NODE.h) }
    bottom = low + 70
  }
  const loose = free.filter((b) => !tied.has(b.id)), cols = Math.max(3, Math.min(6, Math.ceil(Math.sqrt(loose.length * 1.6))))
  loose.forEach((b, i) => { out[b.id] = { x: (i % cols) * (NODE.w + 56), y: bottom + Math.floor(i / cols) * (NODE.h + 56) } })
  return out
}
