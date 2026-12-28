import { flushSync } from 'react-dom'
import type { BoardInfo, LibraryMeta, LibraryState, OpenedFile, Relation } from '../electron/api'
import { bridge } from './bridge'
import { calm } from './state/prefs'
import { loadFont } from './fonts'
import { setBoardCards } from './core/display'
import { makeBoard, newPage, parseDoc, serialize, uid } from './core/model'
import { toThumb } from './core/paint'
import type { El, Page } from './core/types'
import { blankDoc, fitView, get, insert, isDirty, loadPages, patch, selected, set, toast, useApp, viewCenter, type Current } from './state/store'

export const message = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (\w*Error: )?/, '') : 'Algo deu errado.')
export const attempt = async <T>(fn: () => Promise<T>): Promise<T | undefined> => { try { return await fn() } catch (e) { toast(message(e), true); return undefined } }

// ---- Lista de boards ---------------------------------------------------------

/** Quando cada miniatura foi feita. Entra no endereço, para a imagem antiga não ficar presa no cache. */
const made = new Map<string, number>()
/** Endereço da miniatura, ou vazio enquanto ela não existe. */
export const thumbUrl = (b: BoardInfo, theme = '{tema}') => (made.has(b.id) ? `miniaturas/${b.id}-${theme}.png?v=${made.get(b.id)}` : '')
const showCards = () => setBoardCards((get().lib?.boards ?? []).map((b) => [b.id, { name: b.name, thumb: thumbUrl(b) }]))

const upsert = (info: BoardInfo) => {
  set((s) => (s.lib ? { lib: { ...s.lib, boards: [...s.lib.boards.filter((b) => b.id !== info.id), info] } } : {}))
  showCards()
}
/** Sobe a cada favorito ou conexão feitos aqui, para uma leitura mais antiga não desfazê-los. */
let edits = 0
export async function refresh() {
  const before = edits
  let lib: LibraryState, thumbs: Record<string, number>
  try { [lib, thumbs] = await Promise.all([bridge.library(), bridge.thumbs()]) } catch (e) { set({ libError: message(e) }); throw e }
  const local = get().lib
  if (edits !== before && local) lib = { ...lib, meta: local.meta }
  for (const [id, t] of Object.entries(thumbs)) made.set(id, Math.max(t, made.get(id) ?? 0))
  set({ lib, libError: null })
  showCards()
  void missingThumbs()
}

async function makeThumb(info: BoardInfo, pages: readonly Page[]) {
  const list = pages.find((p) => p.elements.length)?.elements ?? []
  await Promise.all([...new Set(list.map((e) => e.font))].map(loadFont))
  for (const theme of ['perola', 'noite'] as const) await bridge.thumbSave(info.id, theme, new Uint8Array(await (await toThumb(list, theme)).arrayBuffer()))
  made.set(info.id, Date.now())
  set((s) => (s.lib ? { lib: { ...s.lib } } : {}))
  showCards()
}

/** Boards cuja miniatura mostra um portal com nome ou desenho antigo. */
const stale = new Set<string>()
let drawing = false
/** Boards copiados para a pasta por fora do app ainda não têm miniatura. */
async function missingThumbs() {
  if (drawing) return
  drawing = true
  try {
    for (const b of get().lib?.boards ?? []) {
      if (!stale.delete(b.id) && (made.get(b.id) ?? 0) >= b.modified) continue
      try { await makeThumb(b, parseDoc((await bridge.boardRead(b.id)).text).pages) } catch { /* sem miniatura, o cartão mostra só o nome */ }
    }
  } finally { drawing = false }
}

/** Lê a biblioteca de ícones do disco. Enquanto isso não der certo, nada é gravado por cima dela. */
export async function loadIcons() { set({ icons: await bridge.icons() }) }

/** Refaz todas as miniaturas, por exemplo depois de trocar a paleta de cores. */
export function redrawThumbs() { for (const b of get().lib?.boards ?? []) stale.add(b.id); void missingThumbs() }

