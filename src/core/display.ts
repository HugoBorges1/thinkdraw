import { getStroke } from 'perfect-freehand'
import rough from 'roughjs'
import type { Options } from 'roughjs/bin/core.js'
import { headSize, labelBelow, LABEL_WIDTH, type LinkGeo, type Scene } from './scene'
import { shapeGeo, SHAPES } from './shapes'
import { graphemes, layoutText } from './text'
import type { BoardEl, Color, DrawEl, El, FontName, Head, LinkEl, Pt, Rect, ShapeEl, Style, TextEl } from './types'
import { tr } from '../i18n'

/** Instruções de desenho: a tela e o SVG interpretam exatamente a mesma lista. */
export type Prim =
  | { k: 'path'; d: string; stroke?: Color; fill?: Color; width: number; dash?: number[]; hole?: Rect; /** Só aparece dentro deste contorno. */ inside?: string }
  | { k: 'text'; lines: { t: string; x: number; y: number }[]; font: FontName; size: number; bold: boolean; color: Color; align: CanvasTextAlign }
  | { k: 'image'; src: string; w: number; h: number; x?: number; y?: number }
  /** `currentColor` dentro do SVG vira `color`. */
  | { k: 'icon'; src: string; w: number; h: number; color: Color }

const gen = rough.generator()
const n = (v: number) => Math.round(v * 100) / 100

function dashOf(s: Style): number[] | undefined {
  if (s.dash === 'dashed') return [s.width * 2 + 6, s.width + 5]
  if (s.dash === 'dotted') return [0.1, s.width * 1.6 + 4]
  return undefined
}

const FILLS = { hachure: 'hachure', cross: 'cross-hatch' } as const
const MAX_DOTS = 9000, MAX_LINES = 700

/** Trama de pontos recortada pela forma. Em áreas enormes o espaço cresce, para o custo não crescer junto. */
function dotGrid(w: number, h: number, width: number): string {
  const gap = Math.max(6 + width * 1.6, Math.sqrt((w * h) / MAX_DOTS))
  let d = ''
  for (let y = gap / 2, row = 0; y < h; y += gap, row++) for (let x = row % 2 ? gap : gap / 2; x < w; x += gap) d += `M${n(x)} ${n(y)}h.01`
  return d
}

function inkPath(d: string, s: Style & { seed: number; w: number; h: number }, scale: number, fill: Color | null, seedShift = 0): Prim[] {
  const out: Prim[] = []
  const dash = dashOf(s)
  const hatch = fill && (s.fillStyle === 'hachure' || s.fillStyle === 'cross') ? s.fillStyle : null
  const sketch = s.finish !== 'tecnico'
  const opts: Options = {
    seed: s.seed + seedShift,
    strokeWidth: s.width,
    stroke: s.stroke,
    preserveVertices: s.finish === 'caneta',
    disableMultiStroke: s.finish !== 'rascunho' || s.dash !== 'solid',
    roughness: (s.finish === 'rascunho' ? 1.35 : s.finish === 'caneta' ? 0.55 : 0) * scale,
    bowing: s.finish === 'rascunho' ? 1.3 : 0.7,
  }
  if (hatch) {
    opts.fill = 'h:' + fill
    opts.fillStyle = FILLS[hatch]
    opts.fillWeight = Math.max(0.8, s.width * 0.55)
    opts.hachureGap = Math.max(6 + s.width * 1.6, (s.w + s.h) / MAX_LINES)
  } else if (fill && s.fillStyle === 'dots') out.push({ k: 'path', d: dotGrid(s.w, s.h, s.width), stroke: 'h:' + fill, width: 2 + s.width * 0.3, inside: d })
  else if (fill) out.push({ k: 'path', d, fill: 'f:' + fill, width: 0 })

  if (sketch || hatch) {
    const drawn = gen.path(d, sketch ? opts : { ...opts, stroke: 'none' })
    for (const p of gen.toPaths(drawn)) {
      if (!p.stroke || p.stroke === 'none') continue
      const isFill = p.stroke.startsWith('h:')
      out.push({ k: 'path', d: p.d, stroke: p.stroke, width: p.strokeWidth, dash: isFill ? undefined : dash })
    }
  }
  if (!sketch) out.push({ k: 'path', d, stroke: s.stroke, width: s.width, dash })
  return out
}

function textBlock(text: string, r: Rect, e: Style, opt: { bold?: boolean; valign?: 'top' | 'middle'; align?: Style['align']; wrap?: boolean } = {}): Prim[] {
  if (!text) return []
  const l = layoutText(text, e.font, e.fontSize, opt.wrap === false ? Infinity : r.w, opt.bold)
  const align = opt.align ?? e.align
  const x = align === 'left' ? r.x : align === 'right' ? r.x + r.w : r.x + r.w / 2
  const top = opt.valign === 'top' ? r.y : r.y + (r.h - l.height) / 2
  const base = (l.line - e.fontSize) / 2 + e.fontSize * 0.8
  return [{
    k: 'text', font: e.font, size: e.fontSize, bold: !!opt.bold, color: e.textColor, align,
    lines: l.lines.map((t, i) => ({ t, x: n(x), y: n(top + i * l.line + base) })),
  }]
}

