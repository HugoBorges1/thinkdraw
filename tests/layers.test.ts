import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fontKind, fontMeta } from '../src/core/fontfile'
import { isFree, settle } from '../src/core/layers'
import { makeLink, makeShape, newPage, parseDoc, serialize } from '../src/core/model'
import { fontInfo, isFont, knowFonts } from '../src/core/palette'
import { Scene } from '../src/core/scene'
import { toSvg, visualBounds } from '../src/core/svg'
import type { El, Layer } from '../src/core/types'

const layers = (over: Partial<Layer>[] = [{}, {}]): Layer[] => over.map((o, i) => ({ id: `l${i}`, name: `L${i}`, ...o }))
const a = { ...makeShape('rect', 0, 0), layer: 'l1' }, b = { ...makeShape('rect', 400, 0), layer: 'l0' }, link = { ...makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id }), layer: 'l1' }
const page = (els: El[], ls = layers()) => settle({ id: 'p', name: 'P', elements: els, layers: ls })

describe('camadas', () => {
  it('desenham na ordem das camadas, sem mexer na ordem interna', () => {
    const c = { ...makeShape('rect', 0, 0), layer: 'l1' }
    expect(page([a, b, c]).elements.map((e) => e.id)).toEqual([b.id, a.id, c.id])
  })
  it('não criam uma página nova quando nada muda', () => { const p = page([b, a, link]); expect(settle(p)).toBe(p) })
  it('elementos novos vão para a camada em uso; de camadas inexistentes também', () => {
    const n = makeShape('rect', 0, 0), p = settle({ id: 'p', name: 'P', elements: [b, n, { ...a, layer: 'sumiu' }], layers: layers() }, 'l1')
    expect(p.elements.map((e) => e.layer)).toEqual(['l0', 'l1', 'l1'])
  })
  it('ocultar esconde também os conectores ligados, em cliques, medidas e exportação', () => {
    const p = page([b, a, link], layers([{ hidden: true }, {}])), s = Scene.of(p.elements)
    expect(p.elements.filter((e) => e.off).map((e) => e.id).sort()).toEqual([b.id, link.id].sort())
    expect(s.at({ x: 460, y: 40 }, 2)).toBeNull()
    expect(visualBounds(p.elements).w).toBeLessThan(200)
    expect(toSvg(p.elements).svg.match(/<g /g)).toHaveLength(1)
    const back = settle({ ...p, layers: layers() })
    expect(back.elements.some((e) => e.off)).toBe(false)
  })
  it('bloquear a camada não perde o bloqueio próprio do elemento', () => {
    const p = page([{ ...a, locked: true }, b], layers([{}, { locked: true }])), open = settle({ ...p, layers: layers() }).elements
    expect(p.elements.map(isFree)).toEqual([true, false])
    expect(open.find((e) => e.id === a.id)?.locked).toBe(true)
  })
  it('sobrevivem ao arquivo, e arquivos antigos ganham uma camada', () => {
    const p = page([b, a, link], layers([{ hidden: true }, { locked: true }])), again = parseDoc(serialize([p])).pages[0]
    expect(again.layers).toEqual(p.layers)
    expect(JSON.stringify(again.elements)).toBe(JSON.stringify(p.elements.map((e, i) => again.elements[i] && { ...again.elements[i], id: e.id })))
    const old = parseDoc('{"app":"prancheta","version":1,"pages":[{"elements":[{"type":"shape","kind":"rect"}]}]}').pages[0]
    expect([old.layers?.length, old.elements[0].layer]).toEqual([1, old.layers![0].id])
    expect(parseDoc('{"app":"prancheta","version":3,"pages":[{"layers":[null,{"id":"x"},{"id":"x"},7],"elements":[]}]}').pages[0].layers).toEqual([{ id: 'x', name: 'Camada 2' }])
  })
})

describe('fontes de fora', () => {
  it('aceitam nomes comuns e recusam os que escapariam do CSS ou do SVG', () => {
    for (const ok of ['mao', 'codigo', 'f:SegoeUI-Black', 'f:Minha Fonte', 'f:源ノ角ゴシック']) expect(isFont(ok)).toBe(true)
    for (const bad of ['constructor', 'Arial', 'f:', 'f:a"b', 'f:a;}b', 'f:<x>', 'f:a\\b', 7]) expect(isFont(bad)).toBe(false)
  })
  it('usam o nome da família quando conhecida', () => {
    expect(fontInfo('f:Nova-Bold').nome).toBe('Nova-Bold')
    knowFonts([{ ps: 'Nova-Bold', family: 'Nova', style: 'Bold' }])
    expect(fontInfo('f:Nova-Bold')).toMatchObject({ nome: 'Nova Bold', css: '"f:Nova-Bold", "Nova", Barlow, sans-serif' })
    expect(toSvg([{ ...makeShape('rect', 0, 0), text: 'x', font: 'f:Nova-Bold' }]).svg).toContain('&quot;f:Nova-Bold&quot;')
  })
  it('têm nome e permissão lidos do arquivo', () => {
    const ttf = new Uint8Array(readFileSync('src/assets/bitsumishi/BITSUMIS.TTF'))
    expect(fontMeta(ttf)).toEqual({ ps: 'Bitsumishi', family: 'Bitsumishi', style: 'Regular', embeddable: false })
    expect(fontMeta(ttf.slice(0, 400))).toBeNull()
    expect([fontKind(new TextEncoder().encode('nada')), fontMeta(new Uint8Array(2))]).toEqual([null, null])
  })
  it('novas páginas nascem com uma camada', () => expect(newPage('A').layers).toHaveLength(1))
})
