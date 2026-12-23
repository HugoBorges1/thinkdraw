/**
 * Leitor e montador mínimo de fontes TrueType.
 * A Bitsumishi não tem acentos e a licença pede que o arquivo original fique intacto.
 * Por isso ele é lido como está e os caracteres que faltam são montados só na memória.
 */
interface P { x: number; y: number; on: boolean }
interface Glyph { contours: P[][]; adv: number }
export interface Font { em: number; cap: number; glyphs: Map<string, Glyph> }

export function readFont(bytes: ArrayBuffer): Font {
  const v = new DataView(bytes), at: Record<string, number> = {}
  for (let i = 0; i < v.getUint16(4); i++) {
    const o = 12 + 16 * i
    at[String.fromCharCode(...new Uint8Array(bytes, o, 4))] = v.getUint32(o + 8)
  }
  const long = v.getInt16(at.head + 50) === 1, metrics = v.getUint16(at.hhea + 34)
  const loca = (g: number) => at.glyf + (long ? v.getUint32(at.loca + 4 * g) : 2 * v.getUint16(at.loca + 2 * g))
  const advance = (g: number) => v.getUint16(at.hmtx + 4 * Math.min(g, metrics - 1))

  const outline = (g: number): P[][] => {
    let o = loca(g)
    if (o === loca(g + 1)) return []
    const n = v.getInt16(o)
    if (n < 0) return []
    o += 10
    const ends = Array.from({ length: n }, (_, i) => v.getUint16(o + 2 * i))
    o += 2 * n
    o += 2 + v.getUint16(o)
    const count = (ends[n - 1] ?? -1) + 1, flags: number[] = []
    while (flags.length < count) {
      const f = v.getUint8(o++)
      flags.push(f)
      if (f & 8) for (let r = v.getUint8(o++); r > 0; r--) flags.push(f)
    }
    const axis = (short: number, same: number) => {
      let p = 0
      return flags.map((f) => {
        if (f & short) p += f & same ? v.getUint8(o++) : -v.getUint8(o++)
        else if (!(f & same)) { p += v.getInt16(o); o += 2 }
        return p
      })
    }
    const xs = axis(2, 16), ys = axis(4, 32)
    let start = 0
    return ends.map((end) => {
      const c = Array.from({ length: end - start + 1 }, (_, i) => ({ x: xs[start + i], y: ys[start + i], on: !!(flags[start + i] & 1) }))
      start = end + 1
      return c
    })
  }

  const glyphs = new Map<string, Glyph>()
  for (let i = 0; i < v.getUint16(at.cmap + 2); i++) {
    const o = at.cmap + 4 + 8 * i, s = at.cmap + v.getUint32(o + 4)
    if (v.getUint16(o) !== 3 || v.getUint16(s) !== 4) continue
    const n = v.getUint16(s + 6) / 2
    for (let k = 0; k < n; k++) {
      const end = v.getUint16(s + 14 + 2 * k), first = v.getUint16(s + 16 + 2 * n + 2 * k), delta = v.getUint16(s + 16 + 4 * n + 2 * k), r = s + 16 + 6 * n + 2 * k
      for (let c = first; c <= end && c < 0xffff; c++) {
        const range = v.getUint16(r)
        let g = range ? v.getUint16(r + range + 2 * (c - first)) : c
        if (g || !range) g = (g + delta) & 0xffff
        if (g) glyphs.set(String.fromCharCode(c), { contours: outline(g), adv: advance(g) })
      }
    }
  }
  const H = box(glyphs.get('H')!.contours)
  return { em: v.getUint16(at.head + 18), cap: H.y1, glyphs }
}

function box(cs: P[][]) {
  const all = cs.flat(), xs = all.map((p) => p.x), ys = all.map((p) => p.y)
  return all.length ? { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } : { x0: 0, x1: 0, y0: 0, y1: 0 }
}
const area = (c: P[]) => c.reduce((t, p, i) => { const q = c[(i + 1) % c.length]; return t + p.x * q.y - q.x * p.y }, 0)

const MARKS: Record<string, string> = { '\u0301': 'agudo', '\u0300': 'grave', '\u0302': 'circunflexo', '\u0303': 'til', '\u0308': 'trema', '\u0327': 'cedilha' }

