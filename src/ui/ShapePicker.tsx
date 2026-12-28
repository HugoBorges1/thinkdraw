import { Copy } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { SHAPES } from '../core/shapes'
import type { ShapeKind } from '../core/types'
import type { Sprout } from './board'
import { som } from '../sound/engine'
import { useLeave } from './motion'
import { ShapeIcon } from './parts'
import { tr } from '../i18n'

const GROUPS = ['Básicas', 'Fluxo', 'Arquitetura'] as const
const COLUMNS = 6

/** Caixinha que decide a forma nova, aberta pelo botão ao lado do +. O primeiro item repete a atual. */
export function ShapePicker({ from, onPick, close }: { from: Sprout; onPick: (kind?: ShapeKind) => void; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, { opacity: 0 }, 90)
  useEffect(() => som('menu'), [from])
  useLayoutEffect(() => {
    // Abre para o lado em que a forma vai nascer, sem sair da janela.
    const el = ref.current!, w = el.offsetWidth, h = el.offsetHeight, { x, y } = from.at, d = from.dir
    const left = d === 'e' ? x + 18 : d === 'w' ? x - w - 18 : x - w / 2, top = d === 's' ? y + 18 : d === 'n' ? y - h - 18 : y - h / 2
    el.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`
    el.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`
    el.querySelector('button')?.focus({ preventScroll: true })
  }, [from])
  useEffect(() => {
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', out, true); addEventListener('wheel', out, true); addEventListener('blur', close)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('wheel', out, true); removeEventListener('blur', close) }
  }, [close])
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') { close(); return }
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key]
    if (!step) return
    e.preventDefault()
    const all = [...ref.current!.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement)
    all[Math.max(0, Math.min(all.length - 1, i === 0 && step > 0 ? 1 : i + step))]?.focus()
  }
  return (
    <div ref={ref} className="shape-picker" role="dialog" aria-label={tr('Escolher a forma nova')} onKeyDown={keys}>
      {from.repeats && <button type="button" className="again" onClick={() => onPick()}><Copy size={15} />{tr('Igual à atual')}</button>}
      {GROUPS.map((g) => (
        <section key={g}><h2>{tr(g)}</h2><div>
          {(Object.keys(SHAPES) as ShapeKind[]).filter((k) => SHAPES[k].grupo === g && k !== 'boundary').map((k) => (
            <button key={k} type="button" title={SHAPES[k].nome} aria-label={SHAPES[k].nome} onClick={() => onPick(k)}><ShapeIcon kind={k} size={24} /></button>
          ))}
        </div></section>
      ))}
    </div>
  )
}
