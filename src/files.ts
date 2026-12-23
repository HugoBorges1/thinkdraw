import { bridge } from './bridge'
import type { OpenedFile } from '../electron/api'
import { fontCss } from './fonts'
import { center } from './core/geometry'
import { clone, makeText, newDoc, newSeed, parseDoc, parseElements, serialize, uid } from './core/model'
import { BASE_STYLE } from './core/model'
import { toPng } from './core/paint'
import type { Theme } from './core/palette'
import { toSvg, visualBounds } from './core/svg'
import type { El, ImageEl, Page, Pt } from './core/types'
import { elements, get, insert, isDirty, loadPages, movers, remove, set, toast, viewCenter, fitView } from './state/store'

export const docName = (path: string | null) => path?.split(/[\\/]/).pop()?.replace(/\.prancheta$/i, '') ?? 'Sem título'
const message = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : 'Algo deu errado.')
const attempt = async (fn: () => Promise<unknown>) => { try { await fn() } catch (e) { toast(message(e), true) } }

/** Pergunta o que fazer com mudanças não salvas. Falso cancela a operação. */
async function guard(): Promise<boolean> {
  const s = get()
  if (!isDirty(s)) return true
  const r = await bridge.confirmDiscard(docName(s.path))
  return r === 'discard' || (r === 'save' && (await saveFile()))
}

export async function saveFile(as = false): Promise<boolean> {
  const { pages, path } = get()
  try {
    const r = await bridge.save(as ? null : path, docName(path), serialize(pages))
    if (!r) return false
    set({ saved: pages, path: r.path })
    toast(`Salvo em ${r.name}`)
    return true
  } catch (e) { toast(`Não foi possível salvar. ${message(e)}`, true); return false }
}

function show(f: OpenedFile) {
  loadPages(parseDoc(f.text).pages, f.path)
  fitView()
}
export const newFile = async () => { if (await guard()) loadPages(newDoc().pages, null) }
export const openFile = () => attempt(async () => { if (await guard()) { const f = await bridge.open(); if (f) show(f) } })
export const openRecent = (path: string) => attempt(async () => { if (await guard()) show(await bridge.openRecent(path)) })
export const openGiven = (f: OpenedFile) => attempt(async () => { if (await guard()) show(f) })

export async function startup() {
  const { draft, file } = await bridge.startup()
  if (draft) await attempt(async () => {
    loadPages(parseDoc(draft.text).pages, draft.path, true)
    fitView()
    toast('Recuperamos o desenho que não tinha sido salvo.')
  })
  if (file) await openGiven(file)
  bridge.onOpenFile((f) => void openGiven(f))
  bridge.onSaveAndClose(async () => { if (await saveFile()) { await bridge.draft(null); bridge.closeNow() } })
}

/** Guarda uma cópia de recuperação enquanto houver mudanças não salvas. */
export function watchDraft(subscribe: (fn: () => void) => void) {
  let timer = 0, last: Page[] | null = get().pages, had = isDirty(get())
  subscribe(() => {
    const s = get()
    if (s.pages === last) { if (!isDirty(s) && had) { had = false; clearTimeout(timer); void bridge.draft(null) } return }
    last = s.pages
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const n = get()
      if (isDirty(n)) { had = true; void bridge.draft({ path: n.path, text: serialize(n.pages) }).catch(() => {}) }
      else if (had) { had = false; void bridge.draft(null) }
    }, 1000)
  })
}

// ---- Área de transferência ---------------------------------------------------

function picked(): El[] {
  const ids = movers(get().selection)
  return elements().filter((e) => ids.has(e.id))
}
export const copy = () => attempt(async () => {
  const list = picked()
  if (!list.length) return
  await bridge.copy({ elements: JSON.stringify(list), text: list.map((e) => ('text' in e ? e.text : '')).filter(Boolean).join('\n') })
})
export const cut = async () => { const ids = get().selection; await copy(); remove(ids) }
export const copyPng = () => attempt(async () => {
  const list = get().selection.length ? picked() : elements()
  if (!list.length) return
  const png = await toPng(list, { scale: 2, theme: get().theme, background: true })
  await bridge.copyPng(new Uint8Array(await png.arrayBuffer()))
  toast('Imagem copiada')
})

export async function addImage(src: string, at: Pt) {
  const img = new Image()
  img.src = src
  try { await img.decode() } catch { throw new Error('Não foi possível ler esta imagem.') }
  const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight, 1)), w = (img.naturalWidth || 200) * k, h = (img.naturalHeight || 200) * k
  const e: ImageEl = { ...BASE_STYLE, id: uid(), type: 'image', src, x: at.x - w / 2, y: at.y - h / 2, w, h, angle: 0, seed: newSeed() }
  insert([e])
}

export const paste = (at?: Pt) => attempt(async () => {
  const d = await bridge.paste(), p = at ?? viewCenter()
  if (d.elements) {
    const list = parseElements(JSON.parse(d.elements))
    if (!list.length) return
    const c = center(visualBounds(list)), over = elements().some((e) => list.some((x) => x.id === e.id))
    insert(!at && over ? clone(list, 24, 24) : clone(list, p.x - c.x, p.y - c.y))
  } else if (d.image) await addImage(d.image, p)
  else if (d.text?.trim()) {
    const t = makeText(p.x, p.y, d.text.replace(/\r\n/g, '\n').slice(0, 20000), { ...get().style, fill: 'none', align: 'left' })
    insert([{ ...t, x: p.x - t.w / 2, y: p.y - t.h / 2 }])
  }
})

export const dropFiles = (files: File[], at: Pt) => attempt(async () => {
  for (const f of files) {
    if (/\.prancheta$/i.test(f.name)) {
      const pages = parseDoc(await f.text()).pages
      if (await guard()) { loadPages(pages, null, true); fitView() }
      return
    }
    if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(f.type)) { toast(`${f.name}: só dá para soltar imagens e desenhos da Prancheta.`, true); continue }
    const src = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f) })
    await addImage(src, at)
    at = { x: at.x + 30, y: at.y + 30 }
  }
})

// ---- Exportação ----------------------------------------------------------------

export interface ExportOptions { format: 'png' | 'svg' | 'pdf'; scale: number; background: boolean; theme: Theme; onlySelection: boolean }
export async function exportDrawing(o: ExportOptions): Promise<boolean> {
  const list = o.onlySelection ? picked() : elements()
  if (!list.length) { toast('A página está vazia. Desenhe algo antes de exportar.', true); return false }
  const s = get(), page = s.pages.find((p) => p.id === s.page)!.name
  const name = s.pages.length > 1 ? `${docName(s.path)} - ${page}` : docName(s.path)
  try {
    let path: string | null
    if (o.format === 'png') path = await bridge.exportFile(name, 'png', new Uint8Array(await (await toPng(list, o)).arrayBuffer()))
    else {
      const { svg, w, h } = toSvg(list, { theme: o.theme, background: o.background, css: await fontCss(list) })
      path = o.format === 'svg' ? await bridge.exportFile(name, 'svg', svg) : await bridge.exportPdf(name, svg, w, h)
    }
    if (path) { toast('Exportado'); void bridge.reveal(path) }
    return !!path
  } catch (e) { toast(`Não foi possível exportar. ${message(e)}`, true); return false }
}

