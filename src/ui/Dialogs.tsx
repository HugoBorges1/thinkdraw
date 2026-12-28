import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ACTIONS, canRun } from '../actions'
import { build, example, parse } from '../core/dsl'
import { center } from '../core/geometry'
import { translate } from '../core/model'
import { toSvg, visualBounds } from '../core/svg'
import { plain } from '../core/text'
import type { Finish } from '../core/types'
import { hereFolder, newBoard, openBoard } from '../boards'
import { exportDrawing, inlineImages, type ExportOptions } from '../files'
import { elementsOf, fitView, get, insert, picked, set, useApp, viewCenter, type Ask, type Pick } from '../state/store'
import { useLeave } from './motion'
import { Settings } from './Settings'
import { Templates, Thumb } from './parts'
import { keyOf } from '../keys'
import { Help } from './Help'
import { rich } from './rich'
import { tr } from '../i18n'

const close = () => set({ dialog: null, ask: null, pick: null })

function Dialog({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLeave(ref)
  useEffect(() => {
    ref.current!.showModal()
    // O navegador focaria o botão de fechar; quem abre a janela quer escrever.
    ref.current!.querySelector<HTMLElement>('input:not([type=range], [type=file]), textarea, [role=tab][aria-selected=true]')?.focus()
  }, [])
  return (
    <dialog ref={ref} className={className} aria-label={title} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === ref.current) close() }} onKeyDown={(e) => e.stopPropagation()}>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
const Head = ({ title }: { title: string }) => <header><h1>{title}</h1><button type="button" className="icon-btn" aria-label={tr('Fechar')} onClick={close}><X size={18} /></button></header>

export function Dialogs() {
  const d = useApp((s) => s.dialog), ask = useApp((s) => s.ask), pick = useApp((s) => s.pick)
  if (ask) return <AskText key={ask.title + ask.value} ask={ask} />
  if (pick) return <PickBoard pick={pick} />
  if (d === 'novo') return <NewBoard />
  if (d === 'modelo') return <FromTemplate />
  if (d === 'comandos') return <Palette />
  if (d === 'texto') return <FromText />
  if (d === 'exportar') return <Export />
  if (d === 'ajuda') return <Dialog title={tr('Central de ajuda')} className="helpbox"><Head title={tr('Central de ajuda')} /><Help /></Dialog>
  if (d === 'ajustes') return <Dialog title={tr('Configurações')} className="set"><Head title={tr('Configurações')} /><Settings /></Dialog>
  return null
}


