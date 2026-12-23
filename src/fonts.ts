import '@fontsource/architects-daughter/400.css'
import '@fontsource/patrick-hand/400.css'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow/700.css'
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
import type { El, FontName } from './core/types'

const FILES: Record<FontName, [family: string, weight: number, url: string][]> = {
  mao: [['Architects Daughter', 400, mao], ['Patrick Hand', 400, mao2]],
  // A fonte de título sai como contorno no SVG e nunca é embutida.
  titulo: [],
  texto: [['Barlow', 500, texto500], ['Barlow', 700, texto700]],
  codigo: [['JetBrains Mono', 400, codigo400], ['JetBrains Mono', 700, codigo700]],
}

/** As medidas de texto dependem das fontes: nada é desenhado antes delas. */
export const loadFonts = () => Promise.all([loadTitle(), loadRest()])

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

/** Fontes usadas no desenho, embutidas para o SVG abrir igual em qualquer lugar. */
export async function fontCss(elements: readonly El[]): Promise<string> {
  const used = new Set(elements.filter((e) => 'text' in e && e.text).map((e) => e.font))
  const faces = await Promise.all([...used].flatMap((f) => FILES[f]).map(async ([family, weight, url]) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2")}`
  }))
  return faces.join('')
}