export const TABLE_PAD = 10
/** Tabela: a primeira linha é o título; `---` separa seções. */
export function tableRows(e: ShapeEl): { y: number; h: number; text: string; rule: boolean; head: boolean }[] {
  const line = layoutText('X', e.font, e.fontSize).line
  let y = 0
  return e.text.split('\n').map((raw, i) => {
    const rule = i > 0 && /^\s*-{3,}\s*$/.test(raw)
    const h = i === 0 ? line + 14 : rule ? 9 : line + 3
    const row = { y: i === 1 && !rule ? y + 5 : y, h, text: raw, rule, head: i === 0 }
    y = row.y + h
    return row
  })
}

function shapePrims(e: ShapeEl): Prim[] {
  const g = shapeGeo(e.kind, e.w, e.h)
  const scale = Math.min(1, Math.max(0.35, Math.min(e.w, e.h) / 70))
  const out = inkPath(g.main, e, scale, e.fill === 'none' ? null : e.fill)
  const thin = { ...e, dash: 'solid' as const }
  if (e.kind === 'table') {
    for (const [i, row] of tableRows(e).entries()) {
      if (row.y + row.h > e.h + 2) break
      if (row.head || row.rule) {
        const y = n(row.head ? row.h : row.y + row.h / 2)
        out.push(...inkPath(`M0 ${y}L${n(e.w)} ${y}`, thin, scale, null, i + 1))
      }
      if (!row.rule) {
        out.push(...textBlock(row.text, { x: TABLE_PAD, y: row.y, w: e.w - 2 * TABLE_PAD, h: row.h }, e,
          { bold: row.head, align: row.head ? 'center' : 'left', wrap: false }))
      }
    }
    return out
  }
  if (g.details) out.push(...inkPath(g.details, thin, scale, null, 1))
  if (g.solid) out.push({ k: 'path', d: g.solid, fill: e.stroke, width: 0 })
  if (e.kind === 'boundary') out.push(...textBlock(e.text, g.text, e, { bold: true, valign: 'top', align: 'left' }))
  else out.push(...textBlock(e.text, g.text, e, SHAPES[e.kind].below ? { valign: 'top', align: 'center' } : {}))
  return out
}

/** O que se sabe dos outros boards, para desenhar os portais. `{tema}` no endereço da miniatura vira o tema em uso. */
export interface BoardCard { name: string; thumb: string }
const cards = new Map<string, BoardCard>()
export function setBoardCards(list: Iterable<[string, BoardCard]>) {
  const next = new Map(list)
  for (const id of cards.keys()) if (!next.has(id)) cards.delete(id)
  // O objeto só muda quando o conteúdo muda: é ele que invalida os desenhos guardados.
  for (const [id, c] of next) { const old = cards.get(id); if (old?.name !== c.name || old.thumb !== c.thumb) cards.set(id, c) }
}
export const boardCard = (id: string) => cards.get(id)
const CARD_STRIP = 40

function boardPrims(e: BoardEl): Prim[] {
  const card = cards.get(e.board), strip = Math.min(CARD_STRIP, e.h * 0.4), top = e.h - strip
  const frame = shapeGeo('rounded', e.w, e.h).main, name = card?.name ?? e.text
  const out = inkPath(frame, { ...e, fillStyle: 'solid', finish: 'tecnico', dash: card ? 'solid' : 'dashed' }, 1, e.fill === 'none' ? 'grafite' : e.fill)
  if (card) {
    // A miniatura tem proporção 16:10 e cabe inteira acima do nome.
    const k = Math.min((e.w - 16) / 16, (top - 12) / 10)
    if (k > 1 && card.thumb) out.push({ k: 'image', src: card.thumb, w: k * 16, h: k * 10, x: (e.w - k * 16) / 2, y: 8 + (top - 12 - k * 10) / 2 })
  } else out.push(...textBlock(tr('Board não encontrado'), { x: 12, y: 0, w: e.w - 24, h: top }, { ...e, font: 'texto', fontSize: 14, textColor: 'grafite', align: 'center' }))
  out.push(...inkPath(`M0 ${n(top)}L${n(e.w)} ${n(top)}`, { ...e, finish: 'tecnico', dash: 'solid', width: Math.max(0.75, e.width * 0.5) }, 1, null))
  const line = layoutText(name, e.font, e.fontSize), max = e.w - 24
  let label = name
  if (line.width > max || line.lines.length > 1) {
    const chars = graphemes(line.lines[0])
    while (chars.length > 1 && layoutText(chars.join('') + '…', e.font, e.fontSize).width > max) chars.pop()
    label = chars.join('').trimEnd() + '…'
  }
  out.push(...textBlock(label, { x: 12, y: top, w: max, h: strip }, e, { align: 'left', wrap: false }))
  return out
}