/** Acrescenta acentos e pontuação, com traços retos e cortes no estilo da própria fonte. */
export function addAccents(f: Font): Font {
  const glyphs = new Map(f.glyphs), dash = box(f.glyphs.get('-')!.contours)
  const t = (dash.y1 - dash.y0) * 0.82, cap = f.cap, sign = Math.sign(area(f.glyphs.get('I')!.contours[0]))
  const poly = (pts: [number, number][], cx: number, y: number): P[] => {
    const c = pts.map(([x, dy]) => ({ x: Math.round(cx + x), y: Math.round(y + dy), on: true }))
    return Math.sign(area(c)) === sign ? c : c.reverse()
  }
  const h = cap * 0.23, w = cap * 0.34, over = cap * 1.12
  const marks: Record<string, (cx: number) => P[][]> = {
    agudo: (cx) => [poly([[-t * 0.9, 0], [t * 0.45, 0], [t * 1.6, h], [0, h]], cx, over)],
    grave: (cx) => [poly([[t * 0.9, 0], [-t * 0.45, 0], [-t * 1.6, h], [0, h]], cx, over)],
    circunflexo: (cx) => [poly([[-w, 0], [-w * 0.38, h], [w * 0.38, h], [w, 0], [w - t * 1.25, 0], [w * 0.1, h - t * 0.85], [-w * 0.1, h - t * 0.85], [-w + t * 1.25, 0]], cx, over)],
    til: (cx) => {
      const line: [number, number][] = [[-w * 1.05, 0.1], [-w * 0.72, 0.5], [-w * 0.12, 0.5], [w * 0.16, 0.12], [w * 0.72, 0.12], [w * 1.05, 0.55]]
      const k = h * 0.9, th = t * 0.72
      return [poly([...line.map(([x, y]) => [x, y * k + th] as [number, number]), ...line.reverse().map(([x, y]) => [x, y * k] as [number, number])], cx, over)]
    },
    trema: (cx) => [-1, 1].map((s) => poly([[-t / 2, 0], [t / 2, 0], [t / 2, t], [-t / 2, t]], cx + s * w * 0.62, over)),
    cedilha: (cx) => { const q = cap * 0.27, z = t * 0.7; return [poly([[-t * 0.4, 0], [t * 0.5, 0], [t * 0.5, -q + z * 1.4], [t * 1.1, -q + z * 1.4], [t * 1.1, -q], [-t * 1.2, -q], [-t * 1.2, -q + z], [-t * 0.4, -q + z]], cx, 0)] },
  }
  for (const base of 'aeiouycnAEIOUYCN') {
    const g = f.glyphs.get(base)
    if (!g) continue
    const b = box(g.contours)
    for (const [mark, name] of Object.entries(MARKS)) {
      const ch = (base + mark).normalize('NFC')
      if (ch.length === 1) glyphs.set(ch, { adv: g.adv, contours: [...g.contours, ...marks[name]((b.x0 + b.x1) / 2)] })
    }
  }
  // O espaço original é quase uma letra inteira; mais curto, as frases ficam juntas.
  const gap = glyphs.get(' ')
  if (gap) glyphs.set(' ', { ...gap, adv: Math.round(gap.adv * 0.62) })
  const copy = (to: string, from: string) => { const g = glyphs.get(from); if (g && !glyphs.has(to)) glyphs.set(to, g) }
  copy('\u00a0', ' '); copy('“', '"'); copy('”', '"'); copy('‘', "'"); copy('’', "'")
  const move = (cs: P[][], dx: number, dy: number) => cs.map((c) => c.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })))
  const dot = f.glyphs.get('.')!, d = box(dot.contours), up = Math.round(cap / 2 - (d.y0 + d.y1) / 2), hy = f.glyphs.get('-')!
  glyphs.set('…', { adv: dot.adv * 3, contours: [0, 1, 2].flatMap((i) => move(dot.contours, dot.adv * i, 0)) })
  for (const c of '·•') glyphs.set(c, { adv: dot.adv, contours: move(dot.contours, 0, up) })
  for (const [c, k] of [['–', 1.5], ['—', 2.2]] as const) {
    const len = (dash.x1 - dash.x0) * k
    glyphs.set(c, { adv: Math.round(hy.adv + len - (dash.x1 - dash.x0)), contours: [poly([[0, dash.y0], [len, dash.y0], [len, dash.y1], [0, dash.y1]], dash.x0, 0)] })
  }
  // As maiúsculas ocupam pouco do corpo; reduzir o corpo as deixa do tamanho das outras fontes.
  return { em: Math.round(cap / 0.68), cap, glyphs }
}

