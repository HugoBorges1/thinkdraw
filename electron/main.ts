import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, net, protocol, screen, shell } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fontKind, fontMeta } from '../src/core/fontfile'
import { langFor, setLang, tr, type Lang } from '../src/i18n'
import type { AddedFont, Api, OpenedFile } from './api'
import { createIconify } from './iconify'
import { openLibrary, writeSafe } from './library'

const EXT = 'thinkdraw'
/** Extensão antiga, de quando o app se chamava Prancheta. */
const OLD = 'prancheta'
const isBoard = (path: string) => [EXT, OLD].includes(extname(path).slice(1).toLowerCase())
const titleOf = (path: string) => (isBoard(path) ? basename(path, extname(path)) : basename(path))
const boardFilter = () => [{ name: tr('Board do ThinkDraw'), extensions: [EXT, OLD] }]
const FORMAT = 'web application/x-prancheta'
const ID = /^[\w-]{6,64}$/
const FONT_LIST: string[] = ['local-fonts']
const WEB = join(__dirname, '../web')
const data = (name: string) => join(app.getPath('userData'), name)
const MAX_FILE = 300 * 1024 * 1024
const CHROME = { perola: { color: '#e4e5ea', symbolColor: '#23262e' }, noite: { color: '#15171c', symbolColor: '#e6e7ec' } }
const THEME = 'tema.json'

let win: BrowserWindow | null = null
let dirty = false
/** Boards se salvam sozinhos: fechar só precisa esperar a gravação. */
let auto = false
let waiting = false
let title = ''
let closing = false
let ready = false
/** Só é possível gravar em arquivos que o usuário escolheu numa janela do sistema. */
const granted = new Set<string>()
let pending: string | null = fileArg(process.argv)

app.setName('ThinkDraw')
// As preferências, os recentes e a pasta escolhida moram na pasta de dados: o nome novo não pode deixá-los para trás.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const old = join(app.getPath('appData'), 'Prancheta')
  app.setPath('userData', existsSync(join(old, 'Local State')) ? old : join(app.getPath('appData'), 'ThinkDraw'))
}
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
if (!app.requestSingleInstanceLock()) app.exit(0)

/** Board pedido na linha de comando. Os gerenciadores de arquivos do Linux mandam endereços `file://`. */
function fileArg(argv: string[], cwd = process.cwd()): string | null {
  for (const a of argv.slice(1)) {
    if (a.startsWith('-')) continue
    try {
      const path = a.startsWith('file:') ? fileURLToPath(a) : resolve(cwd, a)
      if (isBoard(path)) return path
    } catch { /* endereço malformado */ }
  }
  return null
}

// ---- Pasta de boards ------------------------------------------------------------

