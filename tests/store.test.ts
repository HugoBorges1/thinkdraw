import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { makeShape, newPage } from '../src/core/model'

beforeAll(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} }))
const S = await import('../src/state/store')
const at = (x: number, w: number) => ({ ...makeShape('rect', x, 0), w, h: 40 })
const xs = () => S.elements().map((e) => e.x)
const load = (...list: ReturnType<typeof at>[]) => { S.loadPages([newPage('Página 1', list)], S.blankDoc()); S.select(list.map((e) => e.id)) }

beforeEach(() => load(at(0, 40), at(0, 80), at(300, 40)))

it('distribui mesmo quando dois elementos começam no mesmo ponto', () => {
  S.distribute('x')
  // Sobram 340 - 160 = 180 de espaço, em dois vãos iguais.
  expect(xs()).toEqual([0, 130, 300])
  S.undo()
  expect(xs()).toEqual([0, 0, 300])
})
it('as setas do teclado não movem o que está bloqueado', () => {
  S.select([S.elements()[1].id])
  S.toggleLock()
  S.select(S.elements().map((e) => e.id))
  S.translateSelection(10, 0)
  expect(xs()).toEqual([10, 0, 310])
})
it('move milhares de elementos sem travar', () => {
  load(...Array.from({ length: 4000 }, (_, i) => at(i * 50, 40)))
  const t = performance.now()
  S.translateSelection(1, 0)
  S.align('top')
  expect(performance.now() - t).toBeLessThan(1500)
  expect(xs()[3999]).toBe(3999 * 50 + 1)
})
