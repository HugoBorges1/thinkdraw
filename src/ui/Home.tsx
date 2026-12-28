import { ArrowDownUp, ChevronDown, Folder, FolderPlus, LayoutGrid, Plus, Search, Star, Waypoints } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BoardInfo } from '../../electron/api'
import { act } from '../actions'
import { askRename, chooseRoot, createFolder, duplicateBoard, moveBoard, newBoard, openBoard, openRecent, pickRelation, removeFolder, renameFolder, retryLibrary, toggleFavorite, trashBoard } from '../boards'
import { bridge } from '../bridge'
import { neighbours } from '../core/graph'
import { set, useApp, type HomeView } from '../state/store'
import { BoardMap } from './BoardMap'
import { setPrefs, usePrefs } from '../state/prefs'
import { useFlip } from './motion'
import { Mark } from './Splash'
import { Templates, Thumb, type MenuState } from './parts'

const DRAG = 'application/x-prancheta-board'
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const go = (home: Partial<HomeView>) => set((s) => ({ home: { ...s.home, ...home } }))

const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536e6], ['month', 2592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]]
const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
export function ago(t: number): string {
  const d = Date.now() - t
  for (const [u, ms] of units) if (d >= ms) return rtf.format(-Math.floor(d / ms), u)
  return 'agora mesmo'
}

export function boardMenu(b: BoardInfo, folders: string[], fav: boolean): MenuState['extra'] {
  return [
    { nome: 'Abrir', run: () => void openBoard(b.id) },
    { nome: fav ? 'Tirar dos favoritos' : 'Favoritar', run: () => toggleFavorite(b.id) },
    { nome: 'Renomear…', run: () => askRename(b.id, b.name) },
    { nome: 'Duplicar', run: () => void duplicateBoard(b.id) },
    { nome: 'Conectar a outro board…', run: () => pickRelation(b) },
    null,
    ...(b.folder ? [{ nome: 'Tirar da coleção', run: () => void moveBoard(b.id, '') }] : []),
    ...folders.filter((f) => f !== b.folder).map((f) => ({ nome: `Mover para ${f}`, run: () => void moveBoard(b.id, f) })),
    null,
    { nome: 'Mandar para a Lixeira', run: () => void trashBoard(b.id) },
  ]
}