type Library = ReturnType<typeof openLibrary>
let library: Library | null = null
/** Pasta em uso. Fica guardada à parte para dar para trocá-la mesmo quando ela não abre. */
let root = ''
const thumbs = () => data('miniaturas')
const THUMB = /^([\w-]{6,64})-(perola|noite)\.png$/
async function lib(): Promise<Library> {
  if (library) return library
  // Quem já usava o app continua com a pasta de sempre.
  const old = join(app.getPath('documents'), 'Prancheta')
  root = existsSync(old) ? old : join(app.getPath('documents'), 'ThinkDraw')
  try {
    const c = JSON.parse(await readFile(data('config.json'), 'utf8'))
    if (typeof c.root === 'string' && isAbsolute(c.root)) root = c.root
  } catch { /* primeira vez: usa a pasta Documentos */ }
  return (library = openLibrary({ root, cacheFile: data('indice.json'), trash: (p) => shell.trashItem(p) }))
}
/** Só o nome do arquivo, sem pastas: é o que a interface pode pedir. */
const FONT_FILE = /^(?![. ])[\p{L}\p{N} ._-]{1,100}\.(ttf|otf|woff2?)$/iu
const MAX_FONT = 40 * 1024 * 1024
const fontDir = () => join(root, '.fontes')
function describe(file: string, bytes: Uint8Array): AddedFont {
  const m = fontMeta(bytes), plain = file.replace(/\.[^.]+$/, '')
  // WOFF guarda os nomes compactados: vale o nome do arquivo.
  return m ? { file, ...m, ps: m.ps.replace(/["\\<>{};]/g, '') } : { file, ps: plain, family: plain.replace(/[-_]+/g, ' '), style: 'Regular', embeddable: true }
}
const iconify = createIconify((url, init) => net.fetch(String(url), init))

async function readDoc(path: string): Promise<OpenedFile> {
  if ((await stat(path)).size > MAX_FILE) throw new Error(tr('O arquivo é grande demais para abrir.'))
  const text = await readFile(path, 'utf8')
  granted.add(path)
  await remember(path)
  // Com a pasta de boards indisponível, ainda dá para abrir como arquivo avulso.
  const board = await lib().then((l) => l.idAt(path)).catch(() => null)
  return { path, name: titleOf(path), text, board }
}

async function recents(): Promise<string[]> {
  try {
    const list = JSON.parse(await readFile(data('recentes.json'), 'utf8'))
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : []
  } catch { return [] }
}
async function remember(path: string) {
  const list = [path, ...(await recents()).filter((p) => p !== path)].slice(0, 10)
  await writeSafe(data('recentes.json'), JSON.stringify(list))
}

type Bounds = { x?: number; y?: number; width: number; height: number; max?: boolean }
function savedBounds(): Bounds {
  const fallback = { width: 1360, height: 860 }
  try {
    const b = JSON.parse(readFileSync(data('janela.json'), 'utf8')) as Bounds
    if (!(b.width >= 600 && b.height >= 400)) return fallback
    const seen = screen.getAllDisplays().some(({ workArea: a }) => b.x! < a.x + a.width - 80 && b.x! + b.width > a.x + 80 && b.y! >= a.y - 10 && b.y! < a.y + a.height - 60)
    return seen ? b : { ...fallback, max: b.max }
  } catch { return fallback }
}

function createWindow() {
  const b = savedBounds()
  let chrome = CHROME.perola
  try { if (JSON.parse(readFileSync(data(THEME), 'utf8')).theme === 'noite') chrome = CHROME.noite } catch { /* tema claro */ }
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 860, minHeight: 560, show: false, title: 'ThinkDraw', backgroundColor: chrome.color,
    titleBarStyle: 'hidden', titleBarOverlay: { ...chrome, height: 43 },
    // No Windows instalado, o ícone vem do executável; no Linux, a janela precisa receber o dela.
    icon: process.platform === 'linux' ? join(app.isPackaged ? process.resourcesPath : join(__dirname, '../../build'), 'icon.png') : app.isPackaged ? undefined : join(__dirname, '../../build/icon.ico'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  })
  if (b.max) win.maximize()
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://github.com/HugoBorges1/thinkdraw')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_w, p, done) => done(FONT_LIST.includes(p)))
  // Única permissão concedida: listar as fontes instaladas, para usar nos boards.
  win.webContents.session.setPermissionCheckHandler((_w, p) => FONT_LIST.includes(p))
  win.on('close', (e) => {
    if (win) void writeSafe(data('janela.json'), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })).catch(() => {})
    if (closing || !dirty) return
    e.preventDefault()
    // Se a gravação não responder, a segunda tentativa de fechar pergunta.
    if (auto && !waiting) { waiting = true; win?.webContents.send('saveAndClose'); setTimeout(() => { waiting = false }, 5000); return }
    void ask(title).then(async (r) => {
      if (r === 'save') win?.webContents.send('saveAndClose')
      if (r === 'discard') { await rm(data('recuperacao.json'), { force: true }); closing = true; win?.close() }
    })
  })
  win.on('closed', () => { win = null })
  void win.loadURL('app://prancheta/index.html')
}

async function ask(name: string): Promise<'save' | 'discard' | 'cancel'> {
  const { response } = await dialog.showMessageBox(win!, {
    type: 'question', title: 'ThinkDraw', message: tr('Salvar as alterações em “{nome}”?', { nome: name }), detail: tr('Se não salvar, o que você mudou será perdido.'),
    buttons: [tr('Salvar'), tr('Não salvar'), tr('Cancelar')], defaultId: 0, cancelId: 2, noLink: true,
  })
  return (['save', 'discard', 'cancel'] as const)[response]
}

