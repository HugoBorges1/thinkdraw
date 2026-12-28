import { adoptPages, attempt, message } from './boards'
import { bridge } from './bridge'
import { fontCss } from './fonts'
import { center } from './core/geometry'
import { clone, makeText, newSeed, parseDoc, parseElements, uid } from './core/model'
import { BASE_STYLE } from './core/model'
import { primsOf } from './core/display'
import { toPng } from './core/paint'
import { Scene } from './core/scene'
import type { Theme } from './core/palette'
import { toSvg, visualBounds } from './core/svg'
import type { El, ImageEl, Pt } from './core/types'
import { elements, get, insert, picked, remove, toast, viewCenter } from './state/store'
import { mark, tr } from './i18n'

// ---- Área de transferência ---------------------------------------------------

/** Falso quando não havia o que copiar ou a área de transferência recusou. */
export async function copy(): Promise<boolean> {
  const list = picked()
  if (!list.length) return false
  return !!(await attempt(async () => {
    await bridge.copy({ elements: JSON.stringify(list), text: list.map((e) => ('text' in e ? e.text : '')).filter(Boolean).join('\n') })
    return true
  }))
}
export const cut = async () => { const ids = picked().map((e) => e.id); if (await copy()) remove(ids) }
export const copyPng = () => attempt(async () => {
  const list = get().selection.length ? picked() : elements()
  if (!list.some((e) => !e.off)) return
  const png = await toPng(list, { scale: 2, theme: get().theme, background: true })
  await bridge.copyPng(new Uint8Array(await png.arrayBuffer()))
  toast(tr('Imagem copiada'))
})

async function addImage(src: string, at: Pt) {
  const img = new Image()
  img.src = src
  try { await img.decode() } catch { throw new Error(tr('Não foi possível ler esta imagem.')) }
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
    if (/\.(thinkdraw|prancheta)$/i.test(f.name)) {
      await adoptPages(f.name.replace(/\.(thinkdraw|prancheta)$/i, ''), parseDoc(await f.text()).pages)
      return
    }
    if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(f.type)) { toast(tr('{nome}: só dá para soltar imagens e boards do ThinkDraw.', { nome: f.name }), true); continue }
    const src = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f) })
    await addImage(src, at)
    at = { x: at.x + 30, y: at.y + 30 }
  }
})

// ---- Exportação ----------------------------------------------------------------

/** Miniaturas dos portais como `data:`, para o SVG não depender do app. */
export async function inlineImages(list: readonly El[], theme: Theme): Promise<Map<string, string>> {
  const out = new Map<string, string>(), scene = Scene.of(list)
  for (const p of list.flatMap((e) => primsOf(e, scene))) {
    if (p.k !== 'image' || p.src.startsWith('data:')) continue
    const src = p.src.replace('{tema}', theme)
    try {
      const blob = await (await fetch(src)).blob()
      out.set(src, await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(blob) }))
    } catch { out.set(src, '') }
  }
  return out
}

export interface ExportOptions { format: 'png' | 'svg' | 'pdf'; scale: number; background: boolean; theme: Theme; onlySelection: boolean }
export async function exportDrawing(o: ExportOptions): Promise<boolean> {
  const list = o.onlySelection ? picked() : elements()
  if (!list.some((e) => !e.off)) { toast(list.length ? tr('Tudo nesta página está oculto. Mostre uma camada antes de exportar.') : tr('A página está vazia. Desenhe algo antes de exportar.'), true); return false }
  const s = get(), page = s.pages.find((p) => p.id === s.page)!.name
  const name = s.pages.length > 1 ? `${s.doc.name} - ${page}` : s.doc.name
  try {
    let path: string | null, missing: string[] = []
    if (o.format === 'png') path = await bridge.exportFile(name, 'png', new Uint8Array(await (await toPng(list, o)).arrayBuffer()))
    else {
      const fonts = await fontCss(list, o.format === 'pdf')
      if (o.format === 'svg') missing = fonts.missing
      const { svg, w, h } = toSvg(list, { theme: o.theme, background: o.background, css: fonts.css, inline: await inlineImages(list, o.theme) })
      path = o.format === 'svg' ? await bridge.exportFile(name, 'svg', svg) : await bridge.exportPdf(name, svg, w, h)
    }
    if (path) { toast(!missing.length ? tr('Exportado') : tr(missing.length > 1 ? mark('Exportado. {fontes}: estas fontes não podem ir dentro do SVG e só aparecem onde estiverem instaladas.') : mark('Exportado. {fontes}: esta fonte não pode ir dentro do SVG e só aparece onde estiver instalada.'), { fontes: missing.join(', ') }), false, 'exportar'); void bridge.reveal(path) }
    return !!path
  } catch (e) { toast(tr('Não foi possível exportar. {motivo}', { motivo: message(e) }), true); return false }
}

