import { SHAPES } from './shapes'
import { layoutText, textWidth } from './text'
import { tableRows, TABLE_PAD } from './display'
import { shapeGeo } from './shapes'
import type { Credit } from '../../electron/api'
import { settle } from './layers'
import { isFont } from './palette'
import type { BoardEl, Doc, El, End, IconEl, Layer, LinkEl, Page, Pt, ShapeEl, ShapeKind, Style, TextEl } from './types'
import { choose, tr } from '../i18n'

export const uid = () => crypto.randomUUID().slice(0, 12)
export const newSeed = () => 1 + Math.floor(Math.random() * 2 ** 30)

export const BASE_STYLE: Style = {
  stroke: 'tinta', fill: 'none', fillStyle: 'solid', width: 2, dash: 'solid', finish: 'caneta',
  opacity: 1, font: 'mao', fontSize: 18, align: 'center', textColor: 'tinta',
}

/** Ajustes que cada forma traz de fábrica. */
function kindStyle(kind: ShapeKind): Partial<Style> {
  if (kind === 'boundary') return { dash: 'dashed', align: 'left', fill: 'none', stroke: 'grafite', textColor: 'grafite' }
  if (kind === 'note') return { fill: 'ambar', fillStyle: 'solid', stroke: 'ambar' }
  return {}
}

export function makeShape(kind: ShapeKind, x: number, y: number, style: Partial<ShapeEl> = {}): ShapeEl {
  const info = SHAPES[kind]
  return {
    ...BASE_STYLE, id: uid(), type: 'shape', kind, x, y, w: info.w, h: info.h, angle: 0, seed: newSeed(),
    text: kind === 'table' ? choose({ pt: 'Tabela\nid: uuid\nnome: texto\n---\ncriado_em: data', en: 'Table\nid: uuid\nname: text\n---\ncreated_at: date' }) : kind === 'boundary' ? tr('Área') : '',
    ...style, ...(style.fill === undefined ? kindStyle(kind) : {}),
  }
}

export function makeText(x: number, y: number, text = '', style: Partial<TextEl> = {}): TextEl {
  return fitText({ ...BASE_STYLE, id: uid(), type: 'text', x, y, w: 10, h: 24, angle: 0, seed: newSeed(), text, auto: true, align: 'left', ...style })
}

export function makeLink(a: End, b: End, style: Partial<LinkEl> = {}): LinkEl {
  return {
    ...BASE_STYLE, id: uid(), type: 'link', a, b, via: [], route: 'ortho', headA: 'none', headB: 'arrow',
    text: '', x: 0, y: 0, w: 0, h: 0, angle: 0, seed: newSeed(), fontSize: 15, ...style,
  }
}

export function makeIcon(src: string, at: Pt, size: { w: number; h: number }, style: Partial<IconEl> = {}): IconEl {
  const k = 72 / Math.max(size.w, size.h, 1), w = size.w * k, h = size.h * k
  return { ...BASE_STYLE, id: uid(), type: 'icon', src, text: '', x: at.x - w / 2, y: at.y - h / 2, w, h, angle: 0, seed: newSeed(), ...style, fill: 'none' }
}

export function makeBoard(board: string, name: string, at: Pt, style: Partial<BoardEl> = {}): BoardEl {
  return { ...BASE_STYLE, id: uid(), type: 'board', board, text: name, x: at.x - 130, y: at.y - 96, w: 260, h: 192, angle: 0, seed: newSeed(), ...style, font: 'titulo', fontSize: 15, width: 1.5, align: 'left', fill: 'none' }
}

function fitText(e: TextEl): TextEl {
  const l = layoutText(e.text || ' ', e.font, e.fontSize, e.auto ? Infinity : e.w)
  return { ...e, w: e.auto ? Math.max(8, Math.ceil(l.width) + 2) : e.w, h: Math.ceil(l.height) }
}

/** Aumenta a forma até o texto caber. Nunca encolhe. */
export function fitShape(e: ShapeEl): ShapeEl {
  if (e.kind === 'table') {
    const rows = tableRows(e), last = rows[rows.length - 1]
    const w = Math.max(...rows.map((r) => textWidth(r.text, e.font, e.fontSize, r.head))) + 2 * TABLE_PAD + 4
    return { ...e, w: Math.max(e.w, Math.ceil(w)), h: Math.max(e.h, Math.ceil(last.y + last.h + 7)) }
  }
  if (!e.text || SHAPES[e.kind].below || e.kind === 'boundary') return e
  let out = e
  for (let i = 0; i < 40; i++) {
    const box = shapeGeo(out.kind, out.w, out.h).text
    const longest = Math.max(...e.text.split(/\s+/).map((s) => textWidth(s, e.font, e.fontSize, false)))
    const tall = layoutText(e.text, e.font, e.fontSize, box.w).height - box.h
    const wide = Math.min(longest, 320) - box.w
    if (tall <= 0.5 && wide <= 0.5) break
    out = { ...out, w: wide > 0.5 ? out.w + Math.ceil(wide * 1.1) + 2 : out.w, h: tall > 0.5 ? out.h + Math.ceil(tall) + 1 : out.h }
  }
  return out
}