/** Contorno de um texto como caminho SVG, a partir da linha de base. */
export function textPath(f: Font, text: string, size: number): { d: string; width: number; missing: boolean } {
  const k = size / f.em, r = (n: number) => Math.round(n * 100) / 100
  let x = 0, d = '', missing = false
  for (const ch of text) {
    const g = f.glyphs.get(ch)
    if (!g) { missing = true; continue }
    for (const c of g.contours) {
      const p = (q: { x: number; y: number }) => `${r((x + q.x) * k)} ${r(-q.y * k)}`
      const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true })
      const i0 = Math.max(0, c.findIndex((q) => q.on)), pts = [...c.slice(i0), ...c.slice(0, i0)]
      const first = pts[0].on ? pts[0] : mid(pts[0], pts[pts.length - 1])
      d += 'M' + p(first)
      for (let i = pts[0].on ? 1 : 0; i < pts.length; i++) {
        const q = pts[i], next = pts[i + 1] ?? first
        if (q.on) d += 'L' + p(q)
        else { d += `Q${p(q)} ${p(next.on ? next : mid(q, next))}`; if (next.on) i++ }
      }
      d += 'Z'
    }
    x += g.adv
  }
  return { d, width: x * k, missing }
}

let title: Font | null = null
export const titleFont = () => title
export const setTitleFont = (f: Font) => { title = f }

