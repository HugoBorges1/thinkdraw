import { ArrowLeft, ChevronDown, ChevronLeft, CircleHelp, Download, Languages, Maximize, Minus, Plus, Search, Settings, TriangleAlert, Waypoints } from 'lucide-react'
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { BoardInfo } from '../../electron/api'
import { act, handleKey } from '../actions'
import { openBoard } from '../boards'
import { neighbours } from '../core/graph'
import { keyOf } from '../keys'
import { langNow, usePrefs } from '../state/prefs'
import { SHAPES } from '../core/shapes'
import { plain } from '../core/text'
import type { ShapeKind } from '../core/types'
import { dropFiles } from '../files'
import { importWeb, place } from '../icons'
import { addPage, cameraOf, duplicatePage, elementsOf, get, goToPage, isDirty, layersOf, moveToLayer, movePage, removePage, renamePage, select, set, toWorld, useApp, viewport, type Drawer } from '../state/store'
import { Board, typing, type Sprout } from './board'
import { Dialogs } from './Dialogs'
import { Editor } from './Editor'
import { Home } from './Home'
import { ICON_DRAG, IconPanel, WEB_DRAG } from './IconPanel'
import { Hint } from './Hint'
import { Inspector } from './Inspector'
import { HISTORY, PANELS, TOOLS_SIGNS, type Sign } from './signs'
import { Tip } from './Tip'
import { Tour } from './Tour'
import { Layers } from './Layers'
import { useLeave } from './motion'
import { ShapePicker } from './ShapePicker'
import { Mark, Splash } from './Splash'
import { IconButton, Menu, ShapeIcon, Thumb, type MenuState } from './parts'
import { getLang, tr } from '../i18n'

const DRAG = 'application/x-prancheta-forma'

export function App() {
  const view = useApp((s) => s.view), toast = useApp((s) => s.toast), lang = usePrefs((p) => langNow(p.lang))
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
    // Trocar o idioma remonta a janela inteira: nenhum texto fica para trás. O que está aberto vive no estado e continua.
    <div key={lang} className={`app ${view}`}>
      <TitleBar openMenu={setMenu} />
      <Safe key={view}>{view === 'home' ? <Home openMenu={setMenu} /> : <Workspace openMenu={setMenu} />}</Safe>
      {toast && <Toast key={toast.id} text={toast.text} bad={toast.bad} />}
      <Tour />
      <Tip />
      <Splash />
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
        <h1>{tr('Algo quebrou ao desenhar esta tela')}</h1>
        <p>{tr('O arquivo continua no disco como estava na última gravação. Detalhe técnico: {motivo}', { motivo: this.state.error.message })}</p>
        <div><button type="button" className="primary" onClick={() => back(true)}>{tr('Voltar aos boards')}</button><button type="button" className="soft" onClick={() => back(false)}>{tr('Tentar de novo')}</button></div>
      </div>
    )
  }
}