export function Home({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const lib = useApp((s) => s.lib), libError = useApp((s) => s.libError), home = useApp((s) => s.home)
  const [outside, setOutside] = useState<{ path: string; name: string }[]>([])
  useEffect(() => { void bridge.recents().then(setOutside, () => {}) }, [])
  const boards = lib?.boards ?? [], folders = lib?.folders ?? [], meta = lib?.meta
  const list = useMemo(() => {
    const words = plain(home.q).split(/\s+/).filter(Boolean)
    return boards
      .filter((b) => (home.tab === 'favoritos' ? meta?.favorites.includes(b.id) : home.tab === 'colecao' ? b.folder === home.folder : true))
      .filter((b) => { const t = plain(`${b.name} ${b.folder} ${b.text}`); return words.every((w) => t.includes(w)) })
      .sort((a, b) => (home.sort === 'nome' ? a.name.localeCompare(b.name, 'pt-BR', { numeric: true }) : home.sort === 'criado' ? b.created - a.created : b.modified - a.modified))
  }, [boards, home, meta])
  const cards = useRef<HTMLDivElement>(null), fresh = usePrefs((p) => p.tour === 'novo')
  useFlip(cards, `${home.tab}|${home.folder}|${list.map((b) => b.id).join()}`)
  if (!lib) return (
    <div className="home"><Moon />
      {libError && (
        <div className="broken" role="alert">
          <h1>Não foi possível abrir sua pasta de boards</h1>
          <p>{libError} Se ela fica num pendrive ou na rede, conecte e tente de novo.</p>
          <div><button type="button" className="primary" onClick={() => void retryLibrary()}>Tentar de novo</button><button type="button" className="soft" onClick={() => void chooseRoot()}>Usar outra pasta</button></div>
        </div>
      )}
    </div>
  )

  const title = home.tab === 'mapa' ? 'Mapa de conexões' : home.tab === 'favoritos' ? 'Favoritos' : home.tab === 'colecao' ? home.folder : 'Meus boards'
  const tab = (id: HomeView['tab'], label: string, icon: React.ReactNode, count?: number) => (
    <button type="button" aria-current={home.tab === id ? 'page' : undefined} onClick={() => go({ tab: id })}>{icon}<span>{label}</span>{count !== undefined && <small>{count}</small>}</button>
  )
  const drop = (folder: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); e.currentTarget.classList.add('over') } },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.classList.remove('over'),
    onDrop: (e: React.DragEvent) => { e.currentTarget.classList.remove('over'); const id = e.dataTransfer.getData(DRAG); if (id) { e.preventDefault(); void moveBoard(id, folder) } },
  })
  return (
    <div className="home">
      <Moon />
      <nav className="side" aria-label="Boards">
        <button type="button" className="primary new" onClick={act.novo.run}><Plus size={16} />Novo board</button>
        <div {...drop('')}>{tab('todos', 'Todos', <LayoutGrid size={16} />, boards.length)}</div>
        {tab('favoritos', 'Favoritos', <Star size={16} />, meta!.favorites.length)}
        {tab('mapa', 'Mapa', <Waypoints size={16} />)}
        <div className="side-head"><h2>Coleções</h2><button type="button" className="icon-btn" aria-label="Nova coleção" title="Nova coleção" onClick={createFolder}><FolderPlus size={15} /></button></div>
        <div className="side-list">
          {folders.map((f) => (
            <button key={f} type="button" aria-current={home.tab === 'colecao' && home.folder === f ? 'page' : undefined} onClick={() => go({ tab: 'colecao', folder: f })} {...drop(f)}
              onContextMenu={(e) => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY, items: [], extra: [{ nome: 'Renomear…', run: () => renameFolder(f) }, { nome: 'Desfazer coleção', run: () => void removeFolder(f) }] }) }}>
              <Folder size={16} /><span>{f}</span><small>{boards.filter((b) => b.folder === f).length}</small>
            </button>
          ))}
          {!folders.length && <p className="hint">Crie uma coleção e arraste boards para ela.</p>}
        </div>
      </nav>

      <section className="shelf">
        <header>
          <h1>{title}</h1>
          <label className="find"><Search size={15} /><input type="search" placeholder="Buscar por nome ou texto" aria-label="Buscar boards" value={home.q} onChange={(e) => go({ q: e.target.value })} /></label>
          {home.tab !== 'mapa' && (
            <button type="button" className="soft" onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              openMenu({ x: r.left, y: r.bottom + 4, items: [], extra: ([['modificado', 'Última edição'], ['criado', 'Data de criação'], ['nome', 'Nome']] as const).map(([sort, nome]) => ({ nome, on: home.sort === sort, run: () => go({ sort }) })) })
            }}><ArrowDownUp size={14} />{{ modificado: 'Última edição', criado: 'Criação', nome: 'Nome' }[home.sort]}<ChevronDown size={13} /></button>
          )}
          <button type="button" className="soft" onClick={act.abrir.run}>Abrir arquivo</button>
        </header>
        {home.tab === 'mapa' ? <BoardMap boards={list} all={boards} openMenu={openMenu} /> : (
          <div className="shelf-scroll">
            {fresh && <div className="invite"><Mark /><div><strong>Primeira vez aqui?</strong><p>Em dois minutos você desenha, liga e guarda o seu primeiro diagrama.</p></div><button type="button" className="primary" onClick={act.tutorial.run}>Fazer o tutorial</button><button type="button" className="soft" onClick={() => setPrefs({ tour: 'visto' })}>Agora não</button></div>}
            {list.length > 0 && (
              <div className="cards" ref={cards}>
                {list.map((b) => {
                  const fav = meta!.favorites.includes(b.id), n = neighbours(b.id, boards, meta!.relations), links = new Set([...n.to, ...n.from, ...n.made.map((m) => m.board)].map((x) => x.id)).size
                  return (
                    <article key={b.id} data-flip={b.id} className="card" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, b.id); e.dataTransfer.effectAllowed = 'move' }}
                      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`) }}
                      onContextMenu={(e) => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY, items: [], extra: boardMenu(b, folders, fav) }) }}>
                      <button type="button" className="open" aria-label={`Abrir ${b.name}`} onClick={() => void openBoard(b.id)}>
                        <span className="card-thumb" data-card={b.id}><Thumb board={b} /></span>
                        <strong>{b.name}</strong>
                        <small>{ago(b.modified)}{links > 0 && <span className="ties"><Waypoints size={12} />{links}</span>}</small>
                      </button>
                      <button type="button" className="fav" aria-pressed={fav} aria-label={fav ? `Tirar ${b.name} dos favoritos` : `Favoritar ${b.name}`} onClick={() => toggleFavorite(b.id)}><Star size={15} /></button>
                    </article>
                  )
                })}
              </div>
            )}
            {!list.length && (home.q ? <p className="nothing">Nenhum board com “{home.q}”.</p>
              : home.tab === 'favoritos' ? <p className="nothing">Clique na estrela de um board para ele aparecer aqui.</p>
              : home.tab === 'colecao' ? <p className="nothing">Coleção vazia. Crie um board aqui ou arraste um de Todos.</p>
              : <div className="begin"><h2>Seu primeiro board</h2><p>Comece em branco ou abra um modelo. Tudo fica salvo no seu computador.</p><Templates onBlank={() => void newBoard()} onPick={(t) => void newBoard('', t.make())} /></div>)}
            {home.tab === 'todos' && !home.q && outside.length > 0 && (
              <section className="outside"><h2>Arquivos de outras pastas</h2>{outside.slice(0, 6).map((f) => <button key={f.path} type="button" onClick={() => void openRecent(f.path)}><strong>{f.name}</strong><small>{f.path}</small></button>)}</section>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

/** Uma pérola baixa na névoa: o único enfeite da tela. */
const Moon = () => <div className="mist" aria-hidden><i className="moon"><i /></i><i className="fog" /></div>