function Palette() {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), list = useRef<HTMLUListElement>(null)
  const items = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean), ok = (s: string) => words.every((w) => plain(s).includes(w))
    const cmds = ACTIONS.filter((a) => !a.hidden && canRun(a) && ok(`${a.nome} ${tr(a.grupo)}`)).map((a) => ({ id: a.id, nome: a.nome, info: tr(a.grupo), keys: keyOf(a.id), run: a.run }))
    const boards = (get().lib?.boards ?? []).filter((b) => ok(`${b.name} ${b.folder}`)).sort((a, b) => b.modified - a.modified).slice(0, words.length ? 12 : 4)
      .map((b) => ({ id: b.id, nome: b.name, info: b.folder ? tr('Board em {nome}', { nome: b.folder }) : tr('Board'), keys: undefined as string | undefined, run: () => void openBoard(b.id) }))
    if (!words.length) return [...boards, ...cmds]
    const s = get()
    if (s.view === 'home') return [...boards, ...cmds]
    const texts = s.pages.flatMap((p) => p.elements.filter((e) => !e.off && 'text' in e && e.text && ok(e.text)).slice(0, 30).map((e) => ({
      id: e.id, nome: 'text' in e ? e.text.replace(/\s+/g, ' ').slice(0, 80) : '', info: tr('Texto em {nome}', { nome: p.name }), keys: undefined as string | undefined,
      run: () => { set({ page: p.id, selection: [e.id], tool: 'select' }); fitView([e], 1.2) },
    })))
    return [...boards, ...cmds, ...texts]
  }, [q])
  const go = (i: number) => { const it = items[i]; if (it) { close(); it.run() } }
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at])
  return (
    <Dialog title={tr('Buscar')} className="palette">
      <input autoFocus role="combobox" aria-expanded aria-controls="resultados" aria-activedescendant={items[at] && `r-${items[at].id}`} placeholder={tr('Busque um board, um comando ou um texto do desenho')} value={q}
        onChange={(e) => { setQ(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(items.length - 1, i + 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)) }
          if (e.key === 'Enter') { e.preventDefault(); go(at) }
        }} />
      <ul id="resultados" role="listbox" ref={list}>
        {items.map((it, i) => (
          <li key={it.id} id={`r-${it.id}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => go(i)}>
            <span>{it.nome}</span><small>{it.info}</small>{it.keys && <kbd>{it.keys}</kbd>}
          </li>
        ))}
        {!items.length && <li className="empty">{tr('Nada encontrado para “{q}”.', { q })}</li>}
      </ul>
    </Dialog>
  )
}

function FromText() {
  const theme = useApp((s) => s.theme), [text, setText] = useState(() => localStorage.getItem('prancheta.texto') ?? example()), [finish, setFinish] = useState<Finish>(get().style.finish)
  const slow = useDeferredValue(text)
  const { els, errors } = useMemo(() => {
    const p = parse(slow)
    return { errors: p.errors, els: build(p, { finish, font: finish === 'tecnico' ? 'texto' : 'mao', width: finish === 'tecnico' ? 1.5 : 2, fontSize: 18 }) }
  }, [slow, finish])
  const svg = useMemo(() => (els.length ? `data:image/svg+xml;utf8,${encodeURIComponent(toSvg(els, { theme, background: false }).svg)}` : null), [els, theme])
  const add = () => {
    localStorage.setItem('prancheta.texto', text)
    const c = center(visualBounds(els)), v = viewCenter(), ids = new Set(els.map((e) => e.id)), empty = !elementsOf(get()).length
    insert(els.map((e) => translate(e, Math.round(v.x - c.x), Math.round(v.y - c.y), ids)))
    close()
    if (empty) { set({ selection: [] }); fitView() }
  }
  return (
    <Dialog title={tr('Diagrama por texto')} className="from-text">
      <Head title={tr('Diagrama por texto')} />
      <div className="split">
        <div className="write">
          <textarea autoFocus spellCheck={false} aria-label={tr('Descrição do diagrama')} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="hint">{rich(tr('Uma ligação por linha: `Origem -> Destino: rótulo`. Use `-->` para tracejado e `(banco)`, `(fila)`, `(pessoa)`, `(api)` ou `(decisão)` para a forma. Fluxogramas Mermaid também funcionam.'))}</p>
        </div>
        <div className="preview">{svg ? <img src={svg} alt={tr('Prévia do diagrama')} /> : <p>{tr('Escreva a primeira ligação para ver o diagrama.')}</p>}</div>
      </div>
      <footer>
        <p className="problem" role="status">{errors[0] && tr('Linha {n}: {motivo}', { n: errors[0].line, motivo: errors[0].message })}</p>
        <div className="choice" role="group" aria-label={tr('Acabamento')}>{(['rascunho', 'caneta', 'tecnico'] as const).map((f) => <button key={f} type="button" aria-pressed={f === finish} onClick={() => setFinish(f)}>{{ rascunho: tr('Rascunho'), caneta: tr('Caneta'), tecnico: tr('Técnico') }[f]}</button>)}</div>
        <button type="button" className="primary" disabled={!els.length} onClick={add}>{tr('Inserir no desenho')}</button>
      </footer>
    </Dialog>
  )
}

function Export() {
  const theme = useApp((s) => s.theme), hasSel = useApp((s) => s.selection.length > 0), all = useApp(elementsOf)
  const [o, setO] = useState<ExportOptions>({ format: 'png', scale: 2, background: true, theme, onlySelection: hasSel }), [busy, setBusy] = useState(false)
  const up = (p: Partial<ExportOptions>) => setO((x) => ({ ...x, ...p }))
  const [inline, setInline] = useState<Map<string, string>>()
  useEffect(() => { let on = true; void inlineImages(all, o.theme).then((m) => on && setInline(m)); return () => { on = false } }, [all, o.theme])
  const out = useMemo(() => {
    const list = o.onlySelection ? picked() : all
    return list.length ? toSvg(list, { theme: o.theme, background: o.background, inline }) : null
  }, [all, o, inline])
  const run = async () => { setBusy(true); if (await exportDrawing(o)) close(); setBusy(false) }
  const pick = <T,>(label: string, value: T, opts: [T, string][], on: (v: T) => void) => (
    <div className="field"><span>{label}</span><div className="choice" role="group" aria-label={label}>{opts.map(([v, n]) => <button key={n} type="button" aria-pressed={v === value} onClick={() => on(v)}>{n}</button>)}</div></div>
  )
  return (
    <Dialog title={tr('Exportar')} className="export">
      <Head title={tr('Exportar')} />
      <div className="split">
        <div className={`preview ${o.background ? '' : 'checker'}`}>{out ? <img src={`data:image/svg+xml;utf8,${encodeURIComponent(out.svg)}`} alt={tr('Prévia da exportação')} /> : <p>{tr('A página está vazia. Desenhe algo antes de exportar.')}</p>}</div>
        <div className="fields">
          {pick<ExportOptions['format']>(tr('Formato'), o.format, [['png', 'PNG'], ['svg', 'SVG'], ['pdf', 'PDF']], (format) => up({ format }))}
          {o.format === 'png' && pick(tr('Resolução'), o.scale, [[1, '1x'], [2, '2x'], [4, '4x']], (scale) => up({ scale }))}
          {pick(tr('Conteúdo'), o.onlySelection, [[false, tr('Página')], ...(hasSel ? [[true, tr('Seleção')] as [boolean, string]] : [])], (onlySelection) => up({ onlySelection }))}
          {pick<ExportOptions['theme']>(tr('Tema'), o.theme, [['perola', tr('Pérola')], ['noite', tr('Noite')]], (t) => up({ theme: t }))}
          {pick(tr('Fundo'), o.background, [[true, tr('Com fundo')], [false, tr('Transparente')]], (background) => up({ background }))}
          {out && <p className="hint">{o.format === 'png' ? tr('{w} × {h} pixels', { w: out.w * o.scale, h: out.h * o.scale }) : tr('Vetorial: amplia sem perder qualidade.')}</p>}
          <button type="button" className="primary" disabled={!out || busy} onClick={() => void run()}>{tr('Exportar {formato}', { formato: o.format.toUpperCase() })}</button>
        </div>
      </div>
    </Dialog>
  )
}

function AskText({ ask }: { ask: Ask }) {
  const [v, setV] = useState(ask.value)
  const run = () => { close(); ask.run(v) }
  return (
    <Dialog title={ask.title} className="ask">
      <Head title={ask.title} />
      <form onSubmit={(e) => { e.preventDefault(); run() }}>
        <label className="field"><span>{ask.label}</span><input autoFocus value={v} maxLength={200} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} /></label>
        <footer><button type="button" className="soft" onClick={close}>{tr('Cancelar')}</button><button type="submit" className="primary">{ask.ok}</button></footer>
      </form>
    </Dialog>
  )
}

function PickBoard({ pick }: { pick: Pick }) {
  const all = useApp((s) => s.lib?.boards), [q, setQ] = useState('')
  const list = (all ?? []).filter((b) => !pick.without.includes(b.id) && plain(`${b.name} ${b.folder}`).includes(plain(q.trim()))).sort((a, b) => b.modified - a.modified)
  const go = (i: number) => { const b = list[i]; if (b) { close(); pick.run(b) } }
  return (
    <Dialog title={pick.title} className="pick">
      <Head title={pick.title} />
      <div className="pick-body">
        <p className="hint">{pick.hint}</p>
        <input autoFocus className="text-field" placeholder={tr('Buscar board')} aria-label={tr('Buscar board')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(0) } }} />
        <div className="pick-list">
          {list.map((b, i) => <button key={b.id} type="button" onClick={() => go(i)}><Thumb board={b} /><span>{b.name}</span><small>{b.folder}</small></button>)}
          {!list.length && <p className="hint">{all?.length ? tr('Nenhum board com esse nome.') : tr('Você ainda não tem outro board. Crie um em Meus boards.')}</p>}
        </div>
      </div>
    </Dialog>
  )
}

function NewBoard() {
  const [name, setName] = useState(''), folder = hereFolder()
  const go = (list: Parameters<typeof newBoard>[1] = []) => { close(); void newBoard(folder, list, name) }
  return (
    <Dialog title={tr('Novo board')} className="new-board">
      <Head title={tr('Novo board')} />
      <form onSubmit={(e) => { e.preventDefault(); go() }}>
        <label className="field"><span>{folder ? tr('Nome (em {pasta})', { pasta: folder }) : tr('Nome')}</span><input autoFocus className="text-field" placeholder={tr('Sem título')} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <Templates onBlank={() => go()} onPick={(t) => go(t.make())} />
        <p className="hint">{tr('Enter cria em branco.')}</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

function FromTemplate() {
  return (
    <Dialog title={tr('Inserir modelo')} className="new-board">
      <Head title={tr('Inserir modelo')} />
      <form onSubmit={(e) => e.preventDefault()}>
        <Templates onPick={(t) => {
          const list = t.make(), empty = !elementsOf(get()).length, c = center(visualBounds(list)), v = viewCenter(), ids = new Set(list.map((e) => e.id))
          close()
          insert(list.map((e) => translate(e, Math.round(v.x - c.x), Math.round(v.y - c.y), ids)), !empty)
          if (empty) fitView()
        }} />
      </form>
    </Dialog>
  )
}
