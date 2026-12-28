import { Blocks, ChevronDown, ChevronLeft, Eraser, Grid3x3, Hand, Layers as LayersIcon, Magnet, Maximize, Minus, Moon, MousePointer2, MoveUpRight, Pencil, Plus, Redo2, Search, Share, Shapes, Slash, Sun, Type, Undo2, Waypoints, Workflow } from 'lucide-react'
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { BoardInfo } from '../../electron/api'
import { act, handleKey, setTheme } from '../actions'
import { openBoard } from '../boards'
import { neighbours } from '../core/graph'
import { SHAPES } from '../core/shapes'
import type { ShapeKind } from '../core/types'
import { dropFiles } from '../files'
import { importWeb, place } from '../icons'
import { addPage, cameraOf, duplicatePage, elementsOf, get, goToPage, isDirty, layersOf, moveToLayer, movePage, removePage, renamePage, select, set, toWorld, useApp, viewport, type Tool } from '../state/store'
import { Board, typing, type Sprout } from './board'
import { Dialogs } from './Dialogs'
import { Editor } from './Editor'
import { Home } from './Home'
import { ICON_DRAG, IconPanel, WEB_DRAG } from './IconPanel'
import { Inspector } from './Inspector'
import { Layers } from './Layers'
import { ShapePicker } from './ShapePicker'
import { IconButton, Menu, ShapeIcon, Thumb, type MenuState } from './parts'

const DRAG = 'application/x-prancheta-forma'