const safeName = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim().slice(0, 120) || tr('Desenho')
async function askSave(name: string, ext: string, filters: Electron.FileFilter[]): Promise<string | null> {
  const r = await dialog.showSaveDialog(win!, { defaultPath: `${safeName(name)}.${ext}`, filters })
  if (r.canceled || !r.filePath) return null
  return extname(r.filePath).toLowerCase() === '.' + ext || (ext === EXT && isBoard(r.filePath)) ? r.filePath : `${r.filePath}.${ext}`
}

const handlers: { [K in keyof Omit<Api, 'status' | 'closeNow' | 'onOpenFile' | 'onSaveAndClose'>]: Api[K] } = {
  async startup() {
    let draft = null, file = null
    try {
      const d = JSON.parse(await readFile(data('recuperacao.json'), 'utf8'))
      if (typeof d.text === 'string') {
        draft = { path: typeof d.path === 'string' ? d.path : null, text: d.text }
        if (draft.path) granted.add(draft.path)
      }
    } catch { /* sem rascunho para recuperar */ }
    if (pending) {
      try { file = await readDoc(pending) } catch (e) { dialog.showErrorBox('ThinkDraw', `${tr('Não foi possível abrir {arquivo}.', { arquivo: pending })}\n${(e as Error).message}`) }
      pending = null
    }
    ready = true
    return { draft, file }
  },
  async library() { return (await lib()).state() },
  async boardRead(id) { return (await lib()).read(id) },
  async boardSave(b) { return (await lib()).save(b) },
  async boardRename(id, name) { return (await lib()).rename(id, name) },
  async boardMove(id, folder) { return (await lib()).move(id, folder) },
  async boardDuplicate(id) { return (await lib()).duplicate(id) },
  async boardTrash(id) {
    await (await lib()).trash(id)
    if (ID.test(id)) for (const t of ['perola', 'noite']) await rm(join(thumbs(), `${id}-${t}.png`), { force: true })
  },
  async folderCreate(name) { return (await lib()).folderCreate(name) },
  async folderRename(from, to) { return (await lib()).folderRename(from, to) },
  async folderRemove(name) { return (await lib()).folderRemove(name) },
  async metaSave(meta) { return (await lib()).saveMeta(meta) },
  async fonts() {
    await lib()
    const out: AddedFont[] = []
    for (const f of await readdir(fontDir()).catch(() => [])) {
      if (!FONT_FILE.test(f)) continue
      try { out.push(describe(f, await readFile(join(fontDir(), f)))) } catch { /* arquivo preso ou apagado: fica fora da lista */ }
    }
    return out.sort((a, b) => a.family.localeCompare(b.family, 'pt-BR'))
  },
  async fontAdd(name, bytes) {
    await lib()
    const file = basename(name).replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/^[. ]+/, '').slice(-100)
    if (!FONT_FILE.test(file) || !['sfnt', 'woff', 'woff2'].includes(fontKind(bytes) ?? '')) throw new Error(tr('Este arquivo não é uma fonte TTF, OTF, WOFF ou WOFF2.'))
    if (bytes.byteLength > MAX_FONT) throw new Error(tr('Esta fonte é grande demais. O limite é 40 MB.'))
    const font = describe(file, bytes), same = (await handlers.fonts()).find((f) => f.ps === font.ps)
    if (same) return same
    if (existsSync(join(fontDir(), file))) throw new Error(tr('Já existe outra fonte com o nome de arquivo {arquivo}.', { arquivo: file }))
    await mkdir(fontDir(), { recursive: true })
    await writeSafe(join(fontDir(), file), bytes)
    return font
  },
  async fontRemove(file) {
    await lib()
    if (!FONT_FILE.test(file)) throw new Error(tr('Fonte desconhecida.'))
    try { await shell.trashItem(join(fontDir(), file)) } catch (e) { throw new Error(tr('Não foi possível mover esta fonte para a Lixeira.'), { cause: e }) }
  },
  async icons() { return (await lib()).icons() },
  async iconsSave(items) { return (await lib()).saveIcons(items) },
  iconSearch: (query, start) => iconify.search(query, start),
  iconFetch: (id) => iconify.svg(id),
  async thumbSave(id, theme, png) {
    const name = `${id}-${theme}.png`
    if (!THUMB.test(name) || png.byteLength > 5e6) throw new Error(tr('Miniatura inválida.'))
    await mkdir(thumbs(), { recursive: true })
    await writeSafe(join(thumbs(), name), png)
  },
  async thumbs() {
    const out: Record<string, number> = {}
    for (const f of await readdir(thumbs()).catch(() => [])) {
      const id = THUMB.exec(f)?.[1]
      if (id) out[id] = Math.min(out[id] ?? Infinity, (await stat(join(thumbs(), f))).mtimeMs)
    }
    return out
  },
  async chooseRoot() {
    const r = await dialog.showOpenDialog(win!, { title: tr('Escolha a pasta dos seus boards'), defaultPath: existsSync(root) ? root : app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    await writeSafe(data('config.json'), JSON.stringify({ root: r.filePaths[0] }))
    library = null
    return (await lib()).state()
  },
  async openRoot() { await lib(); const e = await shell.openPath(root); if (e) throw new Error(tr('Não foi possível abrir a pasta.')) },
  async open() {
    const r = await dialog.showOpenDialog(win!, { filters: boardFilter(), properties: ['openFile'] })
    return r.canceled || !r.filePaths[0] ? null : readDoc(r.filePaths[0])
  },
  async openRecent(path) {
    const list = await recents()
    if (!list.includes(path)) throw new Error(tr('Arquivo fora da lista de recentes.'))
    try { return await readDoc(path) } catch {
      await writeSafe(data('recentes.json'), JSON.stringify(list.filter((p) => p !== path)))
      throw new Error(tr('O arquivo foi movido ou apagado.'))
    }
  },
  // Os da pasta de boards já aparecem na home.
  async recents() {
    await lib()
    const outside = (p: string) => { const r = relative(root, p); return r.startsWith('..') || isAbsolute(r) }
    return (await recents()).filter(outside).map((path) => ({ path, name: titleOf(path) }))
  },
  async save(path, name, text) {
    const target = path && granted.has(path) ? path : await askSave(name, EXT, boardFilter())
    if (!target) return null
    await writeSafe(target, text)
    granted.add(target)
    await remember(target)
    return { path: target, name: titleOf(target) }
  },
  async exportFile(name, ext, content) {
    if (ext !== 'png' && ext !== 'svg') throw new Error(tr('Formato desconhecido.'))
    const target = await askSave(name, ext, [{ name: ext === 'png' ? tr('Imagem PNG') : tr('Imagem SVG'), extensions: [ext] }])
    if (target) await writeSafe(target, content)
    return target
  },
  async exportPdf(name, svg, w, h) {
    const target = await askSave(name, 'pdf', [{ name: tr('Documento PDF'), extensions: ['pdf'] }])
    if (!target) return null
    const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
    const tmp = data(`pdf-${process.pid}.html`)
    try {
      // O PDF aceita páginas de até 200 polegadas; desenhos maiores são reduzidos para caber.
      const k = Math.min(1, (190 * 96) / Math.max(w, h)), W = Math.ceil(w * k), H = Math.ceil(h * k)
      await writeFile(tmp, `<!doctype html><meta charset="utf-8"><style>@page{size:${W}px ${H}px;margin:0}html,body{margin:0;overflow:hidden}svg{display:block;width:${W}px;height:${H}px}</style>${svg}`)
      await page.loadFile(tmp)
      await writeSafe(target, await page.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageRanges: '1' }))
    } finally {
      page.destroy()
      await rm(tmp, { force: true })
    }
    return target
  },
  async reveal(path) { if (['.png', '.svg', '.pdf'].includes(extname(path).toLowerCase()) || isBoard(path)) shell.showItemInFolder(path) },
  confirmDiscard: (name) => ask(name),
  async copy({ elements, text }) {
    await clipboard.write([new ClipboardItem({ 'text/plain': text || ' ', [FORMAT]: elements })])
  },
  async copyPng(png) { await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(png)], { type: 'image/png' }) })]) },
  async paste() {
    for (const item of await clipboard.read()) {
      const blob = async (t: string) => (await item.getType(t)) as Blob
      if (item.types.includes(FORMAT)) return { elements: await (await blob(FORMAT)).text() }
      if (item.types.includes('image/png')) {
        const bytes = Buffer.from(await (await blob('image/png')).arrayBuffer())
        return { image: `data:image/png;base64,${bytes.toString('base64')}` }
      }
      if (item.types.includes('text/plain')) return { text: await (await blob('text/plain')).text() }
    }
    return {}
  },
  async draft(d) {
    if (d) await writeSafe(data('recuperacao.json'), JSON.stringify(d))
    else await rm(data('recuperacao.json'), { force: true })
  },
}