function drawPrims(e: DrawEl): Prim[] {
  const sx = e.w / (e.bw || 1), sy = e.h / (e.bh || 1)
  const pts = e.pts.map(([x, y, p]) => [x * sx, y * sy, p])
  const stroke = getStroke(pts, {
    size: e.width * (e.finish === 'tecnico' ? 1.2 : 2.1),
    thinning: e.finish === 'tecnico' ? 0 : 0.55,
    smoothing: 0.55, streamline: 0.42,
    simulatePressure: e.finish !== 'tecnico' && pts.every((p) => p[2] === 0.5),
    last: true,
  })
  if (stroke.length < 3) return []
  let d = `M${n(stroke[0][0])} ${n(stroke[0][1])}Q`
  for (let i = 0; i < stroke.length; i++) {
    const [x0, y0] = stroke[i], [x1, y1] = stroke[(i + 1) % stroke.length]
    d += `${n(x0)} ${n(y0)} ${n((x0 + x1) / 2)} ${n((y0 + y1) / 2)} `
  }
  return [{ k: 'path', d: d + 'Z', fill: e.stroke, width: 0 }]
}

function headPrims(head: Head, p: Pt, angle: number, e: LinkEl): Prim[] {
  if (head === 'none') return []
  const s = headSize(e.width), cos = Math.cos(angle), sin = Math.sin(angle)
  const at = (back: number, side: number) => `${n(p.x - back * cos - side * sin)} ${n(p.y - back * sin + side * cos)}`
  const line = (d: string): Prim => ({ k: 'path', d, stroke: e.stroke, width: e.width })
  const full = (d: string): Prim => ({ k: 'path', d, stroke: e.stroke, fill: e.stroke, width: Math.max(1, e.width * 0.6) })
  switch (head) {
    case 'arrow': return [line(`M${at(s, s * 0.55)}L${at(0, 0)}L${at(s, -s * 0.55)}`)]
    case 'triangle': return [full(`M${at(0, 0)}L${at(s, s * 0.45)}L${at(s, -s * 0.45)}Z`)]
    case 'diamond': return [full(`M${at(0, 0)}L${at(s * 0.8, s * 0.42)}L${at(s * 1.6, 0)}L${at(s * 0.8, -s * 0.42)}Z`)]
    case 'dot': {
      const r = s * 0.36, k = r * 0.5523
      return [full(`M${at(0, 0)}C${at(0, k)} ${at(r - k, r)} ${at(r, r)}C${at(r + k, r)} ${at(2 * r, k)} ${at(2 * r, 0)}C${at(2 * r, -k)} ${at(r + k, -r)} ${at(r, -r)}C${at(r - k, -r)} ${at(0, -k)} ${at(0, 0)}Z`)]
    }
    case 'one': return [line(`M${at(s * 0.6, s * 0.5)}L${at(s * 0.6, -s * 0.5)}`)]
    case 'many': return [line(`M${at(s, 0)}L${at(-3, s * 0.55)}M${at(s, 0)}L${at(-3, -s * 0.55)}M${at(s * 1.3, s * 0.5)}L${at(s * 1.3, -s * 0.5)}`)]
  }
}

function linkPrims(e: LinkEl, g: LinkGeo): Prim[] {
  const len = Math.hypot(g.a.x - g.b.x, g.a.y - g.b.y)
  const out = inkPath(g.d, e, e.route === 'straight' ? Math.min(1, len / 200) : 0.45, null)
  if (g.label) for (const p of out) if (p.k === 'path') p.hole = g.label
  out.push(...headPrims(e.headA, g.a, g.angA, e), ...headPrims(e.headB, g.b, g.angB, e))
  if (g.label) out.push(...textBlock(e.text, { x: g.mid.x - LABEL_WIDTH / 2, y: g.label.y, w: LABEL_WIDTH, h: g.label.h }, e, { align: 'center' }))
  return out
}

let cache = new WeakMap<El, { dep: unknown; prims: Prim[] }>()
export const forgetDisplay = () => { cache = new WeakMap() }

/** Instruções de um elemento. Formas usam coordenadas locais; conectores, as do quadro. */
export function primsOf(e: El, scene: Scene): Prim[] {
  const geo = e.type === 'link' ? scene.link(e) : null
  const dep = geo ?? (e.type === 'board' ? cards.get(e.board) ?? null : null)
  const hit = cache.get(e)
  if (hit && hit.dep === dep) return hit.prims
  const prims = e.type === 'shape' ? shapePrims(e)
    : e.type === 'text' ? textBlock((e as TextEl).text, { x: 0, y: 0, w: e.w, h: e.h }, e, { valign: 'top', wrap: !e.auto })
    : e.type === 'draw' ? drawPrims(e)
    : e.type === 'icon' ? [{ k: 'icon' as const, src: e.src, w: e.w, h: e.h, color: e.stroke }, ...textBlock(e.text, labelBelow(e)!, e, { valign: 'top', align: 'center' })]
    : e.type === 'board' ? boardPrims(e)
    : e.type === 'image' ? [{ k: 'image' as const, src: e.src, w: e.w, h: e.h }]
    : linkPrims(e, geo!)
  cache.set(e, { dep, prims })
  return prims
}
