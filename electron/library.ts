import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, copyFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, rmdir, stat, utimes, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { mark, tr } from '../src/i18n'
import type { BoardInfo, Credit, LibItem, LibraryMeta, LibraryState, Relation } from './api'

const EXT = '.thinkdraw'
/** Extensão de quando o app se chamava Prancheta. Esses arquivos continuam com ela, sem conversão. */
const OLD = '.prancheta'
const extOf = (file: string) => [EXT, OLD].find((x) => file.toLowerCase().endsWith(x)) ?? ''
const META = 'biblioteca.json'
const ICONS = 'icones.json'
const ID = /^[\w-]{6,64}$/
const MAX_FILE = 300 * 1024 * 1024
const MAX_SRC = 3 * 1024 * 1024
const MAX_ITEMS = 5000
const MAX_TEXT = 20000
const MAX_NAME = 100
const SRC = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i
const GONE = mark('Este board não está mais na pasta.')
const NOT_BOARD = mark('O conteúdo não é um desenho do ThinkDraw.')

type Raw = Record<string, unknown> & { pages: unknown[] }
type Summary = Pick<BoardInfo, 'id' | 'pages' | 'items' | 'text' | 'links'>
/** O que se sabe de um arquivo. `board` nulo: não é do ThinkDraw e não deve ser tocado. */
interface FileRec { mtimeMs: number; size: number; created: number; board: Summary | null }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v)
/** Alguns sistemas de arquivos do Linux não guardam a data de criação e respondem zero. */
const bornAt = (st: { birthtimeMs: number; mtimeMs: number }) => st.birthtimeMs || st.mtimeMs
const newId = () => randomUUID().slice(0, 12)
const errCode = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code
/** O Windows não diferencia maiúsculas em nomes de arquivo. No Linux também não deixamos dois nomes que lá se confundiriam. */
const key = (name: string) => name.toUpperCase()

let serial = 0
/** Grava por inteiro ou não grava: uma queda no meio nunca deixa o arquivo pela metade. */
export async function writeSafe(path: string, content: string | Uint8Array) {
  // Trocar o arquivo por outro não pode desfazer um link, afrouxar permissões nem passar por cima de um somente leitura.
  const to = await realpath(path).catch(() => path), old = await stat(to).catch(() => null), tmp = `${to}.${process.pid}-${++serial}.tmp`
  if (old) await access(to, constants.W_OK)
  try {
    await writeFile(tmp, content, { flush: true, ...(old ? { mode: old.mode & 0o777 } : {}) })
    await rename(tmp, to)
  } catch (e) {
    await rm(tmp, { force: true })
    throw e
  }
}

const FAILURES: Record<string, string> = {
  ENOSPC: mark('O disco está cheio. Libere espaço e tente de novo.'),
  EPERM: mark('O sistema não deixou mexer neste arquivo. Veja se ele está aberto em outro programa ou protegido contra gravação.'),
  EACCES: mark('O sistema não deixou mexer neste arquivo. Veja se você tem permissão nesta pasta.'),
  EBUSY: mark('O arquivo está em uso por outro programa. Feche-o e tente de novo.'),
  ENOENT: mark('O arquivo ou a pasta não existe mais.'),
  EEXIST: mark('Já existe um arquivo com esse nome.'),
}
function explain(e: unknown): unknown {
  const code = errCode(e)
  if (!(e instanceof Error) || !code || !('syscall' in e)) return e
  return new Error(FAILURES[code] ? tr(FAILURES[code]) : tr('Não foi possível concluir a operação na pasta de boards ({codigo}).', { codigo: code }), { cause: e })
}