export const fit = <T extends El>(e: T): T =>
  (e.type === 'text' ? fitText(e) : e.type === 'shape' ? fitShape(e) : e) as T

export function translate<T extends El>(e: T, dx: number, dy: number, moved?: Set<string>): T {
  if (e.type !== 'link') return { ...e, x: e.x + dx, y: e.y + dy }
  const go = (p: End): End => (p.id && !moved?.has(p.id) ? p : { ...p, x: p.x + dx, y: p.y + dy })
  return { ...e, a: go(e.a), b: go(e.b), via: e.via.map((p) => ({ x: p.x + dx, y: p.y + dy })) }
}

/** Cópias independentes: novos ids, grupos e ligações refeitas entre elas. */
export function clone(list: El[], dx = 0, dy = 0): El[] {
  const ids = new Map(list.map((e) => [e.id, uid()])), groups = new Map<string, string>()
  const end = (p: End): End => {
    const { id, u, v, ...at } = p
    return id && ids.has(id) ? { ...at, id: ids.get(id), u, v } : at
  }
  return list.map((e) => {
    const group = e.group && (groups.get(e.group) ?? groups.set(e.group, uid()).get(e.group))
    const c = { ...translate(e, dx, dy, new Set(ids.keys())), id: ids.get(e.id)!, group, seed: newSeed() } as El
    return c.type === 'link' ? { ...c, a: end(c.a), b: end(c.b) } : c
  })
}

export const newPage = (name: string, elements: El[] = [], layers?: Layer[]): Page => settle({ id: uid(), name, elements, ...(layers ? { layers } : {}) })
export const newDoc = (): Doc => ({ app: 'prancheta', version: 3, pages: [newPage(tr('Página 1'))] })

export const serialize = (pages: Page[], id?: string) => JSON.stringify({ app: 'prancheta', version: 3, ...(id ? { id } : {}), pages } satisfies Doc, null, 1)

/** Longe demais, a malha e as medidas perdem precisão. Nenhum desenho real chega perto. */
const FAR = 1e6
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(FAR, Math.max(-FAR, v)) : d)
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
const one = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d)
const pt = (v: any): Pt => ({ x: num(v?.x, 0), y: num(v?.y, 0) })
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]+)$/i
const color = (v: unknown, d: string) => (typeof v === 'string' && COLOR.test(v) ? v : d)

const IMAGE = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/
const MAX_ICON = 3e6
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{6,64}$/.test(v)