for (const [name, fn] of Object.entries(handlers)) {
  ipcMain.handle(name, (e, ...args) => {
    if (e.sender !== win?.webContents) throw new Error(tr('Origem desconhecida.'))
    return (fn as (...a: unknown[]) => unknown)(...args)
  })
}
let shown = ''
ipcMain.on('status', (e, s: { title: string; dirty: boolean; auto: boolean; theme: 'perola' | 'noite'; zoom: number; lang: Lang }) => {
  if (!win || e.sender !== win.webContents) return
  dirty = s.dirty
  auto = s.auto
  title = s.title
  win.setTitle(`${s.dirty ? '• ' : ''}${s.title} - ThinkDraw`)
  const theme = s.theme === 'noite' ? 'noite' : 'perola', lang = s.lang === 'en' ? 'en' : 'pt'
  setLang(lang)
  const zoom = typeof s.zoom === 'number' ? Math.min(1.5, Math.max(0.8, s.zoom)) : 1
  if (zoom !== win.webContents.getZoomFactor()) {
    win.webContents.setZoomFactor(zoom)
    // Com tudo maior, a janela também não pode encolher tanto. Mas nunca exige mais que a tela.
    const { width, height } = screen.getDisplayMatching(win.getBounds()).workArea
    win.setMinimumSize(Math.min(width, Math.round(860 * zoom)), Math.min(height, Math.round(560 * zoom)))
  }
  if (`${theme}${zoom}${lang}` === shown) return
  shown = `${theme}${zoom}${lang}`
  win.setTitleBarOverlay({ ...CHROME[theme], height: Math.round(43 * zoom) })
  win.setBackgroundColor(CHROME[theme].color)
  void writeSafe(data(THEME), JSON.stringify({ theme, lang })).catch(() => {})
})
ipcMain.on('closeNow', () => { closing = true; win?.close() })