export function App() {
  const view = useApp((s) => s.view), toast = useApp((s) => s.toast)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  useEffect(() => {
    // Com a janela em segundo plano, a névoa para e não gasta nada.
    const awake = () => { document.documentElement.dataset.awake = String(document.hasFocus()) }
    const key = (e: KeyboardEvent) => {
      const s = get()
      if (s.view !== 'home' || typing(e) || s.dialog || s.ask || s.pick || e.defaultPrevented) return
      if (handleKey(e)) e.preventDefault()
    }
    awake()
    addEventListener('focus', awake); addEventListener('blur', awake); addEventListener('keydown', key)
    return () => { removeEventListener('focus', awake); removeEventListener('blur', awake); removeEventListener('keydown', key) }
  }, [])
  return (
    <div className={`app ${view}`}>
      <TitleBar openMenu={setMenu} />
      <Safe key={view}>{view === 'home' ? <Home openMenu={setMenu} /> : <Workspace openMenu={setMenu} />}</Safe>
      {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`} role="status" key={toast.id}>{toast.text}</div>}
      {menu && <Menu menu={menu} close={closeMenu} />}
      <Safe><Dialogs /></Safe>
    </div>
  )
}

/** Um erro ao desenhar não pode deixar a janela em branco: mostra o que houve e um caminho de volta. */
class Safe extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    const back = (home: boolean) => { set({ dialog: null, ask: null, pick: null, editing: null, ...(home ? { view: 'home' as const } : {}) }); this.setState({ error: null }) }
    return (
      <div className="broken" role="alert">
        <h1>Algo quebrou ao desenhar esta tela</h1>
        <p>O arquivo continua no disco como estava na última gravação. Detalhe técnico: {this.state.error.message}</p>
        <div><button type="button" className="primary" onClick={() => back(true)}>Voltar aos boards</button><button type="button" className="soft" onClick={() => back(false)}>Tentar de novo</button></div>
      </div>
    )
  }
}

function Workspace({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const root = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), board = useRef<Board | null>(null)
  const [choosing, setChoosing] = useState<Sprout | null>(null), stopChoosing = useCallback(() => setChoosing(null), [])
  // Antes da pintura, para a troca de tela já encontrar o quadro desenhado.
  useLayoutEffect(() => {
    const b = (board.current = new Board(root.current!, base.current!, top.current!))
    b.onChoose = setChoosing
    b.onMenu = ({ x, y }) => openMenu({
      x, y,
      extra: get().selection.length && layersOf(get()).length > 1 ? layersOf(get()).toReversed().filter((l) => !l.hidden && !l.locked && elementsOf(get()).some((e) => e.layer !== l.id && get().selection.includes(e.id))).map((l) => ({ nome: `Mover para ${l.name}`, run: () => moveToLayer(get().selection, l.id) })) : [],
      items: get().selection.length
        ? ['editar-texto', 'seguir', 'ligar', 'desligar', null, 'recortar', 'copiar', 'colar', 'duplicar', 'copiar-png', 'guardar-selecao', null, 'copiar-estilo', 'colar-estilo', null, 'frente', 'avancar', 'recuar', 'fundo', null, 'agrupar', 'desagrupar', 'bloquear', 'ocultar', null, 'apagar']
        : ['colar', 'tudo', null, 'modelo', 'portal', 'organizar-lr', 'organizar-tb', null, 'ver-tudo', 'malha', 'encaixe', 'tema', null, 'copiar-png', 'creditos', 'exportar'],
    })
    const key = (e: KeyboardEvent) => {
      const s = get()
      // Salvar funciona até com o cursor num campo de busca.
      if ((typing(e) && !(e.ctrlKey && e.key.toLowerCase() === 's')) || s.dialog || s.ask || s.pick || e.defaultPrevented) return
      if (e.key === 'Escape') {
        if (b.abort()) return
        if (s.tool !== 'select') set({ tool: 'select' })
        else if (s.selection.length) select([])
        return
      }
      if (b.busy) return
      const onButton = (e.target as HTMLElement)?.closest?.('button, input')
      if (onButton && ((e.key === 'Enter' && !e.ctrlKey) || e.key.startsWith('Arrow'))) return
      if (handleKey(e)) e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key); b.destroy() }
  }, [openMenu])

  const point = (e: React.DragEvent) => toWorld({ x: e.clientX - viewport.x, y: e.clientY - viewport.y })
  const drop = (e: React.DragEvent) => {
    e.preventDefault()
    const at = point(e), kind = e.dataTransfer.getData(DRAG) as ShapeKind, icon = e.dataTransfer.getData(ICON_DRAG), web = e.dataTransfer.getData(WEB_DRAG)
    if (kind in SHAPES) board.current!.place(kind, at)
    else if (icon) { const i = get().icons?.find((x) => x.id === icon); if (i) place(i, at) } else if (web) void importWeb(JSON.parse(web)).then((i) => i && place(i, at))
    else if (e.dataTransfer.files.length) void dropFiles([...e.dataTransfer.files], at)
  }
  return (
    <>
      <main>
        <Rail />
        <div className="stage" ref={root} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }} onDrop={drop}>
          <canvas ref={base} /><canvas ref={top} aria-label="Quadro de desenho" />
          <Editor />
          <Library openMenu={openMenu} />
          <Inspector openMenu={openMenu} />
        </div>
      </main>
      <Footer openMenu={openMenu} />
      {choosing && <ShapePicker from={choosing} close={stopChoosing} onPick={(kind) => { setChoosing(null); board.current?.sprout(choosing.id, choosing.dir, kind) }} />}
    </>
  )
}

/** Esquadro com uma curva à mão: o técnico e o rascunho na mesma marca. */
export const Mark = () => (
  <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden>
    <path d="M3 2.5V19H19.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M7 12V15H10Z" fill="currentColor" />
    <path d="M10 5.5C12 2 14.5 3 14 5.5C13.5 8 16.5 9 19 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
  </svg>
)

function TitleBar({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const view = useApp((s) => s.view), theme = useApp((s) => s.theme)
  const themes = <IconButton label={theme === 'perola' ? 'Mudar para noite' : 'Mudar para pérola'} keys="Shift+D" onClick={() => setTheme(theme === 'perola' ? 'noite' : 'perola')}>{theme === 'perola' ? <Moon size={16} /> : <Sun size={16} />}</IconButton>
  if (view === 'home') return <header className="titlebar"><span className="brand still"><Mark />Prancheta</span><span /><span /><div className="actions">{themes}</div></header>
  return (
    <header className="titlebar">
      <Trail openMenu={openMenu} />
      <span />
      <button type="button" className="search" onClick={act.comandos.run}><Search size={14} /><span>Buscar</span><kbd>Ctrl+K</kbd></button>
      <div className="actions">
        {themes}
        <Ties />
        <button type="button" className="primary" onClick={act.exportar.run} title="Exportar  (Ctrl+E)"><Share size={14} /><span>Exportar</span></button>
      </div>
    </header>
  )
}

/** Caminho até aqui: início, boards percorridos e o nome do atual. */
function Trail({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const doc = useApp((s) => s.doc), trail = useApp((s) => s.trail), dirty = useApp(isDirty)
  const open = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    openMenu({
      x: r.left, y: r.bottom + 4, items: [doc.library ? 'renomear' : 'guardar', null, 'novo', 'abrir', 'salvar', 'salvar-como', null, 'portal', 'mapa', null, 'modelo', 'diagrama', 'organizar-lr', 'organizar-tb', null, 'exportar', 'copiar-png', 'creditos', null, 'atalhos'],
    })
  }
  return (
    <nav className="trail" aria-label="Caminho">
      <button type="button" className="brand" title="Meus boards  (Ctrl+H)" aria-label="Meus boards" onClick={act.inicio.run}><Mark /></button>
      {trail.slice(-2).map((t) => <span key={t.id}><button type="button" className="step" onClick={() => void openBoard(t.id)}>{t.name}</button><i>/</i></span>)}
      <button type="button" className="docname" aria-haspopup="menu" onClick={open}><span>{doc.name}</span><ChevronDown size={13} /></button>
      {!doc.library && <em className="state">{dirty ? 'não salvo' : 'arquivo avulso'}</em>}
    </nav>
  )
}

/** Boards ligados a este, em qualquer direção. */
function Ties() {
  const lib = useApp((s) => s.lib), doc = useApp((s) => s.doc), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) } }
    addEventListener('pointerdown', out, true); addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', esc, true) }
  }, [open])
  useEffect(() => setOpen(false), [doc.id])
  if (!lib || !doc.library) return null
  const n = neighbours(doc.id, lib.boards, lib.meta.relations), total = new Set([...n.to, ...n.from, ...n.made.map((m) => m.board)].map((b) => b.id)).size
  const row = (b: BoardInfo, note = '') => <button key={b.id + note} type="button" onClick={() => void openBoard(b.id)}><Thumb board={b} /><span>{b.name}</span>{note && <small>{note}</small>}</button>
  return (
    <div className="ties-box" ref={box}>
      <button type="button" className="soft" aria-expanded={open} onClick={() => setOpen(!open)}><Waypoints size={15} /><span>Conexões</span>{total > 0 && <b>{total}</b>}</button>
      {open && (
        <div className="popover" role="dialog" aria-label="Conexões deste board">
          {n.to.length > 0 && <section><h2>Daqui para</h2>{n.to.map((b) => row(b))}</section>}
          {n.from.length > 0 && <section><h2>Chegam aqui</h2>{n.from.map((b) => row(b))}</section>}
          {n.made.length > 0 && <section><h2>Ligados no mapa</h2>{n.made.map((m) => row(m.board, m.relation.text || ' '))}</section>}
          {!total && <p className="hint">Este board ainda não tem conexões. Coloque um portal no desenho ou ligue os dois no mapa.</p>}
          <footer>
            <button type="button" className="soft" onClick={() => { setOpen(false); act.portal.run() }}>Colocar portal</button>
            <button type="button" className="soft" onClick={() => { setOpen(false); act.mapa.run() }}>Abrir mapa</button>
          </footer>
        </div>
      )}
    </div>
  )
}

const TOOLS: [Tool, string, typeof Hand][] = [['select', 'selecionar', MousePointer2], ['hand', 'mover-tela', Hand], ['link', 'seta', MoveUpRight], ['line', 'linha', Slash], ['draw', 'lapis', Pencil], ['text', 'texto', Type], ['eraser', 'borracha', Eraser]]
function Rail() {
  const tool = useApp((s) => s.tool), shape = useApp((s) => s.shape), drawer = useApp((s) => s.drawer), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length)
  return (
    <nav className="rail" aria-label="Ferramentas">
      <IconButton label="Formas" keys="S" active={drawer === 'formas'} className="drawer-btn" onClick={act.biblioteca.run}><Shapes size={18} /></IconButton>
      <IconButton label="Ícones" keys="I" active={drawer === 'icones'} className="drawer-btn" onClick={act.icones.run}><Blocks size={18} /></IconButton>
      <IconButton label="Camadas" keys="C" active={drawer === 'camadas'} className="drawer-btn" onClick={act.camadas.run}><LayersIcon size={18} /></IconButton>
      <IconButton label="Diagrama por texto" keys="Ctrl+M" onClick={act.diagrama.run}><Workflow size={18} /></IconButton>
      <hr />
      {TOOLS.slice(0, 2).map(([t, id, Icon]) => <IconButton key={t} label={act[id].nome} keys={act[id].keys![0]} active={tool === t} onClick={act[id].run}><Icon size={18} /></IconButton>)}
      <IconButton label={SHAPES[shape].nome} active={tool === 'shape'} onClick={() => act[`forma-${shape}`].run()}><ShapeIcon kind={shape} size={22} /></IconButton>
      {TOOLS.slice(2).map(([t, id, Icon]) => <IconButton key={t} label={act[id].nome} keys={act[id].keys![0]} active={tool === t} onClick={act[id].run}><Icon size={18} /></IconButton>)}
      <span className="grow" />
      <IconButton label="Desfazer" keys="Ctrl+Z" disabled={!past} onClick={act.desfazer.run}><Undo2 size={18} /></IconButton>
      <IconButton label="Refazer" keys="Ctrl+Y" disabled={!future} onClick={act.refazer.run}><Redo2 size={18} /></IconButton>
    </nav>
  )
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function Library({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const open = useApp((s) => s.drawer), tool = useApp((s) => s.tool), shape = useApp((s) => s.shape), [q, setQ] = useState('')
  if (!open) return null
  const found = (Object.keys(SHAPES) as ShapeKind[]).filter((k) => plain(`${SHAPES[k].nome} ${SHAPES[k].busca ?? ''}`).includes(plain(q.trim())))
  const head = (
    <div className="lib-tabs">
      <div role="tablist"><button type="button" role="tab" aria-selected={open === 'formas'} onClick={() => set({ drawer: 'formas' })}>Formas</button><button type="button" role="tab" aria-selected={open === 'icones'} onClick={() => set({ drawer: 'icones' })}>Ícones</button><button type="button" role="tab" aria-selected={open === 'camadas'} onClick={() => set({ drawer: 'camadas' })}>Camadas</button></div>
      <IconButton label="Fechar painel" onClick={() => set({ drawer: null })}><ChevronLeft size={16} /></IconButton>
    </div>
  )
  if (open === 'camadas') return <aside className="panel library" aria-label="Camadas">{head}<Layers openMenu={openMenu} /></aside>
  if (open === 'icones') return <aside className="panel library" aria-label="Ícones">{head}<IconPanel openMenu={openMenu} /></aside>
  return (
    <aside className="panel library" aria-label="Formas">
      {head}
      <label className="find"><Search size={15} /><input type="search" placeholder="Buscar forma" aria-label="Buscar forma" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="lib-list">
        {(['Básicas', 'Fluxo', 'Arquitetura'] as const).map((g) => {
          const list = found.filter((k) => SHAPES[k].grupo === g)
          return list.length ? (
            <section key={g}><h2>{g}</h2><div className="shapes">
              {list.map((k) => (
                <button key={k} type="button" draggable aria-pressed={tool === 'shape' && shape === k} title={SHAPES[k].nome} onDragStart={(e) => { e.dataTransfer.setData(DRAG, k); e.dataTransfer.effectAllowed = 'copy' }} onClick={act[`forma-${k}`].run}>
                  <ShapeIcon kind={k} size={32} /><span>{SHAPES[k].nome}</span>
                </button>
              ))}
            </div></section>
          ) : null
        })}
        {!found.length && <p className="hint">Nenhuma forma com esse nome.</p>}
      </div>
    </aside>
  )
}

function Footer({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const pages = useApp((s) => s.pages), page = useApp((s) => s.page), z = useApp((s) => cameraOf(s).z), grid = useApp((s) => s.grid), snap = useApp((s) => s.snap)
  const [naming, setNaming] = useState<string | null>(null)
  const rename = (id: string, v: string) => { setNaming(null); const n = v.trim(); if (n && n !== pages.find((p) => p.id === id)?.name) renamePage(id, n) }
  return (
    <footer className="bottombar">
      <div className="tabs" role="tablist" aria-label="Páginas">
        {pages.map((p, i) => naming === p.id
          ? <input key={p.id} autoFocus defaultValue={p.name} aria-label="Nome da página" onFocus={(e) => e.target.select()} onBlur={(e) => rename(p.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(null) }} />
          : (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === page} title="Duplo clique renomeia. Botão direito mostra mais opções." onClick={() => goToPage(p.id)} onDoubleClick={() => setNaming(p.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                openMenu({
                  x: e.clientX, y: e.clientY, up: true, items: [], extra: [
                    { nome: 'Renomear', run: () => setNaming(p.id) }, { nome: 'Duplicar página', run: () => duplicatePage(p.id) },
                    ...(i > 0 ? [{ nome: 'Mover para a esquerda', run: () => movePage(p.id, i - 1) }] : []), ...(i < pages.length - 1 ? [{ nome: 'Mover para a direita', run: () => movePage(p.id, i + 1) }] : []),
                    ...(pages.length > 1 ? [{ nome: 'Apagar página', run: () => removePage(p.id) }] : []),
                  ],
                })
              }}>{p.name}</button>
          ))}
        <IconButton label="Nova página" onClick={() => addPage()}><Plus size={16} /></IconButton>
      </div>
      <div className="view">
        <IconButton label="Malha" keys="Shift+G" active={grid} onClick={act.malha.run}><Grid3x3 size={16} /></IconButton>
        <IconButton label="Encaixe" keys="Shift+S" active={snap} onClick={act.encaixe.run}><Magnet size={16} /></IconButton>
        <hr />
        <IconButton label="Afastar" keys="Ctrl+-" onClick={act['zoom-menos'].run}><Minus size={16} /></IconButton>
        <button type="button" className="zoom" title="Voltar a 100%  (Ctrl+0)" onClick={act['zoom-100'].run}>{Math.round(z * 100)}%</button>
        <IconButton label="Aproximar" keys="Ctrl+=" onClick={act['zoom-mais'].run}><Plus size={16} /></IconButton>
        <IconButton label={act['ver-tudo'].nome} keys="Shift+1" onClick={act['ver-tudo'].run}><Maximize size={15} /></IconButton>
      </div>
    </footer>
  )
}
