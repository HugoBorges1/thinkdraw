import { localized } from '../i18n'
import type { Color, FontName } from './types'
import { VISIONS, type Vision } from './vision'

export type Theme = 'perola' | 'noite'

/** Cada cor tem três tons por tema: traço, preenchimento e hachura. Todas são acinzentadas, para conviver com a interface. */
interface Tone { nome: string; perola: [string, string, string]; noite: [string, string, string] }

export const TONES: Record<string, Tone> = {
  tinta: { nome: 'Nanquim', perola: ['#23262e', '#e0e2e9', '#9297a4'], noite: ['#e6e7ec', '#363a46', '#8a8f9c'] },
  grafite: { nome: 'Grafite', perola: ['#6d7380', '#ebecf1', '#b7bbc6'], noite: ['#a3a8b5', '#292c35', '#6b707d'] },
  carmim: { nome: 'Carmim', perola: ['#914a5b', '#eddce1', '#c799a5'], noite: ['#dc9dab', '#48323b', '#946570'] },
  laranja: { nome: 'Cobre', perola: ['#925f43', '#f0e3da', '#c9a48d'], noite: ['#dbb094', '#463930', '#94755f'] },
  ambar: { nome: 'Âmbar', perola: ['#7c6a3c', '#f0ebda', '#c2b58c'], noite: ['#d6c792', '#434130', '#8f865e'] },
  verde: { nome: 'Musgo', perola: ['#46705f', '#dbe9e3', '#95b5a9'], noite: ['#9ecab8', '#2d413a', '#65887b'] },
  azul: { nome: 'Névoa', perola: ['#456489', '#dbe4ef', '#95acc8'], noite: ['#a2bee2', '#2d3a4d', '#667f9f'] },
  violeta: { nome: 'Lilás', perola: ['#65588d', '#e3dfee', '#aba2c8'], noite: ['#bfb3e2', '#38344a', '#7f769e'] },
}

localized(Object.values(TONES), 'nome')

export const PAPER: Record<Theme, string> = { perola: '#f3f3f6', noite: '#191b21' }

let vision: Vision = 'comum'
/** Troca a paleta de todo o app: folha, painéis, miniaturas e exportação. */
export const setVision = (v: Vision) => { vision = v }

/** Resolve uma cor de instrução de desenho. Prefixos: `f:` preenchimento, `h:` hachura. */
export function paint(color: Color, theme: Theme): string {
  let slot = 0
  if (color.startsWith('f:')) { slot = 1; color = color.slice(2) }
  else if (color.startsWith('h:')) { slot = 2; color = color.slice(2) }
  if (color === 'papel') return PAPER[theme]
  if (!Object.hasOwn(TONES, color)) return color
  return (VISIONS[vision]?.[theme][color] ?? TONES[color][theme])[slot]
}

/**
 * Canetas técnicas da ISO 9175: cada espessura tem um anel de cor próprio.
 * `px` é a espessura do traço no quadro.
 */
export const PENS = [
  { mm: '0,25', px: 1, ring: '#f4f4f6' },
  { mm: '0,35', px: 1.5, ring: '#cdb878' },
  { mm: '0,5', px: 2, ring: '#8f7768' },
  { mm: '0,7', px: 3, ring: '#6f88ab' },
  { mm: '1,0', px: 4.5, ring: '#c79a80' },
  { mm: '1,4', px: 7, ring: '#7fa392' },
] as const

export interface FontInfo { nome: string; css: string; line: number }
/** Fontes que vêm com o app. */
export const FONTS: Record<string, FontInfo> = {
  mao: { nome: 'À mão', css: '"Architects Daughter", "Patrick Hand", cursive', line: 1.3 },
  titulo: { nome: 'Título', css: 'Bitsumishi, Barlow, sans-serif', line: 1.35 },
  texto: { nome: 'Texto', css: 'Barlow, "Segoe UI", sans-serif', line: 1.3 },
  codigo: { nome: 'Código', css: '"JetBrains Mono", Consolas, monospace', line: 1.4 },
}

localized(Object.values(FONTS), 'nome')

/** Fonte de fora do app: deste computador ou adicionada pelo usuário. */
export interface OtherFont { ps: string; family: string; style: string }
const others = new Map<string, OtherFont>()
export function knowFonts(list: Iterable<OtherFont>) { for (const f of list) others.set(f.ps, f) }
export const isFont = (v: unknown): v is FontName => typeof v === 'string' && (Object.hasOwn(FONTS, v) || /^f:[^"\\<>{};\x00-\x1f]{1,120}$/.test(v))
const fontName = (f: OtherFont) => (/^(regular|normal|book|roman)$/i.test(f.style) ? f.family : `${f.family} ${f.style}`)

export function fontInfo(id: FontName): FontInfo {
  if (Object.hasOwn(FONTS, id)) return FONTS[id]
  const ps = id.slice(2), f = others.get(ps), family = f && !/["\\<>{};]/.test(f.family) ? ` "${f.family}",` : ''
  return { nome: f ? fontName(f) : ps, css: `"${id}",${family} Barlow, sans-serif`, line: 1.3 }
}
