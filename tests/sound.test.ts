import { describe, expect, it } from 'vitest'
import { DEFAULTS, readPrefs } from '../src/state/prefs'
import { DEFAULT_SOUND, EVENT_IDS, kitEvents, KITS, readSound, type KitId } from '../src/sound/events'
import { isSound, OPENINGS, RECIPES, render, renderOpening, type OpeningId, type SoundId } from '../src/sound/synth'

const RATE = 48000, ids = Object.keys(RECIPES) as SoundId[]
const peak = (x: Float32Array) => x.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
/** Em ms, até onde o som ainda passa de 1% do pico. */
const length = (x: Float32Array) => { const p = peak(x) * 0.01; let e = x.length - 1; while (e > 0 && Math.abs(x[e]) < p) e--; return (e / RATE) * 1000 }
/** Quantas vezes o sinal cruza o zero por segundo: mede o brilho. */
const shine = (x: Float32Array) => { const n = Math.round(RATE * 0.02); let c = 0; for (let i = 1; i < n; i++) if (x[i] * x[i - 1] < 0) c++; return c / 0.02 / 2 }

describe('sons', () => {
  it.each(ids)('%s sai limpo: sem estouro, sem valor inválido e terminando em silêncio', (id) => {
    for (const rate of [44100, 48000, 96000]) for (const tail of [0.3, 1, 2]) {
      const x = render(id, rate, tail)
      expect(x.every(Number.isFinite)).toBe(true)
      expect(peak(x)).toBeLessThanOrEqual(0.9)
      expect(peak(x)).toBeGreaterThan(0.12)
      expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3)
    }
  })
  it('cliques são curtos e brilhantes; o thock é mais grave', () => {
    for (const id of ['mouse', 'mouseSeco', 'roda'] as const) { expect(length(render(id, RATE))).toBeLessThan(90); expect(shine(render(id, RATE))).toBeGreaterThan(2000) }
    expect(shine(render('creme', RATE))).toBeLessThan(shine(render('azul', RATE)))
  })
  it('duas tomadas nunca são idênticas, mas cada uma é repetível', () => {
    expect(render('azul', RATE, 1, 0)).toEqual(render('azul', RATE, 1, 0))
    expect(render('azul', RATE, 1, 0)).not.toEqual(render('azul', RATE, 1, 1))
  })
  it('a duração alonga e encurta', () => { expect(length(render('trinco', RATE, 2))).toBeGreaterThan(length(render('trinco', RATE, 0.3)) * 1.3) })
  it.each(Object.keys(OPENINGS) as OpeningId[])('a abertura %s é curta, estéreo e termina apagando', (id) => {
    const [l, r] = renderOpening(id, RATE)
    expect(l.length / RATE).toBeLessThan(5)
    expect(l.length).toBe(r.length)
    expect([...l].every(Number.isFinite)).toBe(true)
    expect(peak(l)).toBeLessThanOrEqual(0.9)
    expect(l.some((v, i) => Math.abs(v - r[i]) > 0.01)).toBe(true)
    expect(peak(l.subarray(l.length - 400))).toBeLessThan(0.01)
  })
})

describe('preferências de som', () => {
  it('todo conjunto cobre todas as interações com sons que existem', () => {
    for (const k of Object.keys(KITS) as KitId[]) for (const id of EVENT_IDS) { const t = kitEvents(k)[id]; expect(t.sound === 'nenhum' || isSound(t.sound)).toBe(true); expect(t.volume).toBeGreaterThan(0) }
  })
  it('o que se repete muito é mais baixo que um clique', () => {
    const e = DEFAULT_SOUND.events
    for (const id of ['digitar', 'encaixe', 'riscar', 'selecionar'] as const) expect(e[id].volume).toBeLessThan(e.botao.volume)
  })
  it('valores estragados voltam ao padrão ou ao limite', () => {
    const s = readSound({ on: 'sim', volume: 9, opening: 'x', kit: 'constructor', events: { botao: { sound: 'constructor', volume: -3, pitch: 99, tail: NaN }, criar: { sound: 'meu:abcd1234' }, menu: null } })
    expect([s.on, s.volume, s.opening, s.kit]).toEqual([true, 1, 'ideia', 'crocante'])
    expect(s.events.botao).toMatchObject({ sound: 'mouse', volume: 0, pitch: 2, tail: 1 })
    expect(s.events.criar.sound).toBe('meu:abcd1234')
    expect(s.events.menu).toEqual(DEFAULT_SOUND.events.menu)
    expect(readPrefs('lixo')).toEqual(DEFAULTS)
    expect(readPrefs(JSON.parse(JSON.stringify(DEFAULTS)))).toEqual(DEFAULTS)
  })
})