/** Lê um elemento de fonte externa; devolve null se não der para aproveitar. */
export function parseElement(v: any): El | null {
  if (!v || typeof v !== 'object') return null
  const B = BASE_STYLE
  const base = {
    id: str(v.id, '') || uid(), x: num(v.x, 0), y: num(v.y, 0), w: Math.max(1, num(v.w, 100)), h: Math.max(1, num(v.h, 60)),
    angle: num(v.angle, 0), seed: typeof v.seed === 'number' && Number.isFinite(v.seed) ? v.seed : 1, ...(typeof v.group === 'string' ? { group: v.group } : {}), ...(v.locked === true ? { locked: true } : {}), ...(v.hidden === true ? { hidden: true } : {}), ...(typeof v.layer === 'string' && v.layer ? { layer: v.layer } : {}), ...(isId(v.goto) ? { goto: v.goto as string } : {}),
    stroke: color(v.stroke, B.stroke), fill: color(v.fill, B.fill), textColor: color(v.textColor, B.textColor),
    fillStyle: one(v.fillStyle, ['solid', 'hachure', 'cross', 'dots'], B.fillStyle), width: Math.min(60, Math.max(0.25, num(v.width, B.width))),
    dash: one(v.dash, ['solid', 'dashed', 'dotted'], B.dash), finish: one(v.finish, ['rascunho', 'caneta', 'tecnico'], B.finish),
    opacity: Math.min(1, Math.max(0.05, num(v.opacity, 1))), font: isFont(v.font) ? v.font : B.font,
    fontSize: Math.min(400, Math.max(4, num(v.fontSize, B.fontSize))), align: one(v.align, ['left', 'center', 'right'], B.align),
  } as const
  switch (v.type) {
    case 'shape': return typeof v.kind === 'string' && Object.hasOwn(SHAPES, v.kind) ? { ...base, type: 'shape', kind: v.kind as ShapeKind, text: str(v.text, '') } : null
    case 'text': return { ...base, type: 'text', text: str(v.text, ''), auto: v.auto !== false }
    case 'draw': {
      const pts = Array.isArray(v.pts) ? v.pts.filter((p: any) => Array.isArray(p)).map((p: any) => [num(p[0], 0), num(p[1], 0), num(p[2], 0.5)] as [number, number, number]) : []
      return pts.length ? { ...base, type: 'draw', pts, bw: num(v.bw, base.w), bh: num(v.bh, base.h) } : null
    }
    case 'image': return IMAGE.test(str(v.src, '')) ? { ...base, type: 'image', src: v.src } : null
    case 'icon': {
      const src = str(v.src, ''), c = v.credit
      if (src.length > MAX_ICON || !(src.startsWith('<svg') || IMAGE.test(src))) return null
      const credit: Credit | undefined = c && typeof c === 'object' ? { set: str(c.set, ''), author: str(c.author, ''), license: str(c.license, ''), url: str(c.url, '') } : undefined
      return { ...base, type: 'icon', src, text: str(v.text, ''), ...(credit ? { credit } : {}) }
    }
    case 'board': return isId(v.board) ? { ...base, type: 'board', board: v.board, text: str(v.text, '') } : null
    case 'link': {
      const end = (p: any): End => ({ ...pt(p), ...(typeof p?.id === 'string' ? { id: p.id } : {}), ...(typeof p?.u === 'number' && typeof p?.v === 'number' ? { u: p.u, v: p.v } : {}) })
      const heads = ['none', 'arrow', 'triangle', 'dot', 'diamond', 'one', 'many'] as const
      return {
        ...base, x: 0, y: 0, w: 0, h: 0, angle: 0, type: 'link', a: end(v.a), b: end(v.b), via: Array.isArray(v.via) ? v.via.map(pt) : [],
        route: one(v.route, ['straight', 'curve', 'ortho'], 'ortho'), headA: one(v.headA, heads, 'none'), headB: one(v.headB, heads, 'arrow'), text: str(v.text, ''),
      }
    }
    default: return null
  }
}

export function parseElements(list: unknown): El[] {
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out = list.map(parseElement).filter((e): e is El => !!e && !seen.has(e.id) && !!seen.add(e.id))
  return out.map((e) => {
    if (e.type !== 'link') return e
    const keep = (p: End): End => (p.id && !seen.has(p.id) ? pt(p) : p)
    return { ...e, a: keep(e.a), b: keep(e.b) }
  })
}

function parseLayers(list: unknown): Layer[] | undefined {
  if (!Array.isArray(list)) return undefined
  const seen = new Set<string>()
  const out = list.slice(0, 500).flatMap((l: any, i): Layer[] => {
    const id = str(l?.id, '').slice(0, 64)
    if (!id || seen.has(id)) return []
    seen.add(id)
    return [{ id, name: str(l.name, '').slice(0, 80) || tr('Camada {n}', { n: i + 1 }), ...(l.hidden === true ? { hidden: true } : {}), ...(l.locked === true ? { locked: true } : {}) }]
  })
  return out.length ? out : undefined
}

export function parseDoc(text: string): Doc {
  let raw: any
  try { raw = JSON.parse(text) } catch { throw new Error(tr('O arquivo está corrompido ou não é um board do ThinkDraw.')) }
  if (raw?.app !== 'prancheta' || !Array.isArray(raw.pages)) throw new Error(tr('Este arquivo não é um board do ThinkDraw.'))
  if (raw.version > 3) throw new Error(tr('Este desenho foi feito numa versão mais nova do ThinkDraw. Atualize o app para abrir.'))
  const pages: Page[] = raw.pages.map((p: any, i: number) => newPage(str(p?.name, tr('Página {n}', { n: i + 1 })), parseElements(p?.elements), parseLayers(p?.layers)))
  return { app: 'prancheta', version: 3, ...(isId(raw.id) ? { id: raw.id } : {}), pages: pages.length ? pages : [newPage(tr('Página 1'))] }
}