app.on('second-instance', (_e, argv, cwd) => {
  const f = fileArg(argv, cwd)
  if (win) { if (win.isMinimized()) win.restore(); win.focus() }
  if (!f) return
  if (!ready) { pending = f; return }
  readDoc(f).then((d) => win?.webContents.send('openFile', d)).catch((err) => dialog.showErrorBox('ThinkDraw', err.message))
})
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(async () => {
  app.setAppUserModelId('io.github.hugoborges1.prancheta')
  await mkdir(app.getPath('userData'), { recursive: true })
  // Até a interface dizer o idioma escolhido, vale o da última vez ou o do sistema.
  setLang(langFor(app.getLocale()))
  try { const { lang } = JSON.parse(readFileSync(data(THEME), 'utf8')); if (lang === 'pt' || lang === 'en') setLang(lang) } catch { /* primeira vez */ }
  protocol.handle('app', (req) => {
    const path = decodeURIComponent(new URL(req.url).pathname), thumb = path.startsWith('/miniaturas/') ? path.slice(12) : null, font = path.startsWith('/fontes/') ? path.slice(8) : null
    if (font !== null) return FONT_FILE.test(font) && existsSync(join(fontDir(), font)) ? net.fetch(pathToFileURL(join(fontDir(), font)).toString()) : new Response('', { status: 404 })
    if (thumb !== null && !THUMB.test(thumb)) return new Response('', { status: 404 })
    const file = thumb !== null ? join(thumbs(), thumb) : resolve(WEB, '.' + path)
    if (thumb === null && !file.startsWith(WEB + sep)) return new Response('', { status: 404 })
    // Sem o arquivo, responde 404 em vez de derrubar a requisição.
    if (!existsSync(file)) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  createWindow()
})
