import { ChevronDown, ChevronLeft, Eraser, Grid3x3, Hand, Magnet, Maximize, Minus, Moon, MousePointer2, MoveUpRight, Pencil, Plus, Redo2, Search, Share, Shapes, Slash, Sun, Type, Undo2, Workflow } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { act, handleKey, setTheme } from '../actions'
import { bridge } from '../bridge'
import { SHAPES } from '../core/shapes'
import { toSvg } from '../core/svg'
import { TEMPLATES } from '../core/templates'
import type { ShapeKind } from '../core/types'
import { docName, dropFiles, openRecent } from '../files'
import { addPage, cameraOf, duplicatePage, elementsOf, fitView, get, goToPage, insert, isDirty, movePage, removePage, renamePage, select, set, toWorld, useApp, viewport, type Tool } from '../state/store'
import { Board, typing } from './board'
import { Dialogs } from './Dialogs'
import { Editor } from './Editor'
import { Inspector } from './Inspector'
import { IconButton, Menu, ShapeIcon, type MenuState } from './parts'

const DRAG = 'application/x-prancheta-forma'

export function App() {
  const root = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), board = useRef<Board | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const toast = useApp((s) => s.toast)

  useEffect(() => {
    const b = (board.current = new Board(root.current!, base.current!, top.current!))
    b.onMenu = ({ x, y }) => setMenu({
      x, y, items: get().selection.length
        ? ['editar-texto', null, 'recortar', 'copiar', 'colar', 'duplicar', 'copiar-png', null, 'copiar-estilo', 'colar-estilo', null, 'frente', 'avancar', 'recuar', 'fundo', null, 'agrupar', 'desagrupar', 'bloquear', null, 'apagar']
        : ['colar', 'tudo', null, 'organizar-lr', 'organizar-tb', null, 'ver-tudo', 'malha', 'encaixe', 'tema', null, 'copiar-png', 'exportar'],
    })
    const key = (e: KeyboardEvent) => {
      if (typing(e) || get().dialog || e.defaultPrevented) return
      if (e.key === 'Escape') {
        if (b.abort()) return
        const s = get()
        if (s.tool !== 'select') set({ tool: 'select' })
        else if (s.selection.length) select([])
        return
      }
      if (b.busy) return
      const onButton = (e.target as HTMLElement)?.closest?.('button, input')
      if (onButton && (e.key === 'Enter' || e.key.startsWith('Arrow'))) return
      if (handleKey(e)) e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key); b.destroy() }
  }, [])

  const point = (e: React.DragEvent) => toWorld({ x: e.clientX - viewport.x, y: e.clientY - viewport.y })
  return (
    <div className="app">
      <TitleBar openMenu={setMenu} />
      <main>
        <Rail />
        <div className="stage" ref={root}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
          onDrop={(e) => {
            e.preventDefault()
            const kind = e.dataTransfer.getData(DRAG) as ShapeKind
            if (kind in SHAPES) board.current!.place(kind, point(e))
            else if (e.dataTransfer.files.length) void dropFiles([...e.dataTransfer.files], point(e))
          }}>
          <canvas ref={base} /><canvas ref={top} aria-label="Quadro de desenho" />
          <Editor />
          <Welcome />
          <Library />
          <Inspector />
          {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`} role="status" key={toast.id}>{toast.text}</div>}
        </div>
      </main>
      <Footer openMenu={setMenu} />
      {menu && <Menu menu={menu} close={closeMenu} />}
      <Dialogs />
    </div>
  )
}

/** Esquadro com uma curva à mão: o técnico e o rascunho na mesma marca. */
export const Mark = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
    <path d="M3 2.5V19H19.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M7 12V15H10Z" fill="currentColor" />
    <path d="M10 5.5C12 2 14.5 3 14 5.5C13.5 8 16.5 9 19 5.5" stroke="var(--carmim)" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

function TitleBar({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const path = useApp((s) => s.path), dirty = useApp(isDirty), theme = useApp((s) => s.theme)
  const open = async (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), rec = await bridge.recents().catch(() => [])
    openMenu({
      x: r.left, y: r.bottom + 4, items: ['novo', 'abrir', 'salvar', 'salvar-como', null, 'exportar', 'copiar-png', null, 'diagrama', 'organizar-lr', 'organizar-tb', null, 'atalhos'],
      extra: rec.filter((f) => f.path !== path).slice(0, 5).map((f) => ({ nome: `Abrir ${f.name}`, run: () => void openRecent(f.path) })),
    })
  }
  return (
    <header className="titlebar">
      <button type="button" className="brand" aria-haspopup="menu" onClick={(e) => void open(e)}><Mark /><span>Prancheta</span><ChevronDown size={14} /></button>
      <span className="docname">{docName(path)}{dirty && <em> (não salvo)</em>}</span>
      <button type="button" className="search" onClick={act.comandos.run}><Search size={15} /><span>Buscar comandos e textos</span><kbd>Ctrl+K</kbd></button>
      <div className="actions">
        <IconButton label={theme === 'papel' ? 'Mudar para planta azul' : 'Mudar para papel'} keys="Shift+D" onClick={() => setTheme(theme === 'papel' ? 'planta' : 'papel')}>{theme === 'papel' ? <Moon size={17} /> : <Sun size={17} />}</IconButton>
        <button type="button" className="ghost" onClick={act.diagrama.run} title="Diagrama por texto  (Ctrl+M)"><Workflow size={16} /><span>Diagrama por texto</span></button>
        <button type="button" className="primary" onClick={act.exportar.run} title="Exportar  (Ctrl+E)"><Share size={15} /><span>Exportar</span></button>
      </div>
    </header>
  )
}

const TOOLS: [Tool, string, typeof Hand][] = [['select', 'selecionar', MousePointer2], ['hand', 'mover-tela', Hand], ['link', 'seta', MoveUpRight], ['line', 'linha', Slash], ['draw', 'lapis', Pencil], ['text', 'texto', Type], ['eraser', 'borracha', Eraser]]
function Rail() {
  const tool = useApp((s) => s.tool), shape = useApp((s) => s.shape), library = useApp((s) => s.library), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length)
  return (
    <nav className="rail" aria-label="Ferramentas">
      <IconButton label={act.biblioteca.nome} keys="S" active={library} onClick={act.biblioteca.run}><Shapes size={19} /></IconButton>
      <hr />
      {TOOLS.slice(0, 2).map(([t, id, Icon]) => <IconButton key={t} label={act[id].nome} keys={act[id].keys![0]} active={tool === t} onClick={act[id].run}><Icon size={19} /></IconButton>)}
      <IconButton label={SHAPES[shape].nome} active={tool === 'shape'} onClick={() => act[`forma-${shape}`].run()}><ShapeIcon kind={shape} size={22} /></IconButton>
      {TOOLS.slice(2).map(([t, id, Icon]) => <IconButton key={t} label={act[id].nome} keys={act[id].keys![0]} active={tool === t} onClick={act[id].run}><Icon size={19} /></IconButton>)}
      <span className="grow" />
      <IconButton label="Desfazer" keys="Ctrl+Z" disabled={!past} onClick={act.desfazer.run}><Undo2 size={18} /></IconButton>
      <IconButton label="Refazer" keys="Ctrl+Y" disabled={!future} onClick={act.refazer.run}><Redo2 size={18} /></IconButton>
    </nav>
  )
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function Library() {
  const open = useApp((s) => s.library), tool = useApp((s) => s.tool), shape = useApp((s) => s.shape), [q, setQ] = useState('')
  if (!open) return null
  const found = (Object.keys(SHAPES) as ShapeKind[]).filter((k) => plain(`${SHAPES[k].nome} ${SHAPES[k].busca ?? ''}`).includes(plain(q.trim())))
  return (
    <aside className="panel library" aria-label="Formas">
      <div className="lib-head"><input type="search" placeholder="Buscar forma" aria-label="Buscar forma" value={q} onChange={(e) => setQ(e.target.value)} /><IconButton label="Ocultar formas" keys="S" onClick={act.biblioteca.run}><ChevronLeft size={17} /></IconButton></div>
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

function Welcome() {
  const empty = useApp((s) => s.pages.length === 1 && !elementsOf(s).length && s.tool === 'select' && !s.editing), theme = useApp((s) => s.theme)
  const cards = useMemo(() => TEMPLATES.map((t) => ({ ...t, svg: `data:image/svg+xml;utf8,${encodeURIComponent(toSvg(t.make(), { theme, background: false, margin: 10 }).svg)}` })), [theme])
  if (!empty) return null
  return (
    <div className="welcome">
      <h1>O que vamos desenhar?</h1>
      <p>Escolha uma forma ao lado, dê um duplo clique para escrever ou comece por um modelo.</p>
      <div className="templates">
        {cards.map((t) => (
          <button key={t.id} type="button" onClick={() => { insert(t.make(), false); fitView() }}>
            <span className="thumb"><img src={t.svg} alt="" /></span><strong>{t.nome}</strong><small>{t.descricao}</small>
          </button>
        ))}
      </div>
    </div>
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