export const connections = () => { const s = get(); return s.lib && s.doc.library ? s.lib.boards.find((b) => b.id === s.doc.id) : undefined }

// ---- Salvar --------------------------------------------------------------------

let timer = 0
let chain: Promise<boolean> = Promise.resolve(true)
/** Há uma cópia de recuperação feita porque a pasta recusou uma gravação. */
let rescued = false
async function store(force: boolean): Promise<boolean> {
  const { pages, doc } = get()
  if (!doc.library || (!force && !isDirty(get()))) return true
  try {
    const info = await bridge.boardSave({ id: doc.id, name: doc.name, folder: doc.folder, text: serialize(pages, doc.id) })
    set((s) => (s.doc.id === doc.id ? { saved: pages, doc: { ...s.doc, name: s.doc.name === doc.name ? info.name : s.doc.name, stored: true } } : {}))
    upsert(info)
    if (rescued) { rescued = false; void bridge.draft(null).catch(() => {}) }
    void makeThumb(info, pages).catch(() => {})
    return true
  } catch (e) {
    toast(`Não foi possível salvar. ${message(e)}`, true)
    // O desenho não se perde: fica na cópia de recuperação até a pasta voltar a aceitar gravações.
    rescued = true
    void bridge.draft({ path: null, text: serialize(pages) }).catch(() => {})
    clearTimeout(timer)
    timer = window.setTimeout(() => void flush(), 8000)
    return false
  }
}
/** Grava agora o que estiver pendente. Falso quando não deu. */
export function flush(force = false): Promise<boolean> {
  clearTimeout(timer)
  chain = chain.then(() => store(force), () => store(force))
  return chain
}

/** Boards se salvam sozinhos; arquivos avulsos ganham uma cópia de recuperação. */
export function watchChanges() {
  let last = get().pages, draft = !get().doc.library && isDirty(get())
  const settle = () => {
    const s = get()
    if (s.doc.library) { void flush(); return }
    if (isDirty(s)) { draft = true; void bridge.draft({ path: s.path, text: serialize(s.pages) }).catch(() => {}) }
  }
  useApp.subscribe((s) => {
    if (!isDirty(s) && draft && !s.doc.library) { draft = false; clearTimeout(timer); void bridge.draft(null) }
    if (s.pages === last) return
    last = s.pages
    clearTimeout(timer)
    if (isDirty(s)) timer = window.setTimeout(settle, 700)
  })
}

const outside = (path: string | null, id?: string): Current => blankDoc({ ...(id ? { id } : {}), name: docName(path), library: false, stored: true })
export const docName = (path: string | null) => path?.split(/[\\/]/).pop()?.replace(/\.(thinkdraw|prancheta)$/i, '') ?? 'Sem título'

export async function saveOutside(as = false): Promise<boolean> {
  const { pages, path, doc } = get()
  try {
    const r = await bridge.save(as ? null : path, doc.name, serialize(pages, doc.library ? undefined : doc.id))
    if (!r) return false
    // Num board, "salvar uma cópia" não muda o que está aberto.
    if (!doc.library) set({ saved: pages, path: r.path, doc: { ...doc, name: r.name } })
    toast(doc.library ? `Cópia salva em ${r.name}` : `Salvo em ${r.name}`, false, 'salvar')
    return true
  } catch (e) { toast(`Não foi possível salvar. ${message(e)}`, true); return false }
}
export async function save() {
  if (!get().doc.library) return saveOutside()
  const ok = await flush(true)
  if (ok) toast('Salvo', false, 'salvar')
  return ok
}

/** Deixa o documento atual em segurança antes de abrir outro. Falso cancela a troca. */
export async function leave(): Promise<boolean> {
  const s = get()
  if (s.view === 'home' || !isDirty(s)) return s.doc.library ? flush() : true
  if (s.doc.library) return flush()
  const r = await bridge.confirmDiscard(s.doc.name)
  // Descartado: a troca que vem a seguir não pergunta de novo.
  if (r === 'discard') { await bridge.draft(null); set((n) => ({ saved: n.pages })); return true }
  return r === 'save' && saveOutside()
}

