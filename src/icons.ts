import type { Credit, IconHit, LibItem } from '../electron/api'
import { attempt, loadIcons, message } from './boards'
import { bridge } from './bridge'
import { center } from './core/geometry'
import { clone, makeIcon, parseElements, uid } from './core/model'
import { paint } from './core/palette'
import { toSvg, visualBounds } from './core/svg'
import { cleanSvg } from './core/svgclean'
import type { El, Pt } from './core/types'
import { elements, get, insert, picked, set, toast, viewCenter } from './state/store'
import { mark, tr } from './i18n'

/** Licenças que pedem o nome do autor junto do desenho. */
export const needsCredit = (license: string) => /\bCC[ -]BY|attribution|GPL/i.test(license)

let chain: Promise<unknown> = Promise.resolve()
function write(fn: (l: LibItem[]) => LibItem[]) {
  const before = get().icons
  if (!before) {
    // A leitura falhou na abertura: tenta de novo antes de mudar qualquer coisa.
    void attempt(async () => { await loadIcons(); if (get().icons) write(fn) })
    return
  }
  const icons = fn(before)
  set({ icons })
  chain = chain.then(() => bridge.iconsSave(icons)).catch((e) => { if (get().icons === icons) set({ icons: before }); toast(message(e), true) })
}

const title = (s: string) => s.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 80) || tr('Ícone')
const decode = (uri: string) => new TextDecoder().decode(Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0)))
const read = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error(tr('Não foi possível ler o arquivo.'))); r.readAsDataURL(f) })

/** Reduz fotos e PNGs grandes: um ícone não precisa de mais que isso. */
async function shrink(uri: string): Promise<{ src: string; w: number; h: number }> {
  const img = new Image()
  img.src = uri
  try { await img.decode() } catch { throw new Error(tr('Não foi possível ler esta imagem.')) }
  const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k))
  if (k === 1 && uri.length < 400_000) return { src: uri, w, h }
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  c.getContext('2d')!.drawImage(img, 0, 0, w, h)
  return { src: c.toDataURL('image/png'), w, h }
}

export const importFiles = (files: File[], group = '') => attempt(async () => {
  const added: LibItem[] = [], failed: string[] = []
  for (const f of files.slice(0, 300)) {
    try {
      if (f.size > 8e6) throw new Error('grande demais')
      const uri = await read(f), svg = f.type === 'image/svg+xml' || /\.svg$/i.test(f.name)
      if (!svg && !/^data:image\/(png|jpeg|gif|webp);base64,/.test(uri)) throw new Error('formato não aceito')
      const c = svg ? cleanSvg(decode(uri)) : null, pic = c ? { src: c.svg, w: c.w, h: c.h } : await shrink(uri)
      added.push({ id: uid(), name: title(f.name), group, kind: 'icon', ...pic })
    } catch { failed.push(f.name) }
  }
  if (added.length) write((l) => [...added, ...l])
  if (failed.length) toast(tr(failed.length > 3 ? mark('Não deu para importar {nomes} e mais {n}. Use SVG, PNG, JPG ou WebP.') : mark('Não deu para importar {nomes}. Use SVG, PNG, JPG ou WebP.'), { nomes: failed.slice(0, 3).join(', '), n: failed.length - 3 }), true)
  else if (added.length) toast(added.length === 1 ? tr('Ícone guardado na sua biblioteca') : tr('{n} ícones guardados na sua biblioteca', { n: added.length }))
})

/** Busca o ícone, limpa e guarda. Se já estiver na biblioteca, usa o que existe. */
export async function importWeb(hit: IconHit): Promise<LibItem | undefined> {
  const url = webUrl(hit.id), have = get().icons?.find((i) => i.credit?.url === url)
  if (have) return have
  return attempt(async () => {
    const c = cleanSvg(await bridge.iconFetch(hit.id)), credit: Credit = { ...hit.credit, url }
    const item: LibItem = { id: uid(), name: hit.name, group: '', kind: 'icon', src: c.svg, w: c.w, h: c.h, credit }
    write((l) => [item, ...l])
    return item
  })
}
export const webUrl = (id: string) => `https://icon-sets.iconify.design/${id.replace(':', '/')}/`