function Toast({ text, bad }: { text: string; bad?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, { opacity: 0, transform: 'translateY(6px)' }, 160)
  return <div ref={ref} className={`toast ${bad ? 'bad' : ''}`} role="status">{bad && <TriangleAlert size={16} />}{text}</div>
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
      extra: get().selection.length && layersOf(get()).length > 1 ? layersOf(get()).toReversed().filter((l) => !l.hidden && !l.locked && elementsOf(get()).some((e) => e.layer !== l.id && get().selection.includes(e.id))).map((l) => ({ nome: tr('Mover para {nome}', { nome: l.name }), run: () => moveToLayer(get().selection, l.id) })) : [],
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
          <canvas ref={base} /><canvas ref={top} aria-label={tr('Quadro de desenho')} />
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

function TitleBar({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const view = useApp((s) => s.view)
  usePrefs((p) => p.keys)
  const gear = <>
    <button type="button" className="icon-btn" aria-label={tr('Ajuda')} aria-haspopup="menu" title={tr('Ajuda')} data-tecla={keyOf('ajuda')} data-sobre={tr('Tutorial, símbolos e atalhos.')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openMenu({ x: r.left - 120, y: r.bottom + 4, items: ['tutorial', 'ajuda', 'atalhos'] }) }}><CircleHelp size={17} /></button>
    <IconButton label={tr('Configurações')} acao="ajustes" sobre={tr('Aparência, acessibilidade, sons, atalhos e pasta.')}><Settings size={17} /></IconButton>
  </>
  if (view === 'home') return <header className="titlebar"><span className="brand still"><Mark />ThinkDraw</span><span /><span /><div className="actions"><button type="button" className="soft lang" title={act.idioma.nome} onClick={act.idioma.run}><Languages size={15} /><span lang={getLang() === 'pt' ? 'en' : 'pt-BR'}>{getLang() === 'pt' ? 'English' : 'Português'}</span></button>{gear}</div></header>
  return (
    <header className="titlebar">
      <Trail openMenu={openMenu} />
      <span />
      <button type="button" className="search" onClick={act.comandos.run}><Search size={14} /><span>{tr('Buscar')}</span><kbd>{keyOf('comandos')}</kbd></button>
      <div className="actions">
        {gear}
        <Ties />
        <button type="button" className="primary" onClick={act.exportar.run} title={tr('Exportar')} data-tecla={keyOf('exportar')} data-sobre={tr('Gera PNG, SVG ou PDF.')}><Download size={15} /><span>{tr('Exportar')}</span></button>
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
    <nav className="trail" aria-label={tr('Caminho')}>
      <button type="button" className="back" title={tr('Voltar para Meus boards')} data-tecla={keyOf('inicio')} data-sobre={tr('Este board se salva sozinho.')} onClick={act.inicio.run}><ArrowLeft size={16} />{tr('Boards')}</button><i>/</i>
      {trail.slice(-2).map((t) => <span key={t.id}><button type="button" className="step" onClick={() => void openBoard(t.id)}>{t.name}</button><i>/</i></span>)}
      <button type="button" className="docname" aria-haspopup="menu" onClick={open}><span>{doc.name}</span><ChevronDown size={13} /></button>
      {!doc.library && <em className="state">{dirty ? tr('não salvo') : tr('arquivo avulso')}</em>}
    </nav>
  )
}

function Popover({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, { opacity: 0 }, 90)
  return <div ref={ref} className="popover" role="dialog" aria-label={label}>{children}</div>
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
      <button type="button" className="soft" aria-expanded={open} onClick={() => setOpen(!open)}><Waypoints size={15} /><span>{tr('Conexões')}</span>{total > 0 && <b>{total}</b>}</button>
      {open && (
        <Popover label={tr('Conexões deste board')}>
          {n.to.length > 0 && <section><h2>{tr('Daqui para')}</h2>{n.to.map((b) => row(b))}</section>}
          {n.from.length > 0 && <section><h2>{tr('Chegam aqui')}</h2>{n.from.map((b) => row(b))}</section>}
          {n.made.length > 0 && <section><h2>{tr('Ligados no mapa')}</h2>{n.made.map((m) => row(m.board, m.relation.text || ' '))}</section>}
          {!total && <p className="hint">{tr('Este board ainda não tem conexões. Coloque um portal no desenho ou ligue os dois no mapa.')}</p>}
          <footer>
            <button type="button" className="soft" onClick={() => { setOpen(false); act.portal.run() }}>{tr('Colocar portal')}</button>
            <button type="button" className="soft" onClick={() => { setOpen(false); act.mapa.run() }}>{tr('Abrir mapa')}</button>
          </footer>
        </Popover>
      )}
    </div>
  )
}

/** Item da barra: símbolo e nome juntos. */
function Item({ sign, id, active, disabled, run }: { sign: Sign; id: string; active?: boolean; disabled?: boolean; run?: () => void }) {
  return <IconButton label={sign.nome} acao={sign.acao} sobre={sign.sobre} active={active} disabled={disabled} som={id in TOOLS_SIGNS || id in HISTORY ? '' : undefined} sinal={id} className={id in TOOLS_SIGNS || id in HISTORY ? '' : 'drawer-btn'} onClick={run}>{sign.icon}<small>{sign.nome}</small></IconButton>
}
const DRAWERS: Record<string, Drawer> = { biblioteca: 'formas', icones: 'icones', camadas: 'camadas' }
function Rail() {
  const tool = useApp((s) => s.tool), shape = useApp((s) => s.shape), drawer = useApp((s) => s.drawer), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length)
  return (
    <nav className="rail" aria-label={tr('Barra lateral')}>
      <div role="group" aria-label={tr('Painéis')}>{PANELS.map((p) => <Item key={p.nome} id={p.acao!} sign={p} active={DRAWERS[p.acao!] ? drawer === DRAWERS[p.acao!] : undefined} />)}</div>
      <hr />
      <div role="group" aria-label={tr('Ferramentas')}>
        {(Object.keys(TOOLS_SIGNS) as (keyof typeof TOOLS_SIGNS)[]).map((t) => t === 'shape'
          ? <Item key={t} id={t} sign={{ ...TOOLS_SIGNS.shape, icon: <ShapeIcon kind={shape} size={21} />, sobre: `${SHAPES[shape].nome}. ${TOOLS_SIGNS.shape.sobre}` }} active={tool === t} run={act[`forma-${shape}`].run} />
          : <Item key={t} id={t} sign={TOOLS_SIGNS[t]} active={tool === t} />)}
      </div>
      <span className="grow" />
      <div role="group" aria-label={tr('Histórico')}><Item id="undo" sign={HISTORY.undo} disabled={!past} /><Item id="redo" sign={HISTORY.redo} disabled={!future} /></div>
    </nav>
  )
}

