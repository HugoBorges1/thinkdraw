import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ACTIONS, canRun } from '../actions'
import { build, EXAMPLE, parse } from '../core/dsl'
import { center } from '../core/geometry'
import { translate } from '../core/model'
import { toSvg, visualBounds } from '../core/svg'
import type { Finish } from '../core/types'
import { hereFolder, newBoard, openBoard } from '../boards'
import { exportDrawing, inlineImages, type ExportOptions } from '../files'
import { elementsOf, fitView, get, insert, picked, set, useApp, viewCenter, type Ask, type Pick } from '../state/store'
import { useLeave } from './motion'
import { Settings } from './Settings'
import { keyLabel, Templates, Thumb } from './parts'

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
const Head = ({ title }: { title: string }) => <header><h1>{title}</h1><button type="button" className="icon-btn" aria-label="Fechar" onClick={close}><X size={18} /></button></header>

export function Dialogs() {
  const d = useApp((s) => s.dialog), ask = useApp((s) => s.ask), pick = useApp((s) => s.pick)
  if (ask) return <AskText key={ask.title + ask.value} ask={ask} />
  if (pick) return <PickBoard pick={pick} />
  if (d === 'novo') return <NewBoard />
  if (d === 'modelo') return <FromTemplate />
  if (d === 'comandos') return <Palette />
  if (d === 'texto') return <FromText />
  if (d === 'exportar') return <Export />
  if (d === 'atalhos') return <Shortcuts />
  if (d === 'ajustes') return <Dialog title="Configurações" className="set"><Head title="Configurações" /><Settings /></Dialog>
  return null
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function Palette() {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), list = useRef<HTMLUListElement>(null)
  const items = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean), ok = (s: string) => words.every((w) => plain(s).includes(w))
    const cmds = ACTIONS.filter((a) => !a.hidden && canRun(a) && ok(`${a.nome} ${a.grupo}`)).map((a) => ({ id: a.id, nome: a.nome, info: a.grupo, keys: a.keys?.[0], run: a.run }))
    const boards = (get().lib?.boards ?? []).filter((b) => ok(`${b.name} ${b.folder}`)).sort((a, b) => b.modified - a.modified).slice(0, words.length ? 12 : 4)
      .map((b) => ({ id: b.id, nome: b.name, info: b.folder ? `Board em ${b.folder}` : 'Board', keys: undefined as string | undefined, run: () => void openBoard(b.id) }))
    if (!words.length) return [...boards, ...cmds]
    const s = get()
    if (s.view === 'home') return [...boards, ...cmds]
    const texts = s.pages.flatMap((p) => p.elements.filter((e) => !e.off && 'text' in e && e.text && ok(e.text)).slice(0, 30).map((e) => ({
      id: e.id, nome: 'text' in e ? e.text.replace(/\s+/g, ' ').slice(0, 80) : '', info: `Texto em ${p.name}`, keys: undefined as string | undefined,
      run: () => { set({ page: p.id, selection: [e.id], tool: 'select' }); fitView([e], 1.2) },
    })))
    return [...boards, ...cmds, ...texts]
  }, [q])
  const go = (i: number) => { const it = items[i]; if (it) { close(); it.run() } }
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at])
  return (
    <Dialog title="Buscar" className="palette">
      <input autoFocus role="combobox" aria-expanded aria-controls="resultados" aria-activedescendant={items[at] && `r-${items[at].id}`} placeholder="Busque um board, um comando ou um texto do desenho" value={q}
        onChange={(e) => { setQ(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(items.length - 1, i + 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)) }
          if (e.key === 'Enter') { e.preventDefault(); go(at) }
        }} />
      <ul id="resultados" role="listbox" ref={list}>
        {items.map((it, i) => (
          <li key={it.id} id={`r-${it.id}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => go(i)}>
            <span>{it.nome}</span><small>{it.info}</small>{it.keys && <kbd>{keyLabel(it.keys)}</kbd>}
          </li>
        ))}
        {!items.length && <li className="empty">Nada encontrado para “{q}”.</li>}
      </ul>
    </Dialog>
  )
}

function FromText() {
  const theme = useApp((s) => s.theme), [text, setText] = useState(() => localStorage.getItem('prancheta.texto') ?? EXAMPLE), [finish, setFinish] = useState<Finish>(get().style.finish)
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
    <Dialog title="Diagrama por texto" className="from-text">
      <Head title="Diagrama por texto" />
      <div className="split">
        <div className="write">
          <textarea autoFocus spellCheck={false} aria-label="Descrição do diagrama" value={text} onChange={(e) => setText(e.target.value)} />
          <p className="hint">Uma ligação por linha: <code>Origem -&gt; Destino: rótulo</code>. Use <code>--&gt;</code> para tracejado e <code>(banco)</code>, <code>(fila)</code>, <code>(pessoa)</code>, <code>(api)</code> ou <code>(decisão)</code> para a forma. Fluxogramas Mermaid também funcionam.</p>
        </div>
        <div className="preview">{svg ? <img src={svg} alt="Prévia do diagrama" /> : <p>Escreva a primeira ligação para ver o diagrama.</p>}</div>
      </div>
      <footer>
        <p className="problem" role="status">{errors[0] && `Linha ${errors[0].line}: ${errors[0].message}`}</p>
        <div className="choice" role="group" aria-label="Acabamento">{(['rascunho', 'caneta', 'tecnico'] as const).map((f) => <button key={f} type="button" aria-pressed={f === finish} onClick={() => setFinish(f)}>{{ rascunho: 'Rascunho', caneta: 'Caneta', tecnico: 'Técnico' }[f]}</button>)}</div>
        <button type="button" className="primary" disabled={!els.length} onClick={add}>Inserir no desenho</button>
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
    <Dialog title="Exportar" className="export">
      <Head title="Exportar" />
      <div className="split">
        <div className={`preview ${o.background ? '' : 'checker'}`}>{out ? <img src={`data:image/svg+xml;utf8,${encodeURIComponent(out.svg)}`} alt="Prévia da exportação" /> : <p>A página está vazia. Desenhe algo antes de exportar.</p>}</div>
        <div className="fields">
          {pick<ExportOptions['format']>('Formato', o.format, [['png', 'PNG'], ['svg', 'SVG'], ['pdf', 'PDF']], (format) => up({ format }))}
          {o.format === 'png' && pick('Resolução', o.scale, [[1, '1x'], [2, '2x'], [4, '4x']], (scale) => up({ scale }))}
          {pick('Conteúdo', o.onlySelection, [[false, 'Página'], ...(hasSel ? [[true, 'Seleção'] as [boolean, string]] : [])], (onlySelection) => up({ onlySelection }))}
          {pick<ExportOptions['theme']>('Tema', o.theme, [['perola', 'Pérola'], ['noite', 'Noite']], (t) => up({ theme: t }))}
          {pick('Fundo', o.background, [[true, 'Com fundo'], [false, 'Transparente']], (background) => up({ background }))}
          {out && <p className="hint">{o.format === 'png' ? `${out.w * o.scale} × ${out.h * o.scale} pixels` : 'Vetorial: amplia sem perder qualidade.'}</p>}
          <button type="button" className="primary" disabled={!out || busy} onClick={() => void run()}>Exportar {o.format.toUpperCase()}</button>
        </div>
      </div>
    </Dialog>
  )
}

const GESTURES: [string, string][] = [
  ['Arrastar com Espaço ou botão do meio', 'Move a tela'], ['Ctrl + rolagem', 'Aproxima e afasta'], ['Duplo clique no vazio', 'Escreve um texto'], ['Duplo clique numa forma', 'Edita o texto dela'],
  ['Duplo clique num portal', 'Abre o outro board'], ['Clicar no + ao lado da forma', 'Cria outra igual, já ligada'], ['Clicar no botão junto do +', 'Escolhe a forma nova'], ['Arrastar o +', 'Puxa um conector'], ['Alt ao arrastar', 'Deixa uma cópia no lugar'], ['Shift ao desenhar', 'Mantém a proporção'], ['Ctrl ao arrastar', 'Ignora o encaixe'],
]
function Shortcuts() {
  const groups = [...new Set(ACTIONS.map((a) => a.grupo))]
  return (
    <Dialog title="Atalhos do teclado" className="shortcuts">
      <Head title="Atalhos do teclado" />
      <div className="columns">
        <section><h2>Mouse</h2><dl>{GESTURES.map(([k, v]) => <div key={k}><dt>{v}</dt><dd>{k}</dd></div>)}</dl></section>
        {groups.map((g) => {
          const list = ACTIONS.filter((a) => a.grupo === g && a.keys)
          return list.length ? <section key={g}><h2>{g}</h2><dl>{list.map((a) => <div key={a.id}><dt>{a.nome}</dt><dd><kbd>{keyLabel(a.keys![0])}</kbd></dd></div>)}</dl></section> : null
        })}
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
        <footer><button type="button" className="soft" onClick={close}>Cancelar</button><button type="submit" className="primary">{ask.ok}</button></footer>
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
        <input autoFocus className="text-field" placeholder="Buscar board" aria-label="Buscar board" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(0) } }} />
        <div className="pick-list">
          {list.map((b, i) => <button key={b.id} type="button" onClick={() => go(i)}><Thumb board={b} /><span>{b.name}</span><small>{b.folder}</small></button>)}
          {!list.length && <p className="hint">{all?.length ? 'Nenhum board com esse nome.' : 'Você ainda não tem outro board. Crie um em Meus boards.'}</p>}
        </div>
      </div>
    </Dialog>
  )
}

function NewBoard() {
  const [name, setName] = useState(''), folder = hereFolder()
  const go = (list: Parameters<typeof newBoard>[1] = []) => { close(); void newBoard(folder, list, name) }
  return (
    <Dialog title="Novo board" className="new-board">
      <Head title="Novo board" />
      <form onSubmit={(e) => { e.preventDefault(); go() }}>
        <label className="field"><span>{folder ? `Nome (em ${folder})` : 'Nome'}</span><input autoFocus className="text-field" placeholder="Sem título" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <Templates onBlank={() => go()} onPick={(t) => go(t.make())} />
        <p className="hint">Enter cria em branco.</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

function FromTemplate() {
  return (
    <Dialog title="Inserir modelo" className="new-board">
      <Head title="Inserir modelo" />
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
