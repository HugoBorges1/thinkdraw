import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, net, protocol, screen, shell } from 'electron'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Api, OpenedFile } from './api'

const EXT = 'prancheta'
const FILTER = [{ name: 'Desenho da Prancheta', extensions: [EXT] }]
const FORMAT = 'web application/x-prancheta'
const WEB = join(__dirname, '../web')
const data = (name: string) => join(app.getPath('userData'), name)
const MAX_FILE = 300 * 1024 * 1024
const CHROME = { papel: { color: '#dde8df', symbolColor: '#1b2a41' }, planta: { color: '#0d2438', symbolColor: '#e8f1f7' } }

let win: BrowserWindow | null = null
let dirty = false
let title = 'Sem título'
let closing = false
let ready = false
/** Só é possível gravar em arquivos que o usuário escolheu numa janela do sistema. */
const granted = new Set<string>()
let pending: string | null = fileArg(process.argv)

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
if (!app.requestSingleInstanceLock()) app.exit(0)

function fileArg(argv: string[]): string | null {
  const f = argv.slice(1).find((a) => !a.startsWith('-') && extname(a).toLowerCase() === '.' + EXT)
  return f ? resolve(f) : null
}

async function writeSafe(path: string, content: string | Uint8Array) {
  const tmp = `${path}.${process.pid}.tmp`
  try {
    await writeFile(tmp, content)
    await rename(tmp, path)
  } catch (e) {
    await rm(tmp, { force: true })
    throw e
  }
}

async function readDoc(path: string): Promise<OpenedFile> {
  if ((await stat(path)).size > MAX_FILE) throw new Error('O arquivo é grande demais para abrir.')
  const text = await readFile(path, 'utf8')
  granted.add(path)
  await remember(path)
  return { path, name: basename(path, '.' + EXT), text }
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
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 860, minHeight: 560, show: false, title: 'Prancheta', backgroundColor: CHROME.papel.color,
    titleBarStyle: 'hidden', titleBarOverlay: { ...CHROME.papel, height: 43 }, icon: app.isPackaged ? undefined : join(__dirname, '../../build/icon.ico'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  })
  if (b.max) win.maximize()
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://github.com/HugoBorges1/prancheta')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_w, _p, done) => done(false))
  win.on('close', (e) => {
    if (win) void writeSafe(data('janela.json'), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })).catch(() => {})
    if (closing || !dirty) return
    e.preventDefault()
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
    type: 'question', title: 'Prancheta', message: `Salvar as alterações em “${name}”?`, detail: 'Se não salvar, o que você mudou será perdido.',
    buttons: ['Salvar', 'Não salvar', 'Cancelar'], defaultId: 0, cancelId: 2, noLink: true,
  })
  return (['save', 'discard', 'cancel'] as const)[response]
}

const safeName = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim().slice(0, 120) || 'Desenho'
async function askSave(name: string, ext: string, filters: Electron.FileFilter[]): Promise<string | null> {
  const r = await dialog.showSaveDialog(win!, { defaultPath: `${safeName(name)}.${ext}`, filters })
  if (r.canceled || !r.filePath) return null
  return extname(r.filePath).toLowerCase() === '.' + ext ? r.filePath : `${r.filePath}.${ext}`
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
      try { file = await readDoc(pending) } catch (e) { dialog.showErrorBox('Prancheta', `Não foi possível abrir ${pending}.\n${(e as Error).message}`) }
      pending = null
    }
    ready = true
    return { draft, file }
  },
  async open() {
    const r = await dialog.showOpenDialog(win!, { filters: FILTER, properties: ['openFile'] })
    return r.canceled || !r.filePaths[0] ? null : readDoc(r.filePaths[0])
  },
  async openRecent(path) {
    const list = await recents()
    if (!list.includes(path)) throw new Error('Arquivo fora da lista de recentes.')
    try { return await readDoc(path) } catch {
      await writeSafe(data('recentes.json'), JSON.stringify(list.filter((p) => p !== path)))
      throw new Error('O arquivo foi movido ou apagado.')
    }
  },
  async recents() { return (await recents()).map((path) => ({ path, name: basename(path, '.' + EXT) })) },
  async save(path, name, text) {
    const target = path && granted.has(path) ? path : await askSave(name, EXT, FILTER)
    if (!target) return null
    await writeSafe(target, text)
    granted.add(target)
    await remember(target)
    return { path: target, name: basename(target, '.' + EXT) }
  },
  async exportFile(name, ext, content) {
    if (ext !== 'png' && ext !== 'svg') throw new Error('Formato desconhecido.')
    const target = await askSave(name, ext, [{ name: ext === 'png' ? 'Imagem PNG' : 'Imagem SVG', extensions: [ext] }])
    if (target) await writeSafe(target, content)
    return target
  },
  async exportPdf(name, svg, w, h) {
    const target = await askSave(name, 'pdf', [{ name: 'Documento PDF', extensions: ['pdf'] }])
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
  async reveal(path) { if (['.png', '.svg', '.pdf', '.' + EXT].includes(extname(path).toLowerCase())) shell.showItemInFolder(path) },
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
    if (e.sender !== win?.webContents) throw new Error('Origem desconhecida.')
    return (fn as (...a: unknown[]) => unknown)(...args)
  })
}
ipcMain.on('status', (e, s: { title: string; dirty: boolean; theme: 'papel' | 'planta' }) => {
  if (!win || e.sender !== win.webContents) return
  dirty = s.dirty
  title = s.title
  win.setTitle(`${s.dirty ? '• ' : ''}${s.title} - Prancheta`)
  win.setTitleBarOverlay({ ...(CHROME[s.theme] ?? CHROME.papel), height: 43 })
})
ipcMain.on('closeNow', () => { closing = true; win?.close() })

app.on('second-instance', (_e, argv) => {
  const f = fileArg(argv)
  if (win) { if (win.isMinimized()) win.restore(); win.focus() }
  if (!f) return
  if (!ready) { pending = f; return }
  readDoc(f).then((d) => win?.webContents.send('openFile', d)).catch((err) => dialog.showErrorBox('Prancheta', err.message))
})
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(async () => {
  app.setAppUserModelId('io.github.hugoborges1.prancheta')
  await mkdir(app.getPath('userData'), { recursive: true })
  protocol.handle('app', (req) => {
    const file = resolve(WEB, '.' + decodeURIComponent(new URL(req.url).pathname))
    if (!file.startsWith(WEB + sep)) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  createWindow()
})
