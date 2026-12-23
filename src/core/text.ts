import { FONTS } from './palette'
import type { FontName } from './types'

type Measure = (text: string, font: FontName, size: number, bold: boolean) => number

let ctx: CanvasRenderingContext2D | null = null
export const cssFont = (font: FontName, size: number, bold: boolean) => `${bold ? 700 : font === 'texto' ? 500 : 400} ${size}px ${FONTS[font].css}`

let measure: Measure = (text, font, size, bold) => {
  if (typeof document === 'undefined') return text.length * size * (bold ? 0.58 : 0.54)
  ctx ??= document.createElement('canvas').getContext('2d')!
  const css = cssFont(font, size, bold)
  if (ctx.font !== css) ctx.font = css
  return ctx.measureText(text).width
}
export const setMeasure = (m: Measure) => { measure = m }
export const textWidth: Measure = (t, f, s, b) => measure(t, f, s, b)

export interface TextLayout { lines: string[]; width: number; height: number; line: number }
const cache = new Map<string, TextLayout>()

export function layoutText(text: string, font: FontName, size: number, maxWidth = Infinity, bold = false): TextLayout {
  const key = `${font}|${size}|${Math.round(maxWidth * 10)}|${bold}|${text}`
  const hit = cache.get(key)
  if (hit) return hit
  const width = (s: string) => measure(s, font, size, bold)
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    if (maxWidth === Infinity || width(raw) <= maxWidth) { lines.push(raw); continue }
    let line = ''
    for (const word of raw.split(/(?<=\s)/)) {
      if (width((line + word).trimEnd()) <= maxWidth) { line += word; continue }
      if (line) { lines.push(line.trimEnd()); line = '' }
      let rest = word
      while (rest.length > 1 && width(rest.trimEnd()) > maxWidth) {
        let cut = rest.length - 1
        while (cut > 1 && width(rest.slice(0, cut)) > maxWidth) cut--
        lines.push(rest.slice(0, cut))
        rest = rest.slice(cut)
      }
      line = rest
    }
    lines.push(line.trimEnd())
  }
  const line = size * FONTS[font].line
  const out = { lines, line, width: Math.max(0, ...lines.map(width)), height: lines.length * line }
  if (cache.size > 4000) cache.clear()
  cache.set(key, out)
  return out
}
