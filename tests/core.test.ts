import { describe, expect, it } from 'vitest'
import { build, example, parse } from '../src/core/dsl'
import { primsOf } from '../src/core/display'
import { intersects } from '../src/core/geometry'
import { clone, fitShape, makeLink, makeShape, makeText, newPage, parseDoc, serialize, translate } from '../src/core/model'
import { routeOrtho } from '../src/core/router'
import { Scene } from '../src/core/scene'
import { SHAPES, shapeGeo } from '../src/core/shapes'
import { toSvg } from '../src/core/svg'
import { TEMPLATES } from '../src/core/templates'
import type { LinkEl, Pt, Rect, ShapeEl, ShapeKind } from '../src/core/types'

const orthogonal = (p: Pt[]) => p.every((q, i) => !i || Math.abs(q.x - p[i - 1].x) < 0.01 || Math.abs(q.y - p[i - 1].y) < 0.01)
const hits = (p: Pt[], r: Rect) => p.some((q, i) => i > 0 && (() => {
  const a = p[i - 1], x0 = Math.min(a.x, q.x), x1 = Math.max(a.x, q.x), y0 = Math.min(a.y, q.y), y1 = Math.max(a.y, q.y)
  return x1 > r.x && x0 < r.x + r.w && y1 > r.y && y0 < r.y + r.h
})())

describe('conectores', () => {
  it('desvia de uma forma no caminho', () => {
    const block = { x: 150, y: -40, w: 80, h: 80 }
    const p = routeOrtho({ x: 0, y: 0 }, 'e', { x: 400, y: 0 }, 'w', [block])
    expect(orthogonal(p)).toBe(true)
    expect(hits(p, block)).toBe(false)
    expect(p[0]).toEqual({ x: 0, y: 0 })
    expect(p[p.length - 1]).toEqual({ x: 400, y: 0 })
  })
  it('usa uma reta quando o caminho está livre', () => {
    expect(routeOrtho({ x: 0, y: 0 }, 'e', { x: 300, y: 0 }, 'w', [])).toHaveLength(2)
  })
  it('segue a forma quando ela se move', () => {
    const a = makeShape('rect', 0, 0), b = makeShape('ellipse', 400, 0), l = makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id })
    const before = Scene.of([a, b, l]).link(l).b
    const after = Scene.of([a, translate(b, 0, 300), l]).link(l).b
    expect(after.y - before.y).toBeGreaterThan(200)
  })
  it.each(['straight', 'curve', 'ortho'] as const)('encosta no contorno: %s', (route) => {
    const a = makeShape('ellipse', 0, 0), b = makeShape('diamond', 380, 210), l = makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id }, { route })
    const s = Scene.of([a, b, l]), g = s.link(l)
    for (const [e, p] of [[a, g.a], [b, g.b]] as const) {
      expect(s.hit(e, p, 9)).toBe(2)
      expect(s.hit({ ...e, fill: 'azul' }, p, 1)).toBe(0)
    }
  })
})

describe('formas', () => {
  const kinds = Object.keys(SHAPES) as ShapeKind[]
  it.each(kinds)('%s desenha nos três acabamentos, em qualquer tamanho', (kind) => {
    for (const finish of ['rascunho', 'caneta', 'tecnico'] as const) for (const [w, h] of [[SHAPES[kind].w, SHAPES[kind].h], [8, 8], [600, 20]]) {
      const e = makeShape(kind, 0, 0, { w, h, finish, fill: 'azul', fillStyle: 'hachure', text: 'Olá' })
      const paths = primsOf(e, Scene.of([e])).filter((p) => p.k === 'path')
      expect(paths.length).toBeGreaterThan(0)
      for (const p of paths) expect(p.k === 'path' && p.d).not.toMatch(/NaN|undefined|Infinity/)
    }
  })
  it('têm contorno dentro da própria área', () => {
    for (const k of kinds) for (const p of shapeGeo(k, 200, 120).outline) {
      expect(p.x).toBeGreaterThanOrEqual(-0.01); expect(p.x).toBeLessThanOrEqual(200.01)
      expect(p.y).toBeGreaterThanOrEqual(-0.01); expect(p.y).toBeLessThanOrEqual(120.01)
    }
  })
  it('crescem até o texto caber', () => {
    const e = fitShape(makeShape('diamond', 0, 0, { text: 'um texto bem comprido que não cabe de jeito nenhum neste losango pequeno' }))
    expect(e.h).toBeGreaterThan(SHAPES.diamond.h)
  })
  it('vazia cede o clique ao que está atrás', () => {
    const small = makeShape('rect', 40, 20, { w: 30, h: 30, fill: 'azul' }), big = makeShape('rect', 0, 0, { fill: 'none' })
    expect(Scene.of([small, big]).at({ x: 55, y: 35 }, 2)?.id).toBe(small.id)
    expect(Scene.of([small, big]).at({ x: 120, y: 40 }, 2)?.id).toBe(big.id)
  })
})

