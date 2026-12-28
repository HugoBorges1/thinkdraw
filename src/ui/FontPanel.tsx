import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AddedFont } from '../../electron/api'
import { attempt, message } from '../boards'
import { FONTS } from '../core/palette'
import { plain } from '../core/text'
import { addedFonts, addFonts, loadFont, readAdded, removeFont, systemFonts } from '../fonts'
import { applyStyle, set } from '../state/store'
import type { MenuState } from './parts'
import { tr } from '../i18n'

interface Family { name: string; faces: { ps: string; style: string }[]; added?: AddedFont[] }
const upright = (l: Family['faces']) => l.find((f) => /^(regular|normal|book|roman|text)$/i.test(f.style)) ?? l[0]

function families(list: Iterable<{ ps: string; family: string; style: string }>): Family[] {
  const map = new Map<string, Family>()
  for (const f of list) { const x = map.get(f.family) ?? { name: f.family, faces: [] }; x.faces.push({ ps: f.ps, style: f.style }); map.set(f.family, x) }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

/** Todas as fontes à mão: as do app, as adicionadas e as instaladas no computador. Um clique aplica; a lista continua aberta para comparar. */
export function FontPanel({ value, openMenu }: { value: string | null; openMenu: (m: MenuState) => void }) {
  const [system, setSystem] = useState<Family[] | null>(null), [mine, setMine] = useState<AddedFont[]>(addedFonts()), [error, setError] = useState(''), [q, setQ] = useState(''), file = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null)
  const read = async () => {
    try { setSystem(families([...(await systemFonts(true)).values()].map((f) => ({ ps: f.postscriptName, family: f.family, style: f.style })))); setError('') } catch (e) { setSystem([]); setError(message(e)) }
    setMine([...(await attempt(readAdded)) ?? []])
  }
  useEffect(() => { void read() }, [])
  useEffect(() => { if (system) list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' }) }, [system])
  const words = plain(q).split(/\s+/).filter(Boolean), ok = (s: string) => words.every((w) => plain(s).includes(w))
  const added = useMemo(() => families(mine), [mine])
  const use = async (id: string) => { await loadFont(id); applyStyle({ font: id }) }
  const add = async (files: File[]) => { const ids = await addFonts(files); setMine([...addedFonts()]); if (ids.length === 1) applyStyle({ font: ids[0] }) }
  const family = (f: Family, own = false) => {
    const now = f.faces.find((x) => `f:${x.ps}` === value), main = upright(f.faces)
    // Fontes instaladas aparecem pela família; só as linhas visíveis chegam a ser desenhadas.
    const css = own ? `"f:${main.ps}"` : `"${f.name.replace(/["\\]/g, '')}"`
    return (
      <div key={f.name} className="family">
        <button type="button" aria-pressed={!!now} onClick={() => void use(`f:${main.ps}`)} onPointerEnter={own ? () => void loadFont(`f:${main.ps}`) : undefined}
          onContextMenu={own ? (e) => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY, items: [], extra: mine.filter((m) => m.family === f.name).map((m) => ({ nome: tr('Tirar {nome}', { nome: `${m.family} ${m.style}` }), run: () => void removeFont(m).then(() => setMine([...addedFonts()])) })) }) } : undefined}>
          <span>{f.name}</span><b style={{ fontFamily: css }} aria-hidden>Aãg</b>
        </button>
        {now && f.faces.length > 1 && <div className="faces" role="group" aria-label={tr('Estilos de {nome}', { nome: f.name })}>{f.faces.map((x) => <button key={x.ps} type="button" aria-pressed={x === now} onClick={() => void use(`f:${x.ps}`)}>{x.style}</button>)}</div>}
      </div>
    )
  }
  const own = Object.entries(FONTS).filter(([, f]) => ok(f.nome)), a = added.filter((f) => ok(f.name)), s = (system ?? []).filter((f) => ok(f.name))
  return (
    <aside className="panel fonts" aria-label={tr('Fontes')} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); set({ fonts: false }) } }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation() } }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void add([...e.dataTransfer.files]) } }}>
      <header><h1>{tr('Fontes')}</h1><button type="button" className="icon-btn" aria-label={tr('Fechar fontes')} onClick={() => set({ fonts: false })}><X size={16} /></button></header>
      <label className="find"><Search size={15} /><input type="search" autoFocus placeholder={tr('Buscar fonte')} aria-label={tr('Buscar fonte')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="font-list" ref={list}>
        {own.length > 0 && <section><h2>{tr('Do ThinkDraw')}</h2>{own.map(([id, f]) => <div key={id} className="family"><button type="button" aria-pressed={value === id} onClick={() => applyStyle({ font: id })}><span>{f.nome}</span><b style={{ fontFamily: f.css }} aria-hidden>Aãg</b></button></div>)}</section>}
        {(a.length > 0 || !words.length) && <section><h2>{tr('Adicionadas por você')}</h2>{a.map((f) => family(f, true))}{!added.length && <p className="hint">{tr('Arraste arquivos TTF, OTF ou WOFF para cá, sem precisar instalar.')}</p>}</section>}
        {s.length > 0 && <section><h2>{tr('Deste computador')} <small>{system!.length}</small></h2>{s.map((f) => family(f))}</section>}
        {!system && <p className="hint pulse">{tr('Lendo as fontes do computador…')}</p>}
        {error && <p className="hint problem">{error} <button type="button" className="link" onClick={() => void read()}>{tr('Tentar de novo')}</button></p>}
        {system && !error && words.length > 0 && !own.length && !a.length && !s.length && <p className="hint">{tr('Nenhuma fonte com esse nome.')}</p>}
      </div>
      <div className="lib-foot">
        <input ref={file} type="file" hidden multiple accept=".ttf,.otf,.woff,.woff2" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = '' }} />
        <button type="button" className="soft" onClick={() => file.current!.click()}>{tr('Adicionar fonte…')}</button>
      </div>
    </aside>
  )
}
