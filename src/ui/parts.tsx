import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { act, canRun, type Action } from '../actions'
import type { BoardInfo } from '../../electron/api'
import { thumbUrl } from '../boards'
import { shapeGeo, SHAPES } from '../core/shapes'
import { toSvg } from '../core/svg'
import { TEMPLATES, type Template } from '../core/templates'
import type { ShapeKind } from '../core/types'
import { som } from '../sound/engine'
import { useApp } from '../state/store'
import { useLeave } from './motion'

export const keyLabel = (k: string) => k.replace('Delete', 'Del')

export function ShapeIcon({ kind, size = 28 }: { kind: ShapeKind; size?: number }) {
  const { w, h } = SHAPES[kind], k = (size - 3) / Math.max(w, h)
  const sw = Math.max(10, w * k), sh = Math.max(10, h * k)
  // Desenha maior e reduz: os detalhes internos têm medidas mínimas.
  const f = kind === 'table' || kind === 'component' || kind === 'browser' || kind === 'server' ? 3 : 1.6
  const g = shapeGeo(kind, sw * f, sh * f)
  return (
    <svg width={size} height={size} viewBox={`${-(size - sw) * f / 2} ${-(size - sh) * f / 2} ${size * f} ${size * f}`} fill="none" stroke="currentColor" strokeWidth={1.5 * f} strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d={g.main} strokeDasharray={kind === 'boundary' ? '6 5' : undefined} />
      {g.details && <path d={g.details} />}
      {g.solid && <path d={g.solid} fill="currentColor" stroke="none" />}
      {kind === 'table' && <path d={`M0 ${sh * f * 0.28}L${sw * f} ${sh * f * 0.28}M${sw * f * 0.12} ${sh * f * 0.52}L${sw * f * 0.7} ${sh * f * 0.52}M${sw * f * 0.12} ${sh * f * 0.76}L${sw * f * 0.55} ${sh * f * 0.76}`} />}
    </svg>
  )
}

export function IconButton({ label, keys, active, disabled, onClick, children, className = '', som: own }: {
  label: string; keys?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; className?: string; /** Som próprio; vazio cala o clique. */ som?: string
}) {
  return (
    <button type="button" data-som={own} className={`icon-btn ${className}`} aria-label={label} aria-pressed={active} title={keys ? `${label}  (${keyLabel(keys)})` : label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

export interface MenuState { x: number; y: number; items: (string | null)[]; up?: boolean; extra?: ({ nome: string; run: () => void; on?: boolean } | null)[] }

/** Menu de comandos. `null` separa grupos. */
export function Menu({ menu, close }: { menu: MenuState; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, { opacity: 0 }, 90)
  useEffect(() => som('menu'), [menu])
  useEffect(() => {
    const el = ref.current!, r = el.getBoundingClientRect()
    el.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - r.width - 8))}px`
    el.style.top = `${Math.max(8, Math.min(menu.up ? menu.y - r.height : menu.y, innerHeight - r.height - 8))}px`
    el.querySelector('button')?.focus({ preventScroll: true })
    const out = (e: PointerEvent) => { if (!el.contains(e.target as Node)) close() }
    addEventListener('pointerdown', out, true)
    addEventListener('blur', close)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('blur', close) }
  }, [menu, close])
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') { close(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLButtonElement)
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
  }
  const go = (run: () => void) => { close(); run() }
  return (
    <div ref={ref} className="menu" role="menu" onKeyDown={keys} style={{ left: menu.x, top: menu.y, transformOrigin: menu.up ? '0 100%' : '0 0' }}>
      {menu.items.map((id, i) => {
        if (!id) return <hr key={i} />
        const a: Action = act[id]
        return (
          <button key={id} type="button" role="menuitem" disabled={!canRun(a)} onClick={() => go(a.run)}>
            <span>{a.nome}</span>{a.keys && <kbd>{keyLabel(a.keys[0])}</kbd>}
          </button>
        )
      })}
      {menu.items.length && menu.extra?.length ? <hr /> : null}
      {menu.extra?.map((x, i, l) => (x ? <button key={x.nome} type="button" role={x.on === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={x.on} onClick={() => go(x.run)}><span>{x.nome}</span></button> : l[i - 1] && i < l.length - 1 ? <hr key={i} /> : null))}
    </div>
  )
}

/** Pontos de partida. Com `onBlank`, o primeiro é um board em branco. */
export function Templates({ onPick, onBlank }: { onPick: (t: Template) => void; onBlank?: () => void }) {
  const theme = useApp((s) => s.theme)
  const cards = useMemo(() => TEMPLATES.map((t) => ({ t, svg: `data:image/svg+xml;utf8,${encodeURIComponent(toSvg(t.make(), { theme, background: false, margin: 10 }).svg)}` })), [theme])
  return (
    <div className="templates">
      {onBlank && <button type="button" className="blank" onClick={onBlank}><span className="thumb"><Plus size={26} strokeWidth={1.4} /></span><strong>Em branco</strong><small>Só a folha, sem nada desenhado</small></button>}
      {cards.map(({ t, svg }) => <button key={t.id} type="button" onClick={() => onPick(t)}><span className="thumb"><img src={svg} alt="" /></span><strong>{t.nome}</strong><small>{t.descricao}</small></button>)}
    </div>
  )
}

/** Miniatura de um board no tema em uso. */
export function Thumb({ board }: { board: BoardInfo }) {
  const theme = useApp((s) => s.theme), src = thumbUrl(board, theme)
  return src ? <img src={src} alt="" draggable={false} /> : <i className="no-thumb" />
}
