import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TONES } from '../src/core/palette'
import { VISIONS, type Vision } from '../src/core/vision'

beforeAll(() => { const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }) })

// Simulação de Machado (2009) em RGB linear, a mesma usada para buscar as paletas.
const SIM: Partial<Record<Vision, number[][]>> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
const lin = (h: string) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const lab = ([r, g, b]: number[]) => { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s] }
const seen = (h: string, v: Vision) => { const c = lin(h), m = SIM[v]; return lab(m ? m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2]))) : c) }
const closest = (colors: string[], v: Vision) => { let w = Infinity; colors.forEach((a, i) => colors.slice(i + 1).forEach((b) => { const x = seen(a, v), y = seen(b, v); w = Math.min(w, 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])) })); return w }
const lum = (h: string) => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

describe('paletas para daltonismo', () => {
  it.each(['protanopia', 'deuteranopia', 'tritanopia'] as const)('%s: traços se distinguem bem mais que na paleta comum', (v) => {
    for (const theme of ['perola', 'noite'] as const) {
      const now = closest(Object.values(TONES).map((t) => t[theme][0]), v), safe = closest(Object.values(VISIONS[v]![theme]).map((t) => t[0]), v)
      expect(safe).toBeGreaterThan(9)
      expect(safe).toBeGreaterThan(now * 3)
    }
  })
  it('toda paleta tem as mesmas cores, com contraste sobre o papel', () => {
    for (const p of Object.values(VISIONS)) for (const [theme, paper] of [['perola', '#f3f3f6'], ['noite', '#191b21']] as const) {
      expect(Object.keys(p[theme]).sort()).toEqual(Object.keys(TONES).sort())
      for (const [ink, fill] of Object.values(p[theme])) { expect(contrast(ink, paper)).toBeGreaterThan(2.9); expect(contrast(p[theme].tinta[0], fill)).toBeGreaterThan(4) }
    }
  })
})

describe('atalhos', async () => {
  const K = await import('../src/keys'), { prefs, readPrefs } = await import('../src/state/prefs')
  const press = (key: string, code = '', o: Partial<KeyboardEvent> = {}) => K.comboOf({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, getModifierState: () => false, ...o } as KeyboardEvent)
  K.registerKeys([{ id: 'copiar', nome: 'Copiar', keys: ['Ctrl+C'] }, { id: 'refazer', nome: 'Refazer', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'] }, { id: 'nada', nome: 'Nada' }])
  afterEach(() => K.resetKeys())
  it('leem o teclado como ele é', () => {
    expect([press('c', 'KeyC', { ctrlKey: true }), press('!', 'Digit1', { shiftKey: true }), press('ç', 'Semicolon'), press('F5', 'F5')]).toEqual(['Ctrl+C', 'Shift+1', 'Ç', 'F5'])
    expect([press('Control', 'ControlLeft', { ctrlKey: true }), press('€', 'KeyE', { ctrlKey: true, altKey: true, getModifierState: () => true })]).toEqual([null, null])
  })
  it('trocar tira a tecla da ação antiga, e voltar devolve', () => {
    K.assign('nada', 'Ctrl+C', null)
    expect([K.actionOf('Ctrl+C'), K.keysOf('copiar'), K.keyOf('nada')]).toEqual(['nada', [], 'Ctrl+C'])
    K.resetKeys('copiar')
    expect([K.actionOf('Ctrl+C'), K.keysOf('nada')]).toEqual(['copiar', []])
  })
  it('troca só a tecla escolhida e não repete', () => {
    K.assign('refazer', 'F9', 1)
    expect(K.keysOf('refazer')).toEqual(['Ctrl+Y', 'F9'])
    K.assign('refazer', 'F9', 0)
    expect(K.keysOf('refazer')).toEqual(['F9'])
    K.unassign('refazer', 'F9')
    expect([K.keysOf('refazer'), K.isCustom('refazer')]).toEqual([[], true])
  })
  it('guardam a troca de qualquer ação, inclusive as que têm número no nome', () => {
    const keys = { 'zoom-100': ['F7'], copiar: ['F8'] }
    expect(readPrefs({ keys }).keys).toEqual(keys)
  })
  it('protegem as teclas de função fixa', () => {
    for (const c of ['Escape', 'Shift+Tab', ' ', 'Ctrl+ArrowUp', 'Alt+F4']) expect(K.refusal(c)).toBeTruthy()
    for (const c of ['Q', 'Ctrl+Shift+J', 'F2', 'Enter']) expect(K.refusal(c)).toBeNull()
  })
  it('preferências estragadas não derrubam nada', () => {
    const p = readPrefs({ keys: { copiar: ['X', 3, '', 'y'.repeat(99)], '__proto__': ['Z'], ruim: 'x' }, zoom: 9, face: 'pc:a"b', vision: 'constructor' })
    expect([p.keys, p.zoom, p.face, p.vision]).toEqual([{ copiar: ['X'] }, 1, 'titan', 'comum'])
    expect(prefs().keys).toEqual({})
  })
})
