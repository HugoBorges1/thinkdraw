import { Plus, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BoardInfo } from '../../electron/api'
import { labelRelation, openBoard, pickRelation, relate, saveMeta, unrelate } from '../boards'
import { edgesOf, NODE, placeBoards, type Edge } from '../core/graph'
import type { Pt } from '../core/types'
import { useApp } from '../state/store'
import { boardMenu } from './Home'
import { Thumb, type MenuState } from './parts'
import { rich } from './rich'
import { tr } from '../i18n'

type Drag = { k: 'pan'; at: Pt; cam: Pt } | { k: 'node'; id: string; at: Pt; from: Pt; moved: boolean } | { k: 'tie'; id: string; to: Pt; over: string | null }

/** Ponto em que a linha entre dois cartões encontra a borda do primeiro. */
function border(a: Pt, b: Pt): Pt {
  const c = { x: a.x + NODE.w / 2, y: a.y + NODE.h / 2 }, dx = b.x - a.x, dy = b.y - a.y
  if (!dx && !dy) return c
  const k = Math.min((NODE.w / 2 + 6) / Math.abs(dx || 1e-9), (NODE.h / 2 + 6) / Math.abs(dy || 1e-9))
  return { x: c.x + dx * k, y: c.y + dy * k }
}

export function BoardMap({ boards, all, openMenu }: { boards: BoardInfo[]; all: BoardInfo[]; openMenu: (m: MenuState) => void }) {
  const meta = useApp((s) => s.lib!.meta)
  const box = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null)
  const [cam, setCam] = useState({ x: 0, y: 0, z: 1 }), [live, setLive] = useState<{ id: string; p: Pt } | null>(null), [tie, setTie] = useState<Extract<Drag, { k: 'tie' }> | null>(null)
  const edges = useMemo(() => edgesOf(all, meta.relations), [all, meta.relations])
  const placed = useMemo(() => placeBoards(all, edges, meta.positions), [all, edges, meta.positions])
  const pos = live ? { ...placed, [live.id]: live.p } : placed
  const shown = new Set(boards.map((b) => b.id))

  const fit = () => {
    const r = box.current!.getBoundingClientRect(), ps = Object.values(placed)
    if (!ps.length) return
    const x0 = Math.min(...ps.map((p) => p.x)), y0 = Math.min(...ps.map((p) => p.y)), w = Math.max(...ps.map((p) => p.x)) + NODE.w - x0, h = Math.max(...ps.map((p) => p.y)) + NODE.h - y0
    const z = Math.min(1, Math.max(0.2, Math.min((r.width - 80) / w, (r.height - 80) / h)))
    setCam({ z, x: x0 + w / 2 - r.width / 2 / z, y: y0 + h / 2 - r.height / 2 / z })
  }
  // Depois de organizar, enquadra as posições novas, e não as de antes.
  const refit = useRef(true)
  useEffect(() => { if (refit.current) { refit.current = false; fit() } }, [placed])
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect(), p = { x: e.clientX - r.left, y: e.clientY - r.top }
      setCam((c) => {
        const z = Math.min(2, Math.max(0.15, c.z * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022)))
        return { z, x: c.x + p.x / c.z - p.x / z, y: c.y + p.y / c.z - p.y / z }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const world = (e: { clientX: number; clientY: number }): Pt => { const r = box.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / cam.z + cam.x, y: (e.clientY - r.top) / cam.z + cam.y } }
  const at = (p: Pt) => boards.find((b) => { const q = pos[b.id]; return p.x >= q.x && p.x <= q.x + NODE.w && p.y >= q.y && p.y <= q.y + NODE.h })?.id ?? null
  const start = (e: React.PointerEvent, d: Drag) => { if (e.button !== 0) return; e.stopPropagation(); drag.current = d; box.current!.setPointerCapture(e.pointerId) }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (d.k === 'pan') setCam((c) => ({ ...c, x: d.cam.x - (e.clientX - d.at.x) / c.z, y: d.cam.y - (e.clientY - d.at.y) / c.z }))
    else if (d.k === 'node') {
      if (!d.moved && Math.hypot(e.clientX - d.at.x, e.clientY - d.at.y) < 4) return
      d.moved = true
      setLive({ id: d.id, p: { x: Math.round(d.from.x + (e.clientX - d.at.x) / cam.z), y: Math.round(d.from.y + (e.clientY - d.at.y) / cam.z) } })
    } else { const to = world(e), over = at(to); Object.assign(d, { to, over: over === d.id ? null : over }); setTie({ ...d }) }
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d?.k === 'node') {
      if (!d.moved) void openBoard(d.id)
      // Guarda também os vizinhos: um cartão arrastado não pode reorganizar os outros.
      else if (live) saveMeta((m) => ({ ...m, positions: { ...placed, ...m.positions, [live.id]: live.p } }))
    }
    if (d?.k === 'tie' && d.over) {
      // Sem isso, a conexão nova faria o mapa inteiro mudar de lugar.
      saveMeta((m) => ({ ...m, positions: { ...placed, ...m.positions } }))
      relate(d.id, d.over)
    }
    setLive(null); setTie(null)
  }
  const cancel = () => { drag.current = null; setLive(null); setTie(null) }

  const line = (e: Edge) => { const a = border(pos[e.a], pos[e.b]), b = border(pos[e.b], pos[e.a]); return { a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } }
  const visible = edges.filter((e) => shown.has(e.a) && shown.has(e.b))
  return (
    <div className="map" ref={box} onPointerDown={(e) => start(e, { k: 'pan', at: { x: e.clientX, y: e.clientY }, cam })} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
      <div className="map-world" style={{ transform: `scale(${cam.z}) translate(${-cam.x}px, ${-cam.y}px)` }}>
        <svg className="map-lines" width="1" height="1" aria-hidden>
          <defs><marker id="ponta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></marker></defs>
          {visible.map((e) => { const l = line(e); return <path key={e.id} d={`M${l.a.x} ${l.a.y}L${l.b.x} ${l.b.y}`} className={e.made ? 'made' : ''} markerEnd={e.made ? undefined : 'url(#ponta)'} /> })}
          {tie && <path className="made" d={`M${pos[tie.id].x + NODE.w} ${pos[tie.id].y + NODE.h / 2}L${tie.to.x} ${tie.to.y}`} />}
        </svg>
        {boards.map((b) => (
          <div key={b.id} className={`node ${tie?.over === b.id ? 'over' : ''}`} style={{ left: pos[b.id].x, top: pos[b.id].y, width: NODE.w, height: NODE.h }}
            onPointerDown={(e) => start(e, { k: 'node', id: b.id, at: { x: e.clientX, y: e.clientY }, from: pos[b.id], moved: false })}
            onContextMenu={(e) => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY, items: [], extra: boardMenu(b, [], meta.favorites.includes(b.id)) }) }}>
            <span className="card-thumb" data-card={b.id}><Thumb board={b} /></span>
            <button type="button" className="node-name" onClick={(e) => { if (e.detail === 0) void openBoard(b.id) }}>{b.name}</button>
            <button type="button" className="tie" aria-label={tr('Conectar {nome} a outro board', { nome: b.name })} title={tr('Arraste até outro board para conectar')} onClick={(e) => { if (e.detail === 0) pickRelation(b) }} onPointerDown={(e) => start(e, { k: 'tie', id: b.id, to: world(e), over: null })}><Plus size={13} /></button>
          </div>
        ))}
        {visible.filter((e) => e.made).map((e) => {
          const { mid } = line(e), r = meta.relations.find((x) => x.id === e.id)!
          return <button key={e.id} type="button" className={`edge-label ${e.text ? '' : 'empty'}`} style={{ left: mid.x, top: mid.y }} aria-label={e.text || tr('Conexão sem nome')} onPointerDown={(ev) => ev.stopPropagation()}
            onClick={(ev) => { const c = ev.currentTarget.getBoundingClientRect(); openMenu({ x: c.left, y: c.bottom + 4, items: [], extra: [{ nome: e.text ? tr('Mudar o nome…') : tr('Dar um nome…'), run: () => labelRelation(r) }, { nome: tr('Desfazer conexão'), run: () => unrelate(r.id) }] }) }}>{e.text}</button>
        })}
      </div>
      <div className="map-help" onPointerDown={(e) => e.stopPropagation()}>
        <p>{rich(tr('Arraste o **+** de um board até outro para conectar. Setas mostram portais e ligações feitos nos desenhos.'))}</p>
        <button type="button" className="soft" onClick={() => { refit.current = true; saveMeta((m) => ({ ...m, positions: {} })) }}><Sparkles size={14} />{tr('Organizar')}</button>
        <button type="button" className="soft" onClick={fit}>{tr('Ver tudo')}</button>
      </div>
      {!all.length && <p className="nothing">{tr('Crie dois boards para começar a conectar.')}</p>}
    </div>
  )
}