/** Repete até não sobrar nada pendente: dá para editar enquanto o próximo board ainda está sendo lido. */
async function settled(): Promise<boolean> {
  do { if (!(await leave())) return false } while (get().view === 'board' && get().doc.library && isDirty(get()))
  return true
}

// ---- Navegar ---------------------------------------------------------------------

/**
 * Troca de tela com o cartão se abrindo no quadro, e o contrário. Quem se move é uma cópia da miniatura,
 * que não recebe cliques: a tela nova já funciona por baixo desde o primeiro instante.
 */
function transition(fn: () => void, id?: string, fit = false) {
  const card = () => (id ? document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`) : null), stage = () => document.querySelector<HTMLElement>('.stage')
  const place = (el: HTMLElement | null) => { const r = el?.getBoundingClientRect(); return r && r.width ? { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: getComputedStyle(el!).borderTopLeftRadius } : null }
  const opening = !stage(), from = place(card() ?? stage()), image = card()?.querySelector('img')?.src
  flushSync(fn)
  // Só agora o quadro existe e se sabe o tamanho dele.
  if (fit) fitView(undefined, undefined, false)
  if (calm()) return
  const to = place(opening ? stage() : card()), src = image ?? card()?.querySelector('img')?.src
  if (!from || !to) { document.querySelector('.app')?.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); return }
  const ghost = document.createElement('div')
  ghost.className = 'ghost'
  if (src) {
    const img = new Image()
    img.src = src
    img.alt = ''
    ghost.append(img)
    // A miniatura e o desenho real não têm o mesmo enquadramento: uma some antes de o outro aparecer.
    img.animate(opening ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { duration: opening ? 150 : 240, fill: 'both', easing: 'ease-out' })
  }
  document.body.append(ghost)
  ghost.animate([{ ...from, opacity: 1 }, { ...to, opacity: 1, offset: 0.6 }, { ...to, opacity: 0 }], { duration: 380, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'forwards' }).finished.catch(() => {}).finally(() => ghost.remove())
}

async function enter(id: string, trail: { id: string; name: string }[]) {
  const { info, text } = await bridge.boardRead(id)
  const pages = parseDoc(text).pages
  if (!(await settled())) return
  upsert(info)
  transition(() => { loadPages(pages, { id, name: info.name, folder: info.folder, library: true, stored: true }); set({ trail }) }, id, true)
}
/** Abre um board. A partir de outro, o caminho percorrido fica guardado. */
export const openBoard = (id: string) => attempt(async () => {
  const s = get()
  if (s.view === 'board' && s.doc.library && s.doc.id === id) return
  if (!s.lib?.boards.some((b) => b.id === id)) { toast('Este board não está na sua pasta de boards.', true); return }
  if (!(await leave())) return
  const from = s.view === 'board' && s.doc.library && get().doc.stored ? [...s.trail, { id: s.doc.id, name: get().doc.name }] : []
  const seen = from.findIndex((t) => t.id === id)
  await enter(id, seen >= 0 ? from.slice(0, seen) : from)
})
export const newBoard = (folder = '', list: El[] = [], name = '') => attempt(async () => {
  if (!(await settled())) return
  transition(() => { loadPages([newPage('Página 1', list)], blankDoc({ folder, ...(name.trim() ? { name: name.trim() } : {}) }), null, true); set({ trail: [] }) }, undefined, list.length > 0)
  // Já nasce como arquivo: um board em branco também aparece na home.
  await flush(true)
})
export const goHome = () => attempt(async () => {
  if (get().view === 'home' || !(await leave())) return
  const id = get().doc.id
  await refresh().catch(() => {})
  if (!(await settled())) return
  transition(() => set({ view: 'home', trail: [], selection: [], editing: null, tool: 'select', dialog: null }), id)
})

/** Caminho de um board na pasta, como o Windows o compara. */
const pathOf = (b: BoardInfo) => [get().lib!.root.replace(/\\+$/, ''), b.folder, b.file].filter(Boolean).join('\\').toLowerCase()

/** Abre um arquivo. Se ele for da pasta de boards, abre como board: com conexões, mesmo id e salvamento automático. */
async function openAny(f: OpenedFile) {
  const doc = parseDoc(f.text)
  if (get().lib) {
    await refresh().catch(() => {})
    const mine = get().lib!.boards.find((b) => pathOf(b) === f.path.toLowerCase())
    if (mine) { await openBoard(mine.id); return }
  }
  if (!(await settled())) return
  transition(() => { loadPages(doc.pages, outside(f.path, doc.id), f.path); set({ trail: [] }) }, undefined, true)
}
export const openFile = () => attempt(async () => { const f = await bridge.open(); if (f) await openAny(f) })
export const openRecent = (path: string) => attempt(async () => openAny(await bridge.openRecent(path)))
export const openGiven = (f: OpenedFile) => attempt(() => openAny(f))

/** Cria um board a partir de um desenho solto na janela. */
export const adoptPages = async (name: string, pages: Page[]) => {
  if (!(await leave())) return
  transition(() => { loadPages(pages, blankDoc({ name })); set({ trail: [] }) }, undefined, true)
  await flush(true)
}

/** Coleção em que um board novo deve nascer: a que está aberta. */
export const hereFolder = () => { const s = get(); return s.view === 'home' ? (s.home.tab === 'colecao' ? s.home.folder : '') : s.doc.library ? s.doc.folder : '' }

/** Traz um arquivo avulso para a pasta de boards, sem mexer no original. */
export const adopt = () => attempt(async () => {
  const { pages, doc } = get()
  set({ doc: { ...doc, id: uid(), library: true, stored: false, folder: '' }, path: null, saved: pages })
  if (await flush(true)) { await bridge.draft(null); toast('Guardado nos seus boards. O arquivo original continua onde estava.') }
})

export async function startup() {
  await attempt(refresh)
  await attempt(loadIcons)
  const { draft, file } = await bridge.startup()
  if (draft) await attempt(async () => {
    const doc = parseDoc(draft.text)
    transition(() => loadPages(doc.pages, outside(draft.path, draft.path ? doc.id : undefined), draft.path, true), undefined, true)
    toast('Recuperamos o desenho que não tinha sido salvo.')
  })
  if (file) await openGiven(file)
  bridge.onOpenFile((f) => void openGiven(f))
  bridge.onSaveAndClose(async () => { if (get().doc.library ? await flush() : await saveOutside()) { await bridge.draft(null).catch(() => {}); bridge.closeNow() } })
}

// ---- Organizar -------------------------------------------------------------------

export const rename = (id: string, name: string) => attempt(async () => {
  const s = get(), open = s.view === 'board' && s.doc.id === id
  if (!name.trim()) return
  if (open) await flush()
  // Ainda sem arquivo: o nome já entra na primeira gravação.
  if (open && !get().doc.stored) { set((n) => ({ doc: { ...n.doc, name: name.trim() } })); await flush(true); return }
  const info = await bridge.boardRename(id, name)
  upsert(info)
  for (const b of get().lib?.boards ?? []) if (b.links.includes(id)) stale.add(b.id)
  void missingThumbs()
  if (get().doc.id === id) set((n) => ({ doc: { ...n.doc, name: info.name } }))
  set((n) => ({ trail: n.trail.map((t) => (t.id === id ? { ...t, name: info.name } : t)) }))
})
export const askRename = (id: string, value: string) => set({ ask: { title: 'Renomear board', label: 'Nome', value, ok: 'Renomear', run: (v) => void rename(id, v) } })
export const duplicateBoard = (id: string) => attempt(async () => { await bridge.boardDuplicate(id); await refresh() })
export const moveBoard = (id: string, folder: string) => attempt(async () => { await bridge.boardMove(id, folder); await refresh() })
export const trashBoard = (id: string) => attempt(async () => {
  const name = get().lib?.boards.find((b) => b.id === id)?.name
  await bridge.boardTrash(id)
  await refresh()
  toast(`“${name}” foi para a Lixeira do Windows.`)
})
export const createFolder = () => set({ ask: { title: 'Nova coleção', label: 'Nome', value: '', ok: 'Criar', run: (v) => void attempt(async () => { const f = await bridge.folderCreate(v); await refresh(); set((s) => ({ home: { ...s.home, tab: 'colecao', folder: f } })) }) } })
export const renameFolder = (from: string) => set({ ask: { title: 'Renomear coleção', label: 'Nome', value: from, ok: 'Renomear', run: (v) => void attempt(async () => { const f = await bridge.folderRename(from, v); await refresh(); set((s) => ({ home: { ...s.home, folder: s.home.folder === from ? f : s.home.folder } })) }) } })
export const removeFolder = (name: string) => attempt(async () => {
  await bridge.folderRemove(name)
  await refresh()
  set((s) => ({ home: { ...s.home, tab: 'todos', folder: '' } }))
  toast('Coleção desfeita. Os boards continuam em Todos.')
})
export const chooseRoot = () => attempt(async () => { const lib = await bridge.chooseRoot(); if (lib) { set({ icons: null }); await refresh(); await loadIcons() } })
export const retryLibrary = () => attempt(async () => { await refresh(); if (!get().icons) await loadIcons() })

let metaChain: Promise<unknown> = Promise.resolve()
export function saveMeta(fn: (m: LibraryMeta) => LibraryMeta) {
  const lib = get().lib
  if (!lib) return
  const meta = fn(lib.meta)
  edits++
  set({ lib: { ...lib, meta } })
  metaChain = metaChain.then(() => attempt(() => bridge.metaSave(meta)))
}
export const toggleFavorite = (id: string) => saveMeta((m) => ({ ...m, favorites: m.favorites.includes(id) ? m.favorites.filter((f) => f !== id) : [...m.favorites, id] }))

// ---- Conectar ----------------------------------------------------------------------

export function relate(a: string, b: string, text = '') {
  if (a === b || get().lib?.meta.relations.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))) return
  saveMeta((m) => ({ ...m, relations: [...m.relations, { id: uid(), a, b, text }] }))
}
export const unrelate = (id: string) => saveMeta((m) => ({ ...m, relations: m.relations.filter((r) => r.id !== id) }))
export const labelRelation = (r: Relation) => set({ ask: { title: 'Nome da conexão', label: 'O que liga estes boards', value: r.text, ok: 'Salvar', run: (text) => saveMeta((m) => ({ ...m, relations: m.relations.map((x) => (x.id === r.id ? { ...x, text: text.trim().slice(0, 200) } : x)) })) } })

export const pickRelation = (b: BoardInfo) => set({ pick: { title: `Conectar ${b.name}`, hint: 'A conexão aparece no mapa e nos dois boards.', without: [b.id], run: (to) => { relate(b.id, to.id); toast(`${b.name} e ${to.name} conectados`) } } })

const here = () => (get().doc.library ? [get().doc.id] : [])
export const pickPortal = () => set({ pick: { title: 'Colocar um portal', hint: 'O portal mostra o outro board dentro deste e leva até ele.', without: here(), run: (b) => insert([makeBoard(b.id, b.name, viewCenter(), { stroke: 'grafite' })]) } })
export const pickLink = () => {
  const ids = selected().filter((e) => e.type !== 'board').map((e) => e.id)
  if (ids.length) set({ pick: { title: 'Ligar a um board', hint: 'Um botão no canto do elemento vai abrir o board escolhido.', without: here(), run: (b) => { patch(ids, (e) => ({ ...e, goto: b.id })); toast(`Ligado a ${b.name}`) } } })
}
export const unlink = () => patch(selected().filter((e) => e.goto).map((e) => e.id), (e) => { const { goto: _, ...rest } = e; return rest as El })
export const targetOf = (e: El | undefined) => (e?.type === 'board' ? e.board : e?.goto)
export const followSelection = () => { const id = targetOf(selected()[0]); if (id) void openBoard(id) }
export const hasTarget = () => { const s = selected(); return s.length === 1 && !!targetOf(s[0]) }