/** Põe um item da biblioteca no quadro. */
export function place(item: LibItem, drop?: Pt) {
  const exact = !!drop
  let at = drop ?? viewCenter()
  // O teclado volta para o quadro: Enter passa a editar o nome, e não a repetir o clique.
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  // Inserções seguidas ficam lado a lado, em vez de se empilhar.
  const from = at, busy = (p: Pt) => elements().some((e) => e.type !== 'link' && !(e.type === 'shape' && e.kind === 'boundary') && Math.abs(e.x + e.w / 2 - p.x) < e.w / 2 + 40 && Math.abs(e.y + e.h / 2 - p.y) < e.h / 2 + 40)
  if (!exact) for (let i = 1; i < 40 && busy(at); i++) at = { x: from.x + (i % 6) * 112, y: from.y + Math.floor(i / 6) * 128 }
  if (item.kind === 'icon') { insert([makeIcon(item.src, at, item, { ...get().style, font: get().style.font, align: 'center', ...(item.credit ? { credit: item.credit } : {}) })]); return }
  let list: El[] = []
  try { list = parseElements(JSON.parse(item.elements ?? '[]')) } catch { /* item inválido */ }
  if (!list.length) { toast(tr('Este item está vazio ou danificado.'), true); return }
  const c = center(visualBounds(list))
  insert(clone(list, Math.round(at.x - c.x), Math.round(at.y - c.y)))
}

export function saveSelection() {
  const list = picked()
  if (!list.length) return
  set({
    ask: {
      title: tr('Guardar na biblioteca'), label: tr('Nome'), value: tr('Meu componente'), ok: tr('Guardar'), run: (name) => {
        const els = clone(list), { svg, w, h } = toSvg(els, { background: false, margin: 4 })
        // A cor de nanquim da miniatura acompanha o tema.
        write((l) => [{ id: uid(), name: name.trim().slice(0, 80) || tr('Meu componente'), group: '', kind: 'drawing', src: svg.replaceAll(paint('tinta', 'perola'), 'currentColor'), w, h, elements: JSON.stringify(els) }, ...l])
        set({ drawer: 'icones' })
        toast(tr('Guardado na sua biblioteca'))
      },
    },
  })
}

export const renameIcon = (i: LibItem) => set({ ask: { title: tr('Renomear'), label: tr('Nome'), value: i.name, ok: tr('Renomear'), run: (v) => v.trim() && write((l) => l.map((x) => (x.id === i.id ? { ...x, name: v.trim().slice(0, 80) } : x))) } })
export const groupIcon = (i: LibItem) => set({ ask: { title: tr('Mudar de grupo'), label: tr('Grupo (vazio tira do grupo)'), value: i.group, ok: tr('Salvar'), run: (v) => write((l) => l.map((x) => (x.id === i.id ? { ...x, group: v.trim().slice(0, 60) } : x))) } })
export const deleteIcon = (i: LibItem) => { write((l) => l.filter((x) => x.id !== i.id)); toast(tr('“{nome}” saiu da biblioteca. Os desenhos que já usam continuam iguais.', { nome: i.name })) }

/** Créditos dos ícones usados na página, prontos para colar. */
export const credits = () => {
  const all = elements().flatMap((e) => (e.type === 'icon' && e.credit ? [e.credit] : []))
  return [...new Set(all.map((c) => tr('{conjunto}, de {autor} ({licenca}): {endereco}', { conjunto: c.set, autor: c.author, licenca: c.license, endereco: c.url })))].sort()
}
export const copyCredits = () => attempt(async () => {
  const list = credits()
  await bridge.copy({ elements: '[]', text: `${tr('Ícones usados:')}\n${list.join('\n')}` })
  toast(tr('Créditos copiados'))
})