describe('arquivo', () => {
  it('salva e abre sem perder nada', () => {
    const els = TEMPLATES.flatMap((t) => t.make()).concat(makeText(1, 2, 'çãé'))
    const page = newPage('A', els)
    expect(JSON.parse(JSON.stringify(parseDoc(serialize([page])).pages[0].elements))).toEqual(JSON.parse(JSON.stringify(page.elements)))
  })
  it('recusa arquivos de outro tipo e ignora elementos inválidos', () => {
    expect(() => parseDoc('{')).toThrow()
    expect(() => parseDoc('{"type":"excalidraw"}')).toThrow()
    const d = parseDoc('{"app":"prancheta","version":1,"pages":[{"elements":[null,{"type":"x"},{"type":"shape","kind":"rect","x":"a"},{"type":"image","src":"http://x"}]}]}')
    expect(d.pages[0].elements).toHaveLength(1)
  })
  it('duplica refazendo as ligações', () => {
    const a = makeShape('rect', 0, 0), b = makeShape('rect', 300, 0), l = makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id })
    const c = clone([a, b, l], 10, 10), link = c[2] as LinkEl
    expect([link.a.id, link.b.id]).toEqual([c[0].id, c[1].id])
    expect((clone([l])[0] as LinkEl).a.id).toBeUndefined()
  })
  it('escapa texto no SVG', () => {
    expect(toSvg([makeText(0, 0, '<script>&')]).svg).toContain('&lt;script&gt;&amp;')
  })
})

describe('diagrama por texto', () => {
  it('lê o exemplo', () => {
    const p = parse(example())
    expect(p.errors).toEqual([])
    expect(p.nodes.size).toBe(8)
    expect(p.edges).toHaveLength(7)
    expect(p.nodes.get('banco de pedidos')?.kind).toBe('database')
    expect(p.edges.find((e) => e.from === 'pedidos' && e.to === 'eventos')).toMatchObject({ dashed: true, label: 'publica' })
  })
  it('lê Mermaid', () => {
    const p = parse('flowchart LR\n  A[Início] -->|sim| B{Ok?}\n  B -- não --> C[(Dados)]\n  B -.-> D & E\n  subgraph Núcleo\n    F ==> A\n  end\n  a-b --> F')
    expect(p.errors).toEqual([])
    expect(p.flow).toBe('LR')
    expect(p.edges.map((e) => [e.from, e.to, e.label, e.dashed])).toEqual([
      ['A', 'B', 'sim', false], ['B', 'C', 'não', false], ['B', 'D', '', true], ['B', 'E', '', true], ['F', 'A', '', false], ['a-b', 'F', '', false],
    ])
    expect(p.nodes.get('C')).toMatchObject({ label: 'Dados', kind: 'database' })
    expect(p.groups).toEqual([{ name: 'Núcleo', items: ['F'] }])
  })
  it('monta sem sobrepor formas e com áreas em volta do conteúdo', () => {
    for (const els of [build(parse(example())), ...TEMPLATES.slice(0, 2).map((t) => t.make())]) {
      const boxes = els.filter((e): e is ShapeEl => e.type === 'shape' && e.kind !== 'boundary')
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(intersects(a, b)).toBe(false)))
      for (const f of els) if (f.type === 'shape' && f.kind === 'boundary') expect(f.w).toBeGreaterThan(200)
    }
  })
})

