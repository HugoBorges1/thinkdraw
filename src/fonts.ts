import '@fontsource/architects-daughter/400.css'
import '@fontsource/patrick-hand/400.css'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow/700.css'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@fontsource/opendyslexic/400.css'
import '@fontsource/opendyslexic/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/700.css'
import mao from '@fontsource/architects-daughter/files/architects-daughter-latin-400-normal.woff2?url'
import mao2 from '@fontsource/patrick-hand/files/patrick-hand-latin-400-normal.woff2?url'
import texto500 from '@fontsource/barlow/files/barlow-latin-500-normal.woff2?url'
import texto700 from '@fontsource/barlow/files/barlow-latin-700-normal.woff2?url'
import codigo400 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url'
import codigo700 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url'
import titulo from './assets/bitsumishi/BITSUMIS.TTF?url'
import { addAccents, readFont, setTitleFont, writeFont } from './core/ttf'
import { attempt, message } from './boards'
import { bridge } from './bridge'
import type { AddedFont } from '../electron/api'
import { forgetDisplay } from './core/display'
import { fontMeta } from './core/fontfile'
import { fontInfo, knowFonts, type OtherFont } from './core/palette'
import { forgetScenes } from './core/scene'
import { forgetText } from './core/text'
import type { El } from './core/types'
import { set, toast, useApp } from './state/store'
import { tr } from './i18n'

/** Titan Stele: só nos textos fixos da interface. O arquivo não vai para o repositório; sem ele, a interface usa Barlow. */
const titan = Object.values(import.meta.glob<string>('./assets/titan-stele/*.otf', { query: '?url', import: 'default', eager: true }))[0]

const FILES: Record<string, [family: string, weight: number, url: string][]> = {
  mao: [['Architects Daughter', 400, mao], ['Patrick Hand', 400, mao2]],
  // A fonte de título sai como contorno no SVG e nunca é embutida.
  titulo: [],
  texto: [['Barlow', 500, texto500], ['Barlow', 700, texto700]],
  codigo: [['JetBrains Mono', 400, codigo400], ['JetBrains Mono', 700, codigo700]],
}

/** As medidas de texto dependem das fontes: nada é desenhado antes delas. */
export const loadFonts = () => Promise.all([loadFace(), loadTitle(), loadRest()])

async function loadFace() {
  if (!titan) return
  try { document.fonts.add(await new FontFace('Interface', `url("${titan}")`).load()) } catch (e) { console.warn('Fonte da interface indisponível; usando Barlow.', e) }
}

/** Lê a Bitsumishi original e monta na memória uma versão com os acentos do português. */
async function loadTitle() {
  try {
    const font = addAccents(readFont(await (await fetch(titulo)).arrayBuffer()))
    document.fonts.add(await new FontFace('Bitsumishi', writeFont(font, 'Bitsumishi')).load())
    setTitleFont(font)
  } catch (e) { console.warn('Fonte de título indisponível; usando Barlow.', e) }
}

const loadRest = () =>
  Promise.all(Object.values(FILES).flat().map(([family, weight]) => document.fonts.load(`${weight} 16px "${family}"`, 'Ação ãõçé')))

// ---- Fontes de fora do app ---------------------------------------------------

interface LocalFont { postscriptName: string; family: string; fullName: string; style: string; blob(): Promise<Blob> }
declare global { interface Window { queryLocalFonts?: () => Promise<LocalFont[]> } }

let installed: Promise<Map<string, LocalFont>> | null = null
/** Fontes deste computador. A lista é relida a cada vez que o painel abre, para achar as recém-instaladas. */
export function systemFonts(again = false): Promise<Map<string, LocalFont>> {
  if (!installed || again) {
    installed = (window.queryLocalFonts?.() ?? Promise.reject(new Error('sem suporte'))).then((l) => {
      const map = new Map(l.map((f) => [f.postscriptName, f]))
      knowFonts([...map.values()].map((f): OtherFont => ({ ps: f.postscriptName, family: f.family, style: f.style })))
      return map
    }).catch((e) => { installed = null; throw new Error(tr('Não foi possível listar as fontes deste computador.'), { cause: e }) })
  }
  return installed
}

let added: AddedFont[] = []
export const addedFonts = () => added
export async function readAdded() { added = await bridge.fonts(); knowFonts(added); return added }

type Status = 'ok' | 'falta'
const status = new Map<string, Promise<Status>>(), settled = new Map<string, Status>()
export const isMissing = (id: string) => settled.get(id) === 'falta'

