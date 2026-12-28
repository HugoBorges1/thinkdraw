import { corners, inflate, rectOf } from './geometry'
import { fontInfo, paint, PAPER, type Theme } from './palette'
import { primsOf, type Prim } from './display'
import { Scene } from './scene'
import { textPath, titleFont } from './ttf'
import type { El, Rect } from './types'

/** Texto seguro para XML: sem caracteres de controle nem metades de emoji. */
const esc = (s: string) => s.toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Endereço de imagem de um ícone, já com a cor aplicada. Como imagem, o SVG não executa nada nem busca nada fora. */
export const iconUri = (src: string, color: string) =>
  src.startsWith('<svg') ? `data:image/svg+xml;utf8,${encodeURIComponent(src.toWellFormed().replaceAll('currentColor', color))}` : src

const ANCHOR = { left: 'start', center: 'middle', right: 'end' } as Record<string, string>

export function visualBounds(elements: readonly El[], margin = 0): Rect {
  const scene = Scene.of(elements)
  return inflate(rectOf(elements.flatMap((e) => (e.off ? [] : corners(scene.visual(e))))), margin)
}

function prim(p: Prim, theme: Theme, clip: (area: Rect | string) => string, inline?: Map<string, string>): string {
  if (p.k === 'image') {
    const src = p.src.replace('{tema}', theme)
    return `<image href="${esc(inline?.get(src) ?? src)}" x="${p.x ?? 0}" y="${p.y ?? 0}" width="${p.w}" height="${p.h}" preserveAspectRatio="none"/>`
  }
  if (p.k === 'icon') return `<image href="${esc(iconUri(p.src, paint(p.color, theme)))}" width="${p.w}" height="${p.h}" preserveAspectRatio="none"/>`
  if (p.k === 'text' && p.font === 'titulo') {
    // A fonte de título vai como contorno: o arquivo dela não pode ser embutido em outros.
    const font = titleFont(), fill = paint(p.color, theme)
    const paths = font && p.lines.map((l) => ({ l, ...textPath(font, l.t, p.size) }))
    if (paths?.every((x) => !x.missing)) {
      return paths.map(({ l, d, width }) => (d ? `<path aria-label="${esc(l.t)}" transform="translate(${l.x - (p.align === 'center' ? width / 2 : p.align === 'right' ? width : 0)} ${l.y})" d="${d}" fill="${fill}"/>` : '')).join('')
    }
  }
  if (p.k === 'text') {
    const spans = p.lines.map((l) => `<tspan x="${l.x}" y="${l.y}">${esc(l.t) || ' '}</tspan>`).join('')
    const weight = p.bold ? 700 : p.font === 'texto' ? 500 : 400
    return `<text font-family="${esc(fontInfo(p.font).css)}" font-size="${p.size}" font-weight="${weight}" fill="${paint(p.color, theme)}" text-anchor="${ANCHOR[p.align]}" xml:space="preserve">${spans}</text>`
  }
  const stroke = p.stroke ? ` stroke="${paint(p.stroke, theme)}" stroke-width="${p.width}"` : ''
  const dash = p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : ''
  return `<path d="${p.d}" fill="${p.fill ? paint(p.fill, theme) : 'none'}"${stroke}${dash}${p.hole ? clip(p.hole) : p.inside ? clip(p.inside) : ''}/>`
}

export interface SvgOptions { theme?: Theme; background?: boolean; margin?: number; css?: string; /** Imagens de fora do desenho, já convertidas para `data:`. */ inline?: Map<string, string> }

export function toSvg(elements: readonly El[], opt: SvgOptions = {}): { svg: string; w: number; h: number } {
  const theme = opt.theme ?? 'perola'
  const scene = Scene.of(elements)
  const b = visualBounds(elements, opt.margin ?? 24)
  const w = Math.max(1, Math.ceil(b.w)), h = Math.max(1, Math.ceil(b.h))
  const defs: string[] = []
  const clip = (r: Rect | string) => {
    const id = `r${defs.length}`
    if (typeof r === 'string') { defs.push(`<clipPath id="${id}"><path d="${r}"/></clipPath>`); return ` clip-path="url(#${id})"` }
    const big = `M${b.x - 99} ${b.y - 99}h${b.w + 198}v${b.h + 198}h${-b.w - 198}Z`
    defs.push(`<clipPath id="${id}"><path clip-rule="evenodd" d="${big}M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z"/></clipPath>`)
    return ` clip-path="url(#${id})"`
  }
  const body = elements.filter((e) => !e.off).map((e) => {
    const inner = primsOf(e, scene).map((p) => prim(p, theme, clip, opt.inline)).join('')
    const move = e.type === 'link' ? '' : ` transform="translate(${e.x} ${e.y})${e.angle ? ` rotate(${(e.angle * 180) / Math.PI} ${e.w / 2} ${e.h / 2})` : ''}"`
    return `<g${move}${e.opacity < 1 ? ` opacity="${e.opacity}"` : ''}>${inner}</g>`
  }).join('\n')
  const style = opt.css ? `<style>${opt.css}</style>` : ''
  const bg = opt.background === false ? '' : `<rect x="${b.x}" y="${b.y}" width="${w}" height="${h}" fill="${PAPER[theme]}"/>`
  return {
    w, h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${w} ${h}" width="${w}" height="${h}" stroke-linecap="round" stroke-linejoin="round">${style}<defs>${defs.join('')}</defs>${bg}\n${body}\n</svg>`,
  }
}