const cut = (s: string, max: number) => [...s].slice(0, max).join('')
const trimEnds = (s: string) => s.replace(/^[\s.]+|[\s.]+$/g, '')
function cleanName(name: unknown): string {
  let s = trimEnds(cut(trimEnds(String(name ?? '').replace(/[<>:"/\\|?*\x00-\x1f\x7f-\x9f]/g, '')), MAX_NAME))
  while (RESERVED.test(s)) s = trimEnds(s.replace(RESERVED, ''))
  return s
}
const boardName = (name: unknown) => cleanName(name) || tr('Sem título')
function folderName(name: unknown): string {
  const s = cleanName(name)
  if (!s) throw new Error(tr('Dê um nome válido para a coleção.'))
  return s
}
const withSuffix = (name: string, suffix: string) => cut(name, MAX_NAME - suffix.length).trimEnd() + suffix

function parseBoard(text: unknown): Raw | null {
  let v: unknown
  try { v = JSON.parse(String(text)) } catch { return null }
  if (!isObj(v) || v.app !== 'prancheta' || !Array.isArray(v.pages) || (isNum(v.version) && v.version > 3)) return null
  return v as Raw
}
const withId = ({ app, version, id: _, ...rest }: Raw, id: string) => JSON.stringify({ app, version, id, ...rest }, null, 1)

function summarize(raw: Raw, id: string): Summary {
  const texts: string[] = [], links = new Set<string>()
  let items = 0, size = 0
  for (const page of raw.pages) {
    if (!isObj(page) || !Array.isArray(page.elements)) continue
    for (const el of page.elements) {
      if (!isObj(el)) continue
      items++
      if (typeof el.text === 'string' && el.text.trim() && size < MAX_TEXT) { texts.push(el.text); size += el.text.length + 1 }
      if (el.type === 'board' && typeof el.board === 'string' && el.board) links.add(el.board)
      if (typeof el.goto === 'string' && el.goto) links.add(el.goto)
    }
  }
  links.delete(id)
  return { id, pages: raw.pages.length, items, text: texts.join(' ').slice(0, MAX_TEXT), links: [...links] }
}

/** Resultado de uma leitura: `lost` avisa que algo foi descartado e o original precisa de cópia. */
interface Checked<T> { value: T; lost: boolean }

function uniquePairs(list: Relation[]): Relation[] {
  const seen = new Set<string>()
  return list.filter((r) => {
    const pair = [r.a, r.b].sort().join('|'), id = `#${r.id}`
    if (seen.has(pair) || seen.has(id)) return false
    seen.add(pair).add(id)
    return true
  })
}
function checkMeta(v: unknown): Checked<LibraryMeta> | null {
  if (!isObj(v)) return null
  let lost = false
  const list = (x: unknown): unknown[] => {
    if (Array.isArray(x)) return x
    if (x !== undefined) lost = true
    return []
  }
  const favorites: string[] = [], positions: [string, { x: number; y: number }][] = [], relations: Relation[] = []
  for (const id of list(v.favorites)) {
    if (isId(id)) favorites.push(id)
    else lost = true
  }
  if (v.positions !== undefined && !isObj(v.positions)) lost = true
  for (const [id, p] of Object.entries(isObj(v.positions) ? v.positions : {})) {
    if (isId(id) && isObj(p) && isNum(p.x) && isNum(p.y)) positions.push([id, { x: p.x, y: p.y }])
    else lost = true
  }
  for (const r of list(v.relations)) {
    if (!isObj(r) || typeof r.id !== 'string' || !r.id || r.id.length > 64 || !isId(r.a) || !isId(r.b) || r.a === r.b || typeof r.text !== 'string') { lost = true; continue }
    if (r.text.length > 200) lost = true
    relations.push({ id: r.id, a: r.a, b: r.b, text: r.text.slice(0, 200) })
  }
  const unique = uniquePairs(relations)
  if (unique.length < relations.length) lost = true
  return { value: { favorites: [...new Set(favorites)], positions: Object.fromEntries(positions), relations: unique }, lost }
}

function checkCredit(v: unknown): Credit | null {
  if (!isObj(v)) return null
  const { set, author, license, url } = v
  return typeof set === 'string' && typeof author === 'string' && typeof license === 'string' && typeof url === 'string' ? { set, author, license, url } : null
}
function checkItem(v: unknown): LibItem | null {
  if (!isObj(v)) return null
  const { id, name, group, kind, src, w, h, elements } = v
  if (typeof id !== 'string' || !id || id.length > 100 || typeof name !== 'string' || typeof group !== 'string') return null
  if (kind !== 'icon' && kind !== 'drawing') return null
  if (typeof src !== 'string' || src.length > MAX_SRC || !(src.startsWith('<svg') || SRC.test(src))) return null
  if (!isNum(w) || !isNum(h) || w <= 0 || h <= 0 || (elements !== undefined && typeof elements !== 'string')) return null
  const credit = v.credit === undefined ? undefined : checkCredit(v.credit)
  if (credit === null) return null
  return { id, name, group, kind, src, w, h, ...(kind === 'drawing' && elements !== undefined ? { elements } : {}), ...(credit ? { credit } : {}) }
}
function checkItems(v: unknown): Checked<LibItem[]> | null {
  if (!Array.isArray(v)) return null
  const value = v.map(checkItem).filter((i) => i !== null).slice(0, MAX_ITEMS)
  return { value, lost: value.length < v.length }
}

function checkRec(v: unknown): FileRec | null {
  if (!isObj(v) || !isNum(v.mtimeMs) || !isNum(v.size) || !isNum(v.created)) return null
  const b = v.board
  if (b !== null && !(isObj(b) && isId(b.id) && isNum(b.pages) && isNum(b.items) && typeof b.text === 'string' && Array.isArray(b.links) && b.links.every((l) => typeof l === 'string'))) return null
  return { mtimeMs: v.mtimeMs, size: v.size, created: v.created, board: b as Summary | null }
}

export function openLibrary(opts: { root: string; cacheFile: string; trash: (path: string) => Promise<void> }) {
  const root = resolve(opts.root)
  let files: Map<string, FileRec> | null = null
  let index = new Map<string, string>()
  let folders: string[] = []
  let dirty = false
  /** Boards que a interface conhece. O que ela nunca viu não pode ser apagado por ela. */
  let shown = new Set<string>()

  let tail: Promise<unknown> = Promise.resolve()
  function queue<A extends unknown[], T>(fn: (...args: A) => Promise<T>) {
    return (...args: A): Promise<T> => {
      const p = tail.then(() => fn(...args)).catch((e) => { throw explain(e) })
      tail = p.catch(() => {})
      return p
    }
  }

  /** Único lugar que monta caminhos de escrita: nada sai da pasta de boards. */
  function at(folder: string, file = ''): string {
    const path = resolve(root, folder, file)
    if (path !== root && !path.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error(tr('Este nome aponta para fora da pasta de boards.'))
    return path
  }

  async function loadCache(): Promise<Map<string, FileRec>> {
    const map = new Map<string, FileRec>()
    try {
      const v: unknown = JSON.parse(await readFile(opts.cacheFile, 'utf8'))
      for (const [path, r] of Object.entries(isObj(v) ? v : {})) {
        const rec = checkRec(r)
        if (rec) map.set(path, rec)
      }
    } catch { /* sem cache: os arquivos são lidos de novo */ }
    return map
  }
  async function saveCache() {
    if (!dirty || !files) return
    try {
      await writeSafe(opts.cacheFile, JSON.stringify(Object.fromEntries(files)))
      dirty = false
    } catch { /* é só um atalho; tenta de novo na próxima */ }
  }

  const readBoard = async (path: string, size: number) => (size > MAX_FILE ? null : parseBoard(await readFile(path, 'utf8')))

  /** Dá um id novo ao arquivo sem mudar a data de modificação que o usuário vê. */
  async function stamp(path: string, rec: FileRec, raw: Raw) {
    const id = newId()
    rec.board = summarize(raw, id)
    dirty = true
    try {
      const { atime, mtime } = await lstat(path)
      await writeSafe(path, withId(raw, id))
      await utimes(path, atime, mtime)
      const st = await lstat(path)
      rec.mtimeMs = st.mtimeMs
      rec.size = st.size
    } catch { /* arquivo protegido: o id fica só no cache */ }
  }

  async function listing(): Promise<{ paths: string[]; dirs: string[] }> {
    const isBoard = (name: string) => !!extOf(name) && !name.startsWith('.')
    const paths: string[] = [], dirs: string[] = []
    let top
    try {
      await mkdir(root, { recursive: true })
      top = await readdir(root, { withFileTypes: true })
    } catch (e) { throw new Error(tr('Não foi possível abrir a pasta de boards ({pasta}).', { pasta: root }), { cause: e }) }
    for (const e of top) {
      if (e.name.startsWith('.')) continue
      if (isBoard(e.name)) paths.push(join(root, e.name))
      if (e.isFile()) continue
      // O lstat separa os atalhos das pastas do OneDrive, que o readdir pode marcar como link.
      if (!(await lstat(join(root, e.name)).catch(() => null))?.isDirectory()) continue
      const inside = await readdir(join(root, e.name)).catch(() => null)
      if (!inside) continue
      dirs.push(e.name)
      paths.push(...inside.filter(isBoard).map((f) => join(root, e.name, f)))
    }
    return { paths, dirs }
  }

  async function scan() {
    const old = (files ??= await loadCache()), { paths, dirs } = await listing()
    const born = new Map<string, number>()
    for (const r of old.values()) if (r.board) born.set(r.board.id, r.created)

    const next = new Map<string, FileRec>(), birth = new Map<string, number>()
    for (const path of paths) {
      const st = await lstat(path).catch(() => null)
      if (!st?.isFile()) continue
      const was = old.get(path)
      let rec: FileRec
      if (was && was.mtimeMs === st.mtimeMs && was.size === st.size) rec = was
      else {
        let raw: Raw | null
        // Arquivo travado por outro programa não é arquivo perdido: vale o que já se sabia dele.
        try { raw = await readBoard(path, st.size) } catch { if (was) next.set(path, was); continue }
        rec = { mtimeMs: st.mtimeMs, size: st.size, created: bornAt(st), board: raw && summarize(raw, isId(raw.id) ? raw.id : '') }
        dirty = true
        if (raw && !isId(raw.id)) await stamp(path, rec, raw)
      }
      birth.set(path, bornAt(st))
      // Cada gravação troca o arquivo por outro e zera a data de criação; vale a mais antiga conhecida.
      rec.created = Math.min(rec.created, bornAt(st), born.get(rec.board?.id ?? '') ?? Infinity)
      next.set(path, rec)
    }

    const owners = new Map<string, string>()
    const isNew = (path: string, id: string) => (old.get(path)?.board?.id === id ? 0 : 1)
    for (const [path, rec] of next) {
      const id = rec.board?.id
      if (!id) continue
      const other = owners.get(id)
      if (!other) { owners.set(id, path); continue }
      // Quem já tinha o id continua com ele; sem histórico, a cópia é a de criação mais recente.
      const later = isNew(path, id) - isNew(other, id) || (birth.get(path) ?? 0) - (birth.get(other) ?? 0) || 1
      const copy = later > 0 ? path : other, copied = next.get(copy)!
      owners.set(id, later > 0 ? other : path)
      copied.created = birth.get(copy) ?? copied.created
      const raw = await readBoard(copy, copied.size).catch(() => null)
      if (raw) {
        await stamp(copy, copied, raw)
        owners.set(copied.board!.id, copy)
      } else next.delete(copy)
    }

    if (old.size !== next.size || [...old.keys()].some((p) => !next.has(p))) dirty = true
    files = next
    index = owners
    folders = dirs.sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    await saveCache()
  }

  function info(path: string): BoardInfo {
    const { created, mtimeMs, board } = files!.get(path)!, dir = dirname(path)
    return { ...board!, name: basename(path).slice(0, -extOf(path).length), file: basename(path), folder: dir === root ? '' : basename(dir), created: Math.round(created), modified: Math.round(mtimeMs) }
  }

  /** Caminho atual do board. Só relê a pasta se o arquivo mudou por fora do app. */
  async function find(id: string): Promise<string | null> {
    const path = index.get(id), rec = path && files?.get(path)
    if (path && rec) {
      const st = await lstat(path).catch(() => null)
      if (st && st.mtimeMs === rec.mtimeMs && st.size === rec.size) return path
    }
    await scan()
    return index.get(id) ?? null
  }
  async function locate(id: string): Promise<string> {
    const path = await find(id)
    if (!path) throw new Error(tr(GONE))
    return path
  }

  async function write(path: string, id: string, raw: Raw, content: string): Promise<BoardInfo> {
    const known = files!.get(path)
    await writeSafe(path, content)
    const st = await lstat(path)
    files!.set(path, { mtimeMs: st.mtimeMs, size: st.size, created: known?.created ?? bornAt(st), board: summarize(raw, id) })
    index.set(id, path)
    shown.add(id)
    dirty = true
    // Regravações ficam na memória até a próxima leitura da pasta: o cache é grande para cada autosave.
    if (!known) await saveCache()
    return info(path)
  }

  async function relocate(from: string, to: string): Promise<BoardInfo> {
    if (from !== to) {
      await rename(from, to)
      const rec = files!.get(from)!
      files!.delete(from)
      files!.set(to, rec)
      index.set(rec.board!.id, to)
      dirty = true
      await saveCache()
    }
    return info(to)
  }

  /** Caminho livre para `name` na coleção. Consulta o disco, porque arquivos de fora também ocupam nomes. */
  async function freePath(folder: string, name: string, own = '', ext = extOf(own) || EXT): Promise<string> {
    const mine = own && dirname(own) === at(folder) ? key(basename(own)) : ''
    const used = new Set((await readdir(at(folder))).map(key).filter((f) => f !== mine))
    for (let n = 1; ; n++) {
      const title = n === 1 ? name : withSuffix(name, ` ${n}`)
      // Dois boards não podem parecer iguais só por terem extensões diferentes.
      if (![EXT, OLD].some((x) => used.has(key(title + x)))) return at(folder, title + ext)
    }
  }

  const knownFolder = (name: string) => folders.find((f) => f === name) ?? folders.find((f) => key(f) === key(name))
  /** Nome real da coleção no disco, criada se ainda não existir. */
  async function ensureFolder(name: string): Promise<string> {
    if (!name) return ''
    const folder = knownFolder(name) ?? knownFolder(folderName(name)) ?? folderName(name), dir = at(folder)
    await mkdir(dir, { recursive: true })
    if (!(await lstat(dir)).isDirectory()) throw new Error(tr('Esta coleção é um atalho para outra pasta e não pode ser usada.'))
    if (!folders.includes(folder)) folders.push(folder)
    return folder
  }
  async function mustFolder(name: string): Promise<string> {
    await scan()
    const folder = name ? knownFolder(name) : undefined
    if (!folder) throw new Error(tr('Esta coleção não existe mais.'))
    return folder
  }
  async function refuseTaken(name: string, own = '') {
    if ((await readdir(root)).some((f) => f !== own && key(f) === key(name))) throw new Error(tr('Já existe uma coleção ou um arquivo chamado “{nome}”.', { nome: name }))
  }

  /** Lê um dado do usuário. Se algo não puder ser aproveitado, o original é guardado antes de seguir. */
  async function load<T>(name: string, check: (v: unknown) => Checked<T> | null, empty: T): Promise<T> {
    const path = at('', name)
    let text: string, raw: unknown
    try { text = await readFile(path, 'utf8') } catch (e) {
      if (errCode(e) === 'ENOENT') return empty
      throw new Error(tr('Não foi possível ler {nome}. Feche outros programas que usem a pasta de boards e tente de novo.', { nome: name }), { cause: e })
    }
    try { raw = JSON.parse(text) } catch { /* corrompido: raw fica vazio e não passa na conferência */ }
    const r = check(raw), backup = `${path}.corrompido-${Date.now()}`
    if (r && !r.lost) return r.value
    if (!r) { await rename(path, backup); return empty }
    await copyFile(path, backup)
    await writeSafe(path, JSON.stringify(r.value))
    return r.value
  }
  const loadMeta = () => load<LibraryMeta>(META, checkMeta, { favorites: [], positions: {}, relations: [] })
  const storeMeta = (meta: LibraryMeta) => writeSafe(at('', META), JSON.stringify(meta, null, 1))
  const keepMeta = (meta: LibraryMeta, has: (id: string) => boolean): LibraryMeta => ({
    favorites: meta.favorites.filter(has),
    positions: Object.fromEntries(Object.entries(meta.positions).filter(([id]) => has(id))),
    relations: meta.relations.filter((r) => has(r.a) && has(r.b)),
  })

  return {
    state: queue(async (): Promise<LibraryState> => {
      await scan()
      const meta = keepMeta(await loadMeta(), (id) => index.has(id))
      shown = new Set(index.keys())
      return { root, boards: [...index.values()].map(info).sort((a, b) => b.modified - a.modified), folders: [...folders], meta }
    }),

    read: queue(async (id: string): Promise<{ info: BoardInfo; text: string }> => {
      const path = await locate(id)
      return { info: info(path), text: await readFile(path, 'utf8') }
    }),

    /** Id do board guardado neste caminho, ou nulo se o arquivo não for daqui. Atalhos no meio do caminho não atrapalham. */
    idAt: queue(async (path: string): Promise<string | null> => {
      await scan()
      const real = (p: string) => realpath(p).catch(() => resolve(p)), rel = relative(await real(root), await real(path))
      for (const [id, p] of index) if (!relative(relative(root, p), rel)) return id
      return null
    }),

    save: queue(async ({ id, name, folder, text }: { id: string; name: string; folder: string; text: string }): Promise<BoardInfo> => {
      if (!isId(id)) throw new Error(tr('Este board tem um identificador inválido e não pode ser salvo.'))
      const raw = parseBoard(text)
      if (!raw) throw new Error(tr(NOT_BOARD))
      const path = (await find(id)) ?? (await freePath(await ensureFolder(folder), boardName(name)))
      return write(path, id, raw, raw.id === id ? text : withId(raw, id))
    }),

    rename: queue(async (id: string, name: string): Promise<BoardInfo> => {
      const path = await locate(id)
      return relocate(path, await freePath(info(path).folder, boardName(name), path))
    }),

    move: queue(async (id: string, folder: string): Promise<BoardInfo> => {
      const path = await locate(id), now = info(path), to = await ensureFolder(folder)
      return to === now.folder ? now : relocate(path, await freePath(to, now.name, '', extOf(path)))
    }),

    duplicate: queue(async (id: string): Promise<BoardInfo> => {
      const path = await locate(id), { name, folder } = info(path), raw = parseBoard(await readFile(path, 'utf8')), copy = newId()
      if (!raw) throw new Error(tr(NOT_BOARD))
      return write(await freePath(folder, withSuffix(boardName(name), ` ${tr('(cópia)')}`)), copy, raw, withId(raw, copy))
    }),

    trash: queue(async (id: string): Promise<void> => {
      const path = await locate(id)
      try { await opts.trash(path) } catch (e) { throw new Error(tr('Não foi possível mover este board para a Lixeira.'), { cause: e }) }
      files!.delete(path)
      index.delete(id)
      dirty = true
      await saveCache()
      const meta = await loadMeta(), rest = keepMeta(meta, (other) => other !== id)
      if (JSON.stringify(rest) !== JSON.stringify(meta)) await storeMeta(rest)
    }),

    folderCreate: queue(async (name: string): Promise<string> => {
      const folder = folderName(name)
      await scan()
      await refuseTaken(folder)
      return ensureFolder(folder)
    }),

    folderRename: queue(async (from: string, to: string): Promise<string> => {
      const old = await mustFolder(from), folder = folderName(to), dir = at(old), target = at(folder)
      if (folder === old) return folder
      await refuseTaken(folder, old)
      await rename(dir, target)
      // Leva os resumos junto, para não reler a coleção inteira.
      files = new Map([...files!].map(([path, rec]) => [dirname(path) === dir ? join(target, basename(path)) : path, rec]))
      dirty = true
      await scan()
      return folder
    }),

    folderRemove: queue(async (name: string): Promise<void> => {
      const dir = at(await mustFolder(name))
      for (const path of [...index.values()].filter((p) => dirname(p) === dir)) await relocate(path, await freePath('', info(path).name, '', extOf(path)))
      try { await rmdir(dir) } catch (e) { if (errCode(e) !== 'ENOTEMPTY') throw e }
      await scan()
    }),

    saveMeta: queue(async (meta: LibraryMeta): Promise<void> => {
      const r = checkMeta(meta)
      if (!r) throw new Error(tr('Não foi possível guardar os favoritos e as conexões: dados inválidos.'))
      await mkdir(root, { recursive: true })
      const disk = await loadMeta(), hidden = (id: string) => !shown.has(id), { favorites, positions, relations } = r.value
      await storeMeta({
        favorites: [...new Set([...favorites, ...disk.favorites.filter(hidden)])],
        positions: { ...keepMeta(disk, hidden).positions, ...positions },
        relations: uniquePairs([...relations, ...disk.relations.filter((l) => hidden(l.a) || hidden(l.b))]),
      })
    }),

    icons: queue((): Promise<LibItem[]> => load(ICONS, checkItems, [])),

    saveIcons: queue(async (items: LibItem[]): Promise<void> => {
      if (!Array.isArray(items)) throw new Error(tr('Não foi possível guardar a biblioteca de ícones: dados inválidos.'))
      if (items.length > MAX_ITEMS) throw new Error(tr('Sua biblioteca chegou ao limite de {n} itens. Apague alguns para guardar outros.', { n: MAX_ITEMS }))
      const clean = items.map((item) => {
        const ok = checkItem(item)
        if (!ok) throw new Error(tr('Não foi possível guardar “{nome}”: o item é inválido ou a imagem passa de 3 MB.', { nome: cut(String(item?.name ?? tr('sem nome')), 60) }))
        return ok
      })
      if (clean.reduce((n, i) => n + i.src.length + (i.elements?.length ?? 0), 0) > MAX_FILE) throw new Error(tr('Sua biblioteca de ícones ficou grande demais. Apague alguns itens para guardar outros.'))
      await mkdir(root, { recursive: true })
      // Ler antes garante que um arquivo corrompido seja guardado, e não sobrescrito.
      await load(ICONS, checkItems, [])
      await writeSafe(at('', ICONS), JSON.stringify(clean))
    }),
  }
}
