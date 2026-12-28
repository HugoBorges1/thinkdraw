import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { BoardInfo } from '../electron/api'
import { primsOf, setBoardCards } from '../src/core/display'
import { edgesOf, neighbours, NODE, placeBoards } from '../src/core/graph'
import { clone, makeBoard, makeIcon, makeLink, makeShape, newPage, parseDoc, parseElement, serialize } from '../src/core/model'
import { Scene } from '../src/core/scene'
import { iconUri, toSvg } from '../src/core/svg'
import { addAccents, readFont, setTitleFont, textPath, writeFont } from '../src/core/ttf'
import type { ShapeEl } from '../src/core/types'

const info = (id: string, links: string[] = []): BoardInfo => ({ id, name: id, file: `${id}.thinkdraw`, folder: '', created: 0, modified: 0, pages: 1, items: 0, text: '', links })
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M0 0h24v24H0z"/></svg>'

describe('conexões entre boards', () => {
  const boards = [info('board-a', ['board-b', 'sumiu-1']), info('board-b'), info('board-c')], rel = [{ id: 'r1', a: 'board-c', b: 'board-b', text: 'usa' }]
  it('juntam portais e ligações do mapa, sem boards ausentes', () => {
    expect(edgesOf(boards, rel).map((e) => [e.a, e.b, e.made])).toEqual([['board-a', 'board-b', false], ['board-c', 'board-b', true]])
  })
  it('são vistas dos dois lados', () => {
    const n = neighbours('board-b', boards, rel)
    expect([n.to.length, n.from.map((b) => b.id), n.made.map((m) => m.board.id)]).toEqual([0, ['board-a'], ['board-c']])
  })
  it('cada board ganha um lugar só dele, e os já posicionados não saem do lugar', () => {
    const many = Array.from({ length: 30 }, (_, i) => info(`board-${i}`, i % 3 ? [`board-${i - 1}`] : [])), at = placeBoards(many, edgesOf(many, []), { 'board-4': { x: 7, y: 9 } })
    expect(at['board-4']).toEqual({ x: 7, y: 9 })
    const ps = many.map((b) => at[b.id])
    ps.forEach((p, i) => ps.slice(i + 1).forEach((q) => expect(Math.abs(p.x - q.x) >= NODE.w || Math.abs(p.y - q.y) >= NODE.h).toBe(true)))
  })
})

describe('portais e ícones', () => {
  it('são salvos e abertos sem perder nada', () => {
    const els = [makeBoard('board-1', 'Outro', { x: 0, y: 0 }), makeIcon(ICON, { x: 300, y: 0 }, { w: 24, h: 24 }, { text: 'Fila', credit: { set: 'MDI', author: 'P', license: 'Apache 2.0', url: 'https://x' } }), { ...makeShape('rect', 0, 0), goto: 'board-2' }]
    const page = newPage('A', els), doc = parseDoc(serialize([page], 'meu-board'))
    expect(doc.id).toBe('meu-board')
    expect(doc.pages[0].elements).toEqual(JSON.parse(JSON.stringify(page.elements)))
  })
  it('recusam conteúdo perigoso ou inválido', () => {
    expect(parseElement({ type: 'icon', src: 'https://x.test/a.svg' })).toBeNull()
    expect(parseElement({ type: 'icon', src: 'data:text/html;base64,AAAA' })).toBeNull()
    expect(parseElement({ type: 'board', board: '../../x' })).toBeNull()
    expect((parseElement({ type: 'shape', kind: 'rect', goto: '"><script>' }) as ShapeEl).goto).toBeUndefined()
  })
  it('a cor do traço entra no ícone', () => {
    expect(decodeURIComponent(iconUri(ICON, '#ff0000'))).toContain('fill="#ff0000"')
    expect(toSvg([makeIcon(ICON, { x: 0, y: 0 }, { w: 24, h: 24 })]).svg).toContain('data:image/svg+xml')
  })
  it('o portal acompanha o nome do outro board', () => {
    const e = makeBoard('board-1', 'Nome antigo', { x: 0, y: 0 }), text = () => primsOf(e, Scene.of([e])).flatMap((p) => (p.k === 'text' ? p.lines.map((l) => l.t) : [])).join('|')
    setBoardCards([])
    expect(text()).toBe('Board não encontrado|Nome antigo')
    setBoardCards([['board-1', { name: 'Nome novo', thumb: '' }]])
    expect(text()).toBe('Nome novo')
  })
  it('conectores encostam em ícones, e cópias mantêm o destino', () => {
    const a = makeIcon(ICON, { x: 0, y: 0 }, { w: 24, h: 24 }, { goto: 'board-9' }), b = makeShape('rect', 300, -40), l = makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id })
    expect(Scene.of([a, b, l]).link(l).a.x).toBeCloseTo(a.x + a.w + 5)
    expect(clone([a])[0].goto).toBe('board-9')
  })
})

describe('fonte de título', () => {
  const b = readFileSync('src/assets/bitsumishi/BITSUMIS.TTF'), raw = readFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), full = addAccents(raw)
  it('ganha os acentos do português', () => {
    expect(textPath(raw, 'Conexões', 20).missing).toBe(true)
    expect(textPath(full, 'Última edição: você, à, às, Ícones, Ü “aspas” – … ÁÀÂÃÉÊÍÓÔÕÚÇ', 20).missing).toBe(false)
  })
  it('sobrevive a ser escrita e lida de novo', () => {
    const again = readFont(writeFont(full, 'Bitsumishi'))
    expect(again.glyphs.size).toBe(full.glyphs.size)
    expect(textPath(again, 'Conexões', 40).d).toBe(textPath({ ...full, em: again.em }, 'Conexões', 40).d)
  })
  it('sai como contorno no SVG', () => {
    setTitleFont(full)
    const svg = toSvg([{ ...makeShape('rect', 0, 0), text: 'Ação', font: 'titulo' }]).svg
    expect(svg).toContain('aria-label="Ação"')
    expect(svg).not.toContain('Bitsumishi')
  })
})
