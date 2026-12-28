import { ChevronRight, Eye, EyeOff, Lock, LockOpen, MoreHorizontal, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { boardCard } from '../core/display'
import { SHAPES } from '../core/shapes'
import { keyOf } from '../keys'
import type { El, Layer } from '../core/types'
import { activeLayer, addLayer, elementsOf, get, layersOf, moveLayer, moveToLayer, pickLayer, removeLayer, renameLayer, select, set, toggleElement, toggleLayer, useApp, withGroups } from '../state/store'
import { useFlip } from './motion'
import type { MenuState } from './parts'
import { mark, tr } from '../i18n'

const LAYER = 'application/x-prancheta-camada', OBJECT = 'application/x-prancheta-objeto'
/** Acima disso a lista de uma camada mostra só os primeiros: ninguém acha nada rolando milhares de linhas. */
const MANY = 200

function labelOf(e: El): string {
  const text = 'text' in e ? e.text.replace(/\s+/g, ' ').trim() : ''
  if (e.type === 'board') return tr('Portal: {nome}', { nome: boardCard(e.board)?.name ?? text })
  if (text) return text.slice(0, 60)
  return e.type === 'shape' ? SHAPES[e.kind].nome : { text: tr('Texto'), draw: tr('Desenho livre'), image: tr('Imagem'), icon: tr('Ícone'), link: tr('Conector') }[e.type]
}

export function Layers({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const layers = useApp(layersOf), list = useApp(elementsOf), active = useApp(activeLayer), selection = useApp((s) => s.selection)
  const [open, setOpen] = useState<Record<string, boolean>>({}), [naming, setNaming] = useState<string | null>(null), [over, setOver] = useState<string | null>(null), lastPick = useRef<string | null>(null)
  const tree = useRef<HTMLDivElement>(null)
  useFlip(tree, `${layers.map((l) => l.id).join()}|${list.map((e) => `${e.id}${e.layer}`).join()}|${JSON.stringify(open)}|${active}`)
  const picks = new Set(selection), top = [...layers].reverse()
  const by = new Map<string, El[]>(layers.map((l) => [l.id, []]))
  for (let i = list.length - 1; i >= 0; i--) by.get(list[i].layer ?? '')?.push(list[i])

  const drop = (l: Layer, behind?: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(OBJECT) || (!behind && e.dataTransfer.types.includes(LAYER))) { e.preventDefault(); e.stopPropagation(); setOver(behind ?? l.id) } },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      setOver(null)
      const layer = e.dataTransfer.getData(LAYER), object = e.dataTransfer.getData(OBJECT)
      if (!layer && !object) return
      e.preventDefault(); e.stopPropagation()
      if (layer) moveLayer(layer, layers.indexOf(l))
      else moveToLayer(object.split(','), l.id, behind)
    },
  })
  const menu = (l: Layer, x: number, y: number) => {
    const i = layers.indexOf(l)
    openMenu({
      x, y, items: [], extra: [
        ...(selection.length ? [{ nome: tr('Trazer a seleção para cá'), run: () => moveToLayer(get().selection, l.id) }, null] : []),
        { nome: tr('Renomear'), run: () => setNaming(l.id) },
        ...(i < layers.length - 1 ? [{ nome: tr('Subir'), run: () => moveLayer(l.id, i + 1) }] : []), ...(i > 0 ? [{ nome: tr('Descer'), run: () => moveLayer(l.id, i - 1) }] : []),
        { nome: tr('Selecionar tudo nela'), run: () => set({ selection: elementsOf(get()).filter((e) => e.layer === l.id && !e.off && !e.held && !e.locked).map((e) => e.id), tool: 'select' }) },
        ...(layers.length > 1 ? [null, { nome: tr('Apagar camada'), run: () => removeLayer(l.id) }] : []),
      ],
    })
  }
  const pick = (e: React.MouseEvent, el: El, l: Layer) => {
    if (el.off || el.held) return
    const ids = withGroups([el.id]), now = get().selection
    if (e.shiftKey && lastPick.current) {
      const row = by.get(l.id)!, a = row.findIndex((x) => x.id === lastPick.current), b = row.indexOf(el)
      if (a >= 0) { select([...new Set([...now, ...row.slice(Math.min(a, b), Math.max(a, b) + 1).filter((x) => !x.off && !x.held).map((x) => x.id)])]); return }
    }
    lastPick.current = el.id
    set({ tool: 'select', editing: null, selection: e.ctrlKey ? (picks.has(el.id) ? now.filter((id) => !ids.includes(id)) : [...now, ...ids]) : ids })
  }
  return (
    <>
      <div className="lib-list layers" ref={tree} role="tree" aria-label={tr('Camadas, da frente para o fundo')}>
        {top.map((l) => {
          const items = by.get(l.id) ?? [], shown = open[l.id] ?? l.id === active
          return (
            <section key={l.id} data-flip={l.id} className={`${l.id === active ? 'active' : ''} ${over === l.id ? 'over' : ''} ${l.hidden ? 'dim' : ''}`} {...drop(l)}>
              <div className="layer" role="treeitem" aria-selected={l.id === active} aria-expanded={shown} draggable={naming !== l.id} onDragStart={(e) => { e.dataTransfer.setData(LAYER, l.id); e.dataTransfer.effectAllowed = 'move' }} onContextMenu={(e) => { e.preventDefault(); menu(l, e.clientX, e.clientY) }}>
                <button type="button" className="twist" aria-label={tr(shown ? mark('Recolher {nome}') : mark('Mostrar o que há em {nome}'), { nome: l.name })} onClick={() => setOpen({ ...open, [l.id]: !shown })}><ChevronRight size={14} /></button>
                {naming === l.id
                  ? <input autoFocus defaultValue={l.name} maxLength={80} aria-label={tr('Nome da camada')} onFocus={(e) => e.target.select()} onBlur={(e) => { setNaming(null); renameLayer(l.id, e.target.value) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = l.name; e.currentTarget.blur() } }} />
                  : <button type="button" className="name" title={tr('Clique para desenhar nesta camada. Duplo clique renomeia.')} onClick={() => pickLayer(l.id)} onDoubleClick={() => setNaming(l.id)}><span>{l.name}</span><small>{items.length}</small></button>}
                <button type="button" className="flag more" aria-label={tr('Mais opções de {nome}', { nome: l.name })} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); menu(l, r.left, r.bottom + 4) }}><MoreHorizontal size={14} /></button>
                <button type="button" className="flag" aria-pressed={!!l.locked} aria-label={tr(l.locked ? mark('Desbloquear {nome}') : mark('Bloquear {nome}'), { nome: l.name })} title={l.locked ? tr('Desbloquear') : tr('Bloquear')} onClick={() => toggleLayer(l.id, 'locked')}>{l.locked ? <Lock size={13} /> : <LockOpen size={13} />}</button>
                <button type="button" className="flag" aria-pressed={!!l.hidden} aria-label={tr(l.hidden ? mark('Mostrar {nome}') : mark('Ocultar {nome}'), { nome: l.name })} title={l.hidden ? tr('Mostrar') : tr('Ocultar')} onClick={() => toggleLayer(l.id, 'hidden')}>{l.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
              </div>
              {shown && items.slice(0, MANY).map((e) => (
                <div key={e.id} data-flip={e.id} className={`object ${over === e.id ? 'over' : ''} ${e.off ? 'dim' : ''}`} role="treeitem" aria-selected={picks.has(e.id)} draggable onDragStart={(ev) => { ev.stopPropagation(); ev.dataTransfer.setData(OBJECT, (picks.has(e.id) ? selection : [e.id]).join()); ev.dataTransfer.effectAllowed = 'move' }} {...drop(l, e.id)}>
                  <button type="button" className="name" onClick={(ev) => pick(ev, e, l)}><span>{labelOf(e)}</span></button>
                  <button type="button" className="flag" aria-pressed={!!e.locked} aria-label={e.locked ? tr('Desbloquear') : tr('Bloquear')} onClick={() => toggleElement(e.id, 'locked')}>{e.locked ? <Lock size={12} /> : <LockOpen size={12} />}</button>
                  <button type="button" className="flag" aria-pressed={!!e.hidden} aria-label={e.hidden ? tr('Mostrar') : tr('Ocultar')} onClick={() => toggleElement(e.id, 'hidden')}>{e.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                </div>
              ))}
              {shown && items.length > MANY && <p className="hint">{tr(keyOf('comandos') ? mark('E mais {n}. Use a busca ({tecla}) para achar um elemento pelo texto.') : mark('E mais {n}. Use a busca para achar um elemento pelo texto.'), { n: items.length - MANY, tecla: keyOf('comandos') })}</p>}
              {shown && !items.length && <p className="hint">{tr('Camada vazia.')}</p>}
            </section>
          )
        })}
      </div>
      <div className="lib-foot"><button type="button" className="soft" onClick={addLayer}><Plus size={14} />{tr('Nova camada')}</button></div>
    </>
  )
}