/** Monta um arquivo TrueType com os caracteres da fonte, para o navegador usar em textos. */
export function writeFont(f: Font, family: string): ArrayBuffer {
  const chars = [...f.glyphs].map(([c, g]) => ({ code: c.charCodeAt(0), ...g })).sort((a, b) => a.code - b.code)
  const all: { contours: P[][]; adv: number }[] = [{ contours: [], adv: Math.round(f.em / 2) }, ...chars]
  const table = (size: number, fill: (v: DataView) => void) => { const b = new ArrayBuffer(size); fill(new DataView(b)); return new Uint8Array(b) }

  const shapes = all.map(({ contours }) => {
    const pts = contours.flat()
    if (!pts.length) return new Uint8Array(0)
    const b = box(contours), n = contours.length, size = 10 + 2 * n + 2 + 5 * pts.length
    return table(size + (size & 1), (v) => {
      v.setInt16(0, n); [b.x0, b.y0, b.x1, b.y1].forEach((x, i) => v.setInt16(2 + 2 * i, x))
      let o = 10, end = -1
      for (const c of contours) { end += c.length; v.setUint16(o, end); o += 2 }
      o += 2
      for (const p of pts) v.setUint8(o++, p.on ? 1 : 0)
      for (const k of ['x', 'y'] as const) { let last = 0; for (const p of pts) { v.setInt16(o, p[k] - last); last = p[k]; o += 2 } }
    })
  })
  const offsets = [0]
  for (const s of shapes) offsets.push(offsets[offsets.length - 1] + s.length)
  const glyf = new Uint8Array(offsets[offsets.length - 1])
  shapes.forEach((s, i) => glyf.set(s, offsets[i]))
  const b = box(all.flatMap((g) => g.contours)), extra = Math.round(f.cap * 0.42), up = f.cap + extra, down = extra

  const runs: { from: number; to: number; gid: number }[] = []
  chars.forEach((c, i) => { const r = runs[runs.length - 1]; if (r && c.code === r.to + 1) r.to++; else runs.push({ from: c.code, to: c.code, gid: i + 1 }) })
  runs.push({ from: 0xffff, to: 0xffff, gid: 0 })
  const n = runs.length, pow = 2 ** Math.floor(Math.log2(n))
  const names = [[1, family], [2, 'Regular'], [3, family], [4, family], [6, family.replace(/\W/g, '')]] as const, text = names.map((x) => x[1]).join('')

  const tables: Record<string, Uint8Array> = {
    'OS/2': table(78, (v) => {
      v.setUint16(2, Math.round(f.em * 0.6)); v.setUint16(4, 400); v.setUint16(6, 5)
      v.setUint16(62, 0x40); v.setUint16(64, chars[0].code); v.setUint16(66, chars[chars.length - 1].code)
      v.setInt16(68, up); v.setInt16(70, -down); v.setInt16(72, 0); v.setUint16(74, up); v.setUint16(76, down)
    }),
    cmap: table(12 + 16 + 8 * n, (v) => {
      v.setUint16(2, 1); v.setUint16(4, 3); v.setUint16(6, 1); v.setUint32(8, 12)
      v.setUint16(12, 4); v.setUint16(14, 16 + 8 * n); v.setUint16(18, 2 * n); v.setUint16(20, 2 * pow); v.setUint16(22, Math.log2(pow)); v.setUint16(24, 2 * (n - pow))
      runs.forEach((r, i) => {
        v.setUint16(26 + 2 * i, r.to); v.setUint16(28 + 2 * n + 2 * i, r.from); v.setUint16(28 + 4 * n + 2 * i, r.from === 0xffff ? 1 : (r.gid - r.from) & 0xffff)
      })
    }),
    glyf,
    head: table(54, (v) => {
      v.setUint32(0, 0x10000); v.setUint32(4, 0x10000); v.setUint32(12, 0x5f0f3cf5); v.setUint16(16, 3); v.setUint16(18, f.em)
      ;[b.x0, b.y0, b.x1, b.y1].forEach((x, i) => v.setInt16(36 + 2 * i, x))
      v.setUint16(46, 8); v.setInt16(48, 2); v.setInt16(50, 1)
    }),
    hhea: table(36, (v) => {
      v.setUint32(0, 0x10000); v.setInt16(4, up); v.setInt16(6, -down); v.setUint16(10, Math.max(...all.map((g) => g.adv))); v.setInt16(16, b.x1); v.setInt16(18, 1); v.setUint16(34, all.length)
    }),
    hmtx: table(4 * all.length, (v) => all.forEach((g, i) => { v.setUint16(4 * i, g.adv); v.setInt16(4 * i + 2, box(g.contours).x0) })),
    loca: table(4 * offsets.length, (v) => offsets.forEach((o, i) => v.setUint32(4 * i, o))),
    maxp: table(32, (v) => {
      v.setUint32(0, 0x10000); v.setUint16(4, all.length); v.setUint16(6, Math.max(...all.map((g) => g.contours.flat().length))); v.setUint16(8, Math.max(...all.map((g) => g.contours.length))); v.setUint16(14, 2)
    }),
    name: table(6 + 12 * names.length + 2 * text.length, (v) => {
      v.setUint16(2, names.length); v.setUint16(4, 6 + 12 * names.length)
      let o = 0
      names.forEach(([id, s], i) => { [3, 1, 0x409, id, 2 * s.length, o].forEach((x, k) => v.setUint16(6 + 12 * i + 2 * k, x)); o += 2 * s.length })
      ;[...text].forEach((c, i) => v.setUint16(6 + 12 * names.length + 2 * i, c.charCodeAt(0)))
    }),
    post: table(32, (v) => { v.setUint32(0, 0x30000); v.setInt16(8, -Math.round(f.cap * 0.2)); v.setInt16(10, Math.round(f.cap * 0.08)) }),
  }

  const list = Object.entries(tables), start = 12 + 16 * list.length, pad = (x: number) => (x + 3) & ~3
  const out = new Uint8Array(list.reduce((s, [, d]) => s + pad(d.length), start)), v = new DataView(out.buffer)
  const sum = (o: number, len: number) => { let s = 0; for (let i = 0; i < len; i += 4) s = (s + v.getUint32(o + i)) >>> 0; return s }
  const p2 = 2 ** Math.floor(Math.log2(list.length))
  v.setUint32(0, 0x10000); [list.length, 16 * p2, Math.log2(p2), 16 * (list.length - p2)].forEach((x, i) => v.setUint16(4 + 2 * i, x))
  let o = start, head = 0
  list.forEach(([tag, d], i) => {
    const e = 12 + 16 * i
    out.set(d, o); [...tag].forEach((c, k) => v.setUint8(e + k, c.charCodeAt(0)))
    v.setUint32(e + 4, sum(o, pad(d.length))); v.setUint32(e + 8, o); v.setUint32(e + 12, d.length)
    if (tag === 'head') head = o
    o += pad(d.length)
  })
  v.setUint32(head + 8, (0xb1b0afba - sum(0, out.length)) >>> 0)
  return out.buffer
}