/** Deixa uma fonte de fora pronta para medir e desenhar. As adicionadas pelo usuário vêm antes das instaladas. */
export function loadFont(id: string): Promise<Status> {
  if (!id.startsWith('f:')) return Promise.resolve('ok')
  let p = status.get(id)
  if (!p) {
    p = (async (): Promise<Status> => {
      const ps = id.slice(2)
      if (!added.length) await readAdded().catch(() => {})
      await systemFonts().catch(() => {})
      const mine = added.find((f) => f.ps === ps), sources = [...(mine ? [`url("fontes/${encodeURIComponent(mine.file)}")`] : []), `local("${ps}")`]
      for (const src of sources) try { document.fonts.add(await new FontFace(id, src).load()); return 'ok' } catch { /* tenta a próxima origem */ }
      return 'falta'
    })().then((s) => { settled.set(id, s); refreshText(); return s })
    status.set(id, p)
  }
  return p
}

/** Esquece medidas e desenhos feitos com a fonte provisória. */
function refreshText() {
  forgetText(); forgetScenes(); forgetDisplay()
  set((s) => ({ fontTick: s.fontTick + 1 }))
}

/** Carrega as fontes de tudo que entra na página: board aberto, colagem, item da biblioteca. */
export function watchFonts() {
  let last: unknown = null
  const look = () => {
    const { pages } = useApp.getState()
    if (pages === last) return
    last = pages
    for (const p of pages) for (const e of p.elements) if (e.font.startsWith('f:') && !status.has(e.font)) void loadFont(e.font)
  }
  look()
  useApp.subscribe(look)
}

/** Guarda arquivos de fonte no ThinkDraw. Devolve os ids do que entrou. */
export async function addFonts(files: File[]): Promise<string[]> {
  const ids: string[] = [], failed: string[] = []
  for (const f of files) {
    try {
      const bytes = await f.arrayBuffer()
      // Se o navegador não consegue usar, não adianta guardar.
      await new FontFace('teste', bytes.slice(0)).load()
      const font = await bridge.fontAdd(f.name, new Uint8Array(bytes)), id = `f:${font.ps}`
      ids.push(id)
      status.delete(id); settled.delete(id)
    } catch (e) { failed.push(e instanceof DOMException ? f.name : `${f.name} (${message(e)})`) }
  }
  await attempt(readAdded)
  await Promise.all(ids.map(loadFont))
  if (failed.length) toast(tr('Não deu para adicionar {nomes}. Use arquivos TTF, OTF, WOFF ou WOFF2.', { nomes: failed.join(', ') }), true)
  else if (ids.length) toast(ids.length === 1 ? tr('{nome} adicionada', { nome: fontInfo(ids[0]).nome }) : tr('{n} fontes adicionadas', { n: ids.length }))
  return ids
}
export const removeFont = (f: AddedFont) => attempt(async () => {
  await bridge.fontRemove(f.file)
  await readAdded()
  const id = `f:${f.ps}`
  for (const face of [...document.fonts]) if (face.family.replace(/^"|"$/g, '') === id) document.fonts.delete(face)
  status.delete(id); settled.delete(id)
  await loadFont(id)
  toast(tr('{nome} foi para a Lixeira.', { nome: f.family }))
})

const HEAVY = 6e6
const inline = (family: string, weight: number | null, bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return `@font-face{font-family:"${family}";${weight ? `font-weight:${weight};` : ''}src:url(data:font/sfnt;base64,${btoa(bin)})}`
}
/**
 * Fontes usadas no desenho, embutidas para o SVG abrir igual em qualquer lugar.
 * As que o autor não deixa embutir (ou grandes demais) vão só pelo nome e voltam em `missing`.
 * No PDF (`print`), o arquivo intermediário é temporário e o próprio gerador inclui só os caracteres usados.
 */
export async function fontCss(elements: readonly El[], print = false): Promise<{ css: string; missing: string[] }> {
  const used = new Set(elements.filter((e) => !e.off && 'text' in e && e.text).map((e) => e.font)), css: string[] = [], missing: string[] = []
  for (const id of used) {
    if (!id.startsWith('f:')) {
      for (const [family, weight, url] of FILES[id] ?? []) css.push(inline(family, weight, new Uint8Array(await (await fetch(url)).arrayBuffer())))
      continue
    }
    if ((await loadFont(id)) === 'falta') { missing.push(fontInfo(id).nome); continue }
    const ps = id.slice(2), mine = added.find((f) => f.ps === ps)
    let bytes: Uint8Array | null = null
    try { bytes = new Uint8Array(mine ? await (await fetch(`fontes/${encodeURIComponent(mine.file)}`)).arrayBuffer() : await (await (await systemFonts()).get(ps)!.blob()).arrayBuffer()) } catch { /* fica só o nome */ }
    const free = !!bytes && bytes.length < HEAVY && (mine ? mine.embeddable : fontMeta(bytes)?.embeddable)
    if (bytes && (free || (print && mine))) css.push(inline(id, null, bytes))
    else { css.push(`@font-face{font-family:"${id}";src:local("${ps}")}`); if (!print) missing.push(fontInfo(id).nome) }
  }
  return { css: css.join(''), missing }
}