function Library({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const open = useApp((s) => s.drawer), tool = useApp((s) => s.tool), shape = useApp((s) => s.shape), [q, setQ] = useState('')
  if (!open) return null
  const found = (Object.keys(SHAPES) as ShapeKind[]).filter((k) => plain(`${SHAPES[k].nome} ${SHAPES[k].busca ?? ''}`).includes(plain(q.trim())))
  const head = (
    <div className="lib-tabs">
      <div role="tablist"><button type="button" role="tab" aria-selected={open === 'formas'} onClick={() => set({ drawer: 'formas' })}>{tr('Formas')}</button><button type="button" role="tab" aria-selected={open === 'icones'} onClick={() => set({ drawer: 'icones' })}>{tr('Ícones')}</button><button type="button" role="tab" aria-selected={open === 'camadas'} onClick={() => set({ drawer: 'camadas' })}>{tr('Camadas')}</button></div>
      <IconButton label={tr('Fechar painel')} sobre={tr('Abra de novo pela barra lateral.')} onClick={() => set({ drawer: null })}><ChevronLeft size={16} /></IconButton>
    </div>
  )
  if (open === 'camadas') return <aside className="panel library" aria-label={tr('Camadas')}>{head}<Layers openMenu={openMenu} /></aside>
  if (open === 'icones') return <aside className="panel library" aria-label={tr('Ícones')}>{head}<IconPanel openMenu={openMenu} /></aside>
  return (
    <aside className="panel library" aria-label={tr('Formas')}>
      {head}
      <label className="find"><Search size={15} /><input type="search" placeholder={tr('Buscar forma')} aria-label={tr('Buscar forma')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="lib-list">
        {(['Básicas', 'Fluxo', 'Arquitetura'] as const).map((g) => {
          const list = found.filter((k) => SHAPES[k].grupo === g)
          return list.length ? (
            <section key={g}><h2>{tr(g)}</h2><div className="shapes">
              {list.map((k) => (
                <button key={k} type="button" draggable aria-pressed={tool === 'shape' && shape === k} title={SHAPES[k].nome} data-tecla={keyOf(`forma-${k}`)} onDragStart={(e) => { e.dataTransfer.setData(DRAG, k); e.dataTransfer.effectAllowed = 'copy' }} onClick={act[`forma-${k}`].run}>
                  <ShapeIcon kind={k} size={32} /><span>{SHAPES[k].nome}</span>
                </button>
              ))}
            </div></section>
          ) : null
        })}
        {!found.length && <p className="hint">{tr('Nenhuma forma com esse nome.')}</p>}
      </div>
    </aside>
  )
}

function Footer({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const pages = useApp((s) => s.pages), page = useApp((s) => s.page), z = useApp((s) => cameraOf(s).z)
  const [naming, setNaming] = useState<string | null>(null)
  const rename = (id: string, v: string) => { setNaming(null); const n = v.trim(); if (n && n !== pages.find((p) => p.id === id)?.name) renamePage(id, n) }
  return (
    <footer className="bottombar">
      <div className="tabs" role="tablist" aria-label={tr('Páginas')}>
        {pages.map((p, i) => naming === p.id
          ? <input key={p.id} autoFocus defaultValue={p.name} aria-label={tr('Nome da página')} onFocus={(e) => e.target.select()} onBlur={(e) => rename(p.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(null) }} />
          : (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === page} title={`${p.name}\n${tr('Duplo clique renomeia. Botão direito mostra mais opções.')}`} onClick={() => goToPage(p.id)} onDoubleClick={() => setNaming(p.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                openMenu({
                  x: e.clientX, y: e.clientY, up: true, items: [], extra: [
                    { nome: tr('Renomear'), run: () => setNaming(p.id) }, { nome: tr('Duplicar página'), run: () => duplicatePage(p.id) },
                    ...(i > 0 ? [{ nome: tr('Mover para a esquerda'), run: () => movePage(p.id, i - 1) }] : []), ...(i < pages.length - 1 ? [{ nome: tr('Mover para a direita'), run: () => movePage(p.id, i + 1) }] : []),
                    ...(pages.length > 1 ? [{ nome: tr('Apagar página'), run: () => removePage(p.id) }] : []),
                  ],
                })
              }}>{p.name}</button>
          ))}
        <IconButton label={tr('Nova página')} onClick={() => addPage()}><Plus size={16} /></IconButton>
      </div>
      <Hint />
      <div className="view">
        <IconButton acao="zoom-menos"><Minus size={16} /></IconButton>
        <button type="button" className="zoom" title={tr('Voltar a 100%')} data-tecla={keyOf('zoom-100')} onClick={act['zoom-100'].run}>{Math.round(z * 100)}%</button>
        <IconButton acao="zoom-mais"><Plus size={16} /></IconButton>
        <IconButton acao="ver-tudo"><Maximize size={15} /></IconButton>
      </div>
    </footer>
  )
}