describe('setas no mesmo lado', () => {
  const hub = makeShape('rounded', 0, 200), out = [0, 200, 400].map((y) => makeShape('rounded', 500, y))
  const links = out.map((b) => makeLink({ x: 0, y: 0, id: hub.id }, { x: 0, y: 0, id: b.id }, { text: 'rótulo' }))
  const scene = Scene.of([hub, ...out, ...links]), geos = links.map((l) => scene.link(l))
  it('saem de pontos diferentes, na ordem dos destinos', () => {
    expect(geos[0].a.y).toBeLessThan(geos[1].a.y)
    expect(geos[1].a.y).toBeLessThan(geos[2].a.y)
  })
  it('não sobrepõem os rótulos', () => {
    geos.forEach((g, i) => geos.slice(i + 1).forEach((h) => expect(intersects(g.label!, h.label!)).toBe(false)))
  })
  it('nos modelos, rótulos não se sobrepõem', () => {
    for (const t of TEMPLATES.slice(0, 2)) {
      const els = t.make(), s = Scene.of(els), ls = els.filter((e): e is LinkEl => e.type === 'link' && !!e.text).map((l) => ({ t: l.text, r: s.link(l).label! }))
      const bad = ls.flatMap((a, i) => ls.slice(i + 1).filter((b) => intersects(a.r, b.r)).map((b) => `${a.t} x ${b.t}`))
      expect(bad).toEqual([])
    }
  })
})

describe('entradas difíceis', () => {
  it('preenchimento de pontos tem custo limitado em qualquer tamanho', () => {
    for (const [w, h] of [[120, 80], [5000, 3000], [900000, 2000]]) {
      const e = makeShape('rect', 0, 0, { w, h, fill: 'azul', fillStyle: 'dots' }), size = JSON.stringify(primsOf(e, Scene.of([e]))).length
      expect(size).toBeLessThan(400_000)
      const l = { ...e, id: 'x', fillStyle: 'hachure' as const }
      expect(JSON.stringify(primsOf(l, Scene.of([l]))).length).toBeLessThan(900_000)
    }
  })
  it('nomes que existem em todo objeto não viram forma nem cor', () => {
    expect(() => build(parse('Pedido (constructor) -> B (toString)'))).not.toThrow()
    const els = parseDoc('{"app":"prancheta","version":1,"pages":[{"elements":[{"type":"shape","kind":"constructor"},{"type":"shape","kind":"rect","stroke":"constructor","x":1e21,"w":1e30}]}]}').pages[0].elements
    expect(els).toHaveLength(1)
    expect(els[0].x).toBeLessThanOrEqual(1e6)
    expect(() => toSvg(els)).not.toThrow()
  })
  it('emojis e caracteres de controle não quebram a exportação', () => {
    for (let w = 20; w < 200; w += 7) expect(() => encodeURIComponent(toSvg([makeShape('note', 0, 0, { w, h: 90, text: '👩‍👩‍👧😀🎉🇧🇷'.repeat(6) + '\v\u0001fim' })]).svg)).not.toThrow()
    expect(toSvg([makeText(0, 0, 'a\vb')]).svg).not.toContain('\v')
  })
  it('a ponta de uma seta copiada sozinha fica onde estava', () => {
    const a = makeShape('rect', 400, 300), b = makeShape('rect', 800, 300), l = makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id }), s = Scene.of([a, b, l])
    const [only] = clone(s.extract([l])) as LinkEl[]
    expect(only.a.id).toBeUndefined()
    expect([only.a.x, only.b.x]).toEqual([s.link(l).a.x, s.link(l).b.x])
  })
})
