import { localized } from '../i18n'

/**
 * Todos os sons do ThinkDraw são calculados aqui, sem nenhuma gravação.
 * Um clique é um impacto curtíssimo que faz a carcaça vibrar: somamos ruído (o contato) e senos que
 * se apagam em poucos milissegundos (as ressonâncias do plástico, da mola e da mesa) e saturamos de leve,
 * que é de onde vem a crocância. Uma tecla de verdade são dois ou três desses impactos em sequência.
 */
type Mode = [hz: number, decayMs: number, gain: number]
interface Hit {
  /** Quando acontece, em ms. */
  t: number
  g: number
  modes?: Mode[]
  /** Estalo de contato: ganho, duração e faixa em Hz. */
  noise?: [gain: number, decayMs: number, low: number, high: number]
}
/** Atrito contínuo: grafite no papel, folha virando. `grain` é a aspereza, em Hz. */
interface Rub { t: number; ms: number; g: number; low: number; high: number; grain: number }
export interface Recipe { nome: string; tipo: 'Mouse' | 'Teclado' | 'Papelaria' | 'Mecanismos' | 'Sinais'; ms: number; drive: number; hits: Hit[]; rub?: Rub[] }

const plastic = (k = 1): Mode[] => [[1900 * k, 4, 0.5], [3350 * k, 3, 0.7], [5200 * k, 2, 0.5], [7800 * k, 1.3, 0.3]]
const desk = (k = 1): Mode[] => [[190 * k, 20, 0.34], [430 * k, 12, 0.4], [860 * k, 7, 0.34]]
const spring = (g = 1): Mode[] => [[4100, 16, 0.1 * g], [6350, 13, 0.08 * g], [8900, 9, 0.05 * g]]

export const RECIPES = {
  mouse: { nome: 'Mouse', tipo: 'Mouse', ms: 95, drive: 2.2, hits: [
    { t: 0, g: 1, modes: plastic(1.12), noise: [0.9, 0.9, 2600, 13000] }, { t: 52, g: 0.42, modes: plastic(1.32), noise: [0.6, 0.6, 3600, 14000] }] },
  mouseSeco: { nome: 'Mouse seco', tipo: 'Mouse', ms: 45, drive: 3, hits: [{ t: 0, g: 1, modes: [[2700, 2.6, 0.7], [4600, 2, 0.8], [8200, 1.1, 0.5]], noise: [1.1, 0.6, 3200, 15000] }] },
  mouseMacio: { nome: 'Mouse silencioso', tipo: 'Mouse', ms: 70, drive: 1.3, hits: [{ t: 0, g: 1, modes: [[620, 8, 0.8], [1350, 5, 0.6], [2400, 3, 0.25]], noise: [0.35, 1.4, 700, 5000] }] },
  roda: { nome: 'Rodinha', tipo: 'Mouse', ms: 30, drive: 2, hits: [{ t: 0, g: 1, modes: [[3100, 2, 0.6], [5600, 1.4, 0.5]], noise: [0.6, 0.5, 2500, 12000] }] },
  azul: { nome: 'Switch azul (clicky)', tipo: 'Teclado', ms: 130, drive: 2.4, hits: [
    { t: 0, g: 0.85, modes: [[3700, 4, 0.7], [5900, 3, 0.8], [9100, 1.8, 0.4]], noise: [0.9, 0.7, 4200, 16000] },
    { t: 11, g: 1, modes: [...desk(1.3), ...plastic(0.92)], noise: [1, 1.5, 1500, 12000] }, { t: 78, g: 0.34, modes: [...plastic(1.25), ...spring()], noise: [0.5, 0.7, 3800, 15000] }] },
  marrom: { nome: 'Switch marrom (tátil)', tipo: 'Teclado', ms: 115, drive: 1.9, hits: [
    { t: 0, g: 0.35, modes: [[1500, 4, 0.7], [2900, 3, 0.5]], noise: [0.4, 1, 1500, 8000] }, { t: 9, g: 1, modes: [...desk(1.1), ...plastic(0.76)], noise: [0.9, 1.7, 1000, 9500] }, { t: 74, g: 0.26, modes: plastic(1.05), noise: [0.3, 0.8, 2200, 11000] }] },
  vermelho: { nome: 'Switch vermelho (linear)', tipo: 'Teclado', ms: 100, drive: 1.6, hits: [{ t: 0, g: 1, modes: [...desk(1), [1450, 5, 0.45], [2650, 3, 0.4], [4300, 2, 0.2]], noise: [0.75, 1.6, 800, 8000] }, { t: 68, g: 0.2, modes: plastic(0.95) }] },
  creme: { nome: 'Teclado thock', tipo: 'Teclado', ms: 125, drive: 1.7, hits: [{ t: 0, g: 1, modes: [[158, 28, 0.6], [330, 20, 0.62], [590, 12, 0.5], [1180, 6, 0.4], [2300, 3, 0.2]], noise: [0.6, 1.8, 500, 5200] }, { t: 82, g: 0.16, modes: [[520, 9, 0.6], [1700, 4, 0.3]] }] },
  espaco: { nome: 'Barra de espaço', tipo: 'Teclado', ms: 170, drive: 1.9, hits: [
    { t: 0, g: 1, modes: [[132, 30, 0.55], [276, 22, 0.55], [640, 11, 0.5], [1900, 5, 0.42]], noise: [0.9, 2.2, 700, 8500] }, { t: 7, g: 0.4, modes: plastic(0.8), noise: [0.4, 1.2, 1800, 9000] }, { t: 17, g: 0.22, modes: spring(3) }, { t: 98, g: 0.28, modes: [[330, 14, 0.7], [1400, 5, 0.4]], noise: [0.2, 1.5, 900, 7000] }] },
  maquina: { nome: 'Máquina de escrever', tipo: 'Teclado', ms: 190, drive: 2.8, hits: [
    { t: 0, g: 0.4, modes: plastic(0.75), noise: [0.5, 1, 1400, 9000] }, { t: 24, g: 1, modes: [[230, 22, 0.7], [980, 12, 0.6], [2350, 9, 0.6], [4700, 7, 0.4]], noise: [1, 2, 1000, 12000] }, { t: 66, g: 0.3, modes: [...spring(4), [1250, 8, 0.4]] }] },
  interruptor: { nome: 'Interruptor de luz', tipo: 'Mecanismos', ms: 120, drive: 2.3, hits: [{ t: 0, g: 0.3, modes: [[1100, 4, 0.6]], noise: [0.3, 1.5, 800, 6000] }, { t: 14, g: 1, modes: [[310, 20, 0.7], [890, 11, 0.8], [2250, 6, 0.7], [4300, 3, 0.4]], noise: [0.8, 1.2, 1200, 11000] }] },
  interruptorVolta: { nome: 'Interruptor voltando', tipo: 'Mecanismos', ms: 110, drive: 2.1, hits: [{ t: 0, g: 1, modes: [[245, 22, 0.8], [690, 12, 0.8], [1750, 6, 0.6], [3300, 3, 0.3]], noise: [0.7, 1.4, 800, 8500] }] },
  trinco: { nome: 'Trinco', tipo: 'Mecanismos', ms: 150, drive: 2.2, hits: [{ t: 0, g: 0.55, modes: [[1650, 7, 0.6], [3900, 5, 0.5]], noise: [0.5, 1, 2000, 11000] }, { t: 38, g: 1, modes: [[420, 18, 0.7], [1300, 10, 0.7], [2900, 7, 0.5], [6100, 4, 0.3]], noise: [0.8, 1.3, 1300, 12000] }] },
  catraca: { nome: 'Catraca', tipo: 'Mecanismos', ms: 150, drive: 2.3, hits: [0, 24, 46, 66, 84].map((t, i) => ({ t, g: 0.55 + i * 0.11, modes: plastic(0.9 + i * 0.07), noise: [0.5, 0.6, 2600, 12000] as [number, number, number, number] })) },
  encaixe: { nome: 'Encaixe', tipo: 'Mecanismos', ms: 60, drive: 2, hits: [{ t: 0, g: 0.5, modes: [[2300, 3, 0.7], [5100, 2, 0.5]], noise: [0.5, 0.5, 2800, 12000] }, { t: 13, g: 1, modes: [[760, 8, 0.6], [1900, 5, 0.7], [3600, 3, 0.4]], noise: [0.4, 0.8, 1500, 9000] }] },
  caneta: { nome: 'Caneta retrátil', tipo: 'Papelaria', ms: 150, drive: 2.4, hits: [{ t: 0, g: 0.8, modes: [[2150, 6, 0.6], [4450, 4, 0.7], [7300, 2.4, 0.4]], noise: [0.7, 0.8, 2600, 13000] }, { t: 58, g: 1, modes: [[1550, 7, 0.6], [3300, 5, 0.7], [6200, 3, 0.4], ...spring(3)], noise: [0.7, 0.8, 2200, 12000] }] },
  lapis: { nome: 'Grafite no papel', tipo: 'Papelaria', ms: 110, drive: 1.2, hits: [], rub: [{ t: 0, ms: 105, g: 1, low: 1700, high: 4600, grain: 420 }] },
  papel: { nome: 'Folha de papel', tipo: 'Papelaria', ms: 260, drive: 1.3, hits: [{ t: 178, g: 0.35, modes: [[340, 12, 0.6], [900, 7, 0.4]], noise: [0.6, 5, 900, 7000] }], rub: [{ t: 0, ms: 230, g: 0.8, low: 1000, high: 5200, grain: 130 }] },
  borracha: { nome: 'Borracha', tipo: 'Papelaria', ms: 190, drive: 1.2, hits: [], rub: [{ t: 0, ms: 80, g: 0.9, low: 500, high: 2600, grain: 90 }, { t: 92, ms: 90, g: 1, low: 420, high: 2200, grain: 80 }] },
  carimbo: { nome: 'Carimbo', tipo: 'Papelaria', ms: 210, drive: 2, hits: [{ t: 0, g: 0.3, modes: plastic(0.6), noise: [0.3, 1.2, 1200, 8000] }, { t: 30, g: 1, modes: [[96, 46, 1], [205, 30, 0.8], [470, 14, 0.5], [1500, 5, 0.25]], noise: [0.7, 4, 200, 4200] }] },
  grampeador: { nome: 'Grampeador', tipo: 'Papelaria', ms: 200, drive: 2.7, hits: [{ t: 0, g: 0.5, modes: [[620, 10, 0.6], [2100, 6, 0.5]], noise: [0.5, 2, 900, 8000] }, { t: 34, g: 1, modes: [[260, 24, 0.7], [1150, 12, 0.6], [3100, 8, 0.6], [6800, 4, 0.4]], noise: [1, 1.6, 1300, 13000] }, { t: 104, g: 0.3, modes: spring(5) }] },
  estalo: { nome: 'Estalo', tipo: 'Sinais', ms: 60, drive: 1.6, hits: [{ t: 0, g: 1, modes: [[980, 9, 0.8], [1960, 5, 0.4], [3400, 2, 0.4]], noise: [0.5, 0.5, 3000, 14000] }] },
  sobe: { nome: 'Duas notas subindo', tipo: 'Sinais', ms: 420, drive: 1.3, hits: [{ t: 0, g: 0.7, modes: [[587, 60, 0.7], [1174, 34, 0.25], [2480, 9, 0.25]], noise: [0.4, 0.6, 3000, 12000] }, { t: 82, g: 0.8, modes: [[880, 90, 0.7], [1760, 46, 0.25], [3710, 10, 0.25]], noise: [0.4, 0.6, 3000, 12000] }] },
  desce: { nome: 'Duas notas descendo', tipo: 'Sinais', ms: 400, drive: 1.3, hits: [{ t: 0, g: 0.8, modes: [[784, 58, 0.7], [1568, 32, 0.25], [3300, 9, 0.2]], noise: [0.4, 0.6, 3000, 12000] }, { t: 82, g: 0.7, modes: [[523, 80, 0.7], [1046, 40, 0.25], [2200, 9, 0.2]], noise: [0.4, 0.6, 2600, 11000] }] },
  sino: { nome: 'Sininho', tipo: 'Sinais', ms: 750, drive: 1.1, hits: [{ t: 0, g: 1, modes: [[1318, 190, 0.6], [2637, 120, 0.25], [3626, 80, 0.2], [7090, 34, 0.1]], noise: [0.35, 0.5, 4000, 15000] }] },
  toctoc: { nome: 'Toc-toc', tipo: 'Sinais', ms: 270, drive: 1.9, hits: [0, 118].map((t, i) => ({ t, g: 1 - i * 0.15, modes: [[165 - i * 14, 40, 1], [348 - i * 26, 24, 0.7], [720, 9, 0.35]] as Mode[], noise: [0.4, 2.4, 250, 3200] as [number, number, number, number] })) },
} satisfies Record<string, Recipe>
export type SoundId = keyof typeof RECIPES
export const isSound = (v: unknown): v is SoundId => typeof v === 'string' && Object.hasOwn(RECIPES, v)

/** Números pseudoaleatórios repetíveis: a mesma variação soa sempre igual. */
function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
}
/** Filtro passa-faixa simples: dois polos de cada lado. */
function band(rate: number, low: number, high: number) {
  const a = Math.exp((-2 * Math.PI * low) / rate), b = 1 - Math.exp((-2 * Math.PI * Math.min(high, rate * 0.45)) / rate)
  let x1 = 0, h1 = 0, h2 = 0, y1 = 0, l1 = 0, l2 = 0
  return (x: number) => { h1 = a * (h1 + x - x1); x1 = x; h2 = a * (h2 + h1 - y1); y1 = h1; l1 += b * (h2 - l1); l2 += b * (l1 - l2); return l2 }
}

/**
 * Calcula um som. `tail` alonga ou encurta as ressonâncias. `take` é a tomada: como num teclado de verdade,
 * dois toques nunca saem idênticos.
 */
export function render(id: SoundId, rate: number, tail = 1, take = 0): Float32Array<ArrayBuffer> {
  const r: Recipe = RECIPES[id], out = new Float32Array(Math.ceil((r.ms * Math.max(1, tail) + 25) * rate / 1000)), rnd = dice(take * 977 + id.length * 31 + id.charCodeAt(0))
  const near = (v: number, by: number) => v * (1 + (rnd() - 0.5) * 2 * by)
  for (const h of r.hits) {
    const at = Math.round((h.t ? near(h.t, 0.06) : 0) * rate / 1000), g = near(h.g, 0.08)
    for (const [hz, ms, gain] of h.modes ?? []) {
      if (hz > rate * 0.45) continue
      const w = (2 * Math.PI * near(hz, 0.012)) / rate, k = Math.exp(-1000 / (ms * tail * rate)), n = Math.min(out.length - at, Math.ceil((ms * tail * 7 * rate) / 1000))
      let e = g * gain
      for (let i = 0; i < n; i++) { out[at + i] += e * Math.sin(w * i); e *= k }
    }
    if (h.noise) {
      const [gain, ms, low, high] = h.noise, f = band(rate, low, high), k = Math.exp(-1000 / (ms * Math.sqrt(tail) * rate)), n = Math.min(out.length - at, Math.ceil((ms * tail * 9 * rate) / 1000))
      let e = g * gain * 2.4
      for (let i = 0; i < n; i++) { out[at + i] += e * f(rnd() * 2 - 1); e *= k }
    }
  }
  for (const u of r.rub ?? []) {
    const at = Math.round((u.t * rate) / 1000), n = Math.min(out.length - at, Math.round((u.ms * tail * rate) / 1000)), f = band(rate, u.low, u.high), step = rate / u.grain
    let a = rnd(), b = rnd()
    for (let i = 0; i < n; i++) {
      if (i % Math.round(step) === 0) { a = b; b = rnd() ** 1.6 }
      const x = (i % step) / step, rise = Math.min(1, i / (rate * 0.006)), fall = Math.min(1, (n - i) / (n * 0.45))
      out[at + i] += u.g * 2 * (0.25 + 0.75 * (a + (b - a) * x)) * rise * fall * f(rnd() * 2 - 1)
    }
  }
  return finish(out, r.drive, rate)
}

const LOUD = 0.17
/** Satura, tira o nível contínuo, iguala o pico e apaga o finzinho para não estalar. */
function finish(x: Float32Array<ArrayBuffer>, drive: number, rate: number, peak = 0.89): Float32Array<ArrayBuffer> {
  let top = 1e-9, last = 0, dc = 0
  for (const v of x) top = Math.max(top, Math.abs(v))
  const norm = Math.tanh(drive), k = Math.exp((-2 * Math.PI * 30) / rate)
  let high = 1e-9
  for (let i = 0; i < x.length; i++) { const y = Math.tanh((x[i] / top) * drive) / norm; dc = k * (dc + y - last); last = y; x[i] = dc; high = Math.max(high, Math.abs(dc)) }
  const fade = Math.min(x.length, Math.round(rate * 0.004))
  for (let i = 0; i < x.length; i++) x[i] *= (peak / high) * Math.min(1, (x.length - 1 - i) / fade)
  // O ouvido mede volume em janelas de uns 50 ms: sons longos com o mesmo pico soariam bem mais altos.
  const win = Math.round(rate * 0.05)
  let loud = 0
  for (let i = 0; i < x.length; i += win >> 1) { let e = 0; for (let j = i; j < Math.min(x.length, i + win); j++) e += x[j] * x[j]; loud = Math.max(loud, Math.sqrt(e / win)) }
  if (loud > LOUD) for (let i = 0; i < x.length; i++) x[i] *= LOUD / loud
  return x
}

// ---- Abertura ------------------------------------------------------------------

export const OPENINGS = {
  ideia: { nome: 'Ideia', sobre: 'Lápis, teclas e uma lâmpada que acende' },
  nevoa: { nome: 'Névoa', sobre: 'Só o piano, devagar' },
  oficina: { nome: 'Oficina', sobre: 'Ritmo feito apenas de cliques e teclas' },
} as const
localized(Object.values(RECIPES) as Recipe[], 'nome')
localized(Object.values(OPENINGS) as { nome: string; sobre: string }[], 'nome', 'sobre')
export type OpeningId = keyof typeof OPENINGS
export const isOpening = (v: unknown): v is OpeningId => typeof v === 'string' && Object.hasOwn(OPENINGS, v)

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Uma musiquinha de abertura, em estéreo. Composta em dó maior com nonas: começa pensativa e termina aberta. */
export function renderOpening(id: OpeningId, rate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const secs = id === 'nevoa' ? 4.6 : id === 'oficina' ? 2.5 : 3.9, n = Math.round(secs * rate), dry = [new Float32Array(n), new Float32Array(n)] as const, wet = new Float32Array(n)
  const rnd = dice(11)
  /** Tecla de feltro: fundamental quente, um toque de lâmina e o ruído do martelo. */
  const key = (t: number, midi: number, vel: number, pan = 0, hold = 1) => {
    const f = note(midi), at = Math.round(t * rate), long = hold * (0.55 + 220 / f), l = Math.cos(((pan + 1) * Math.PI) / 4), r = Math.sin(((pan + 1) * Math.PI) / 4), hammer = band(rate, 500, 3200)
    const parts: [number, number, number][] = [[1, 1, 1], [2.001, 0.34, 0.6], [3.004, 0.13, 0.42], [5.41, 0.07, 0.12]], end = Math.min(n - at, Math.round(long * 5 * rate))
    const put = (i: number, v: number) => { dry[0][at + i] += v * vel * l; dry[1][at + i] += v * vel * r; wet[at + i] += v * vel * 0.5 }
    for (const [m, g, d] of parts) {
      if (f * m >= rate * 0.45) continue
      // Seno e queda por recorrência: a música inteira fica pronta em poucos milissegundos.
      const w = (2 * Math.PI * f * m) / rate, c = 2 * Math.cos(w), k = Math.exp(-1 / (long * d * rate)), stop = Math.min(end, Math.round(long * d * 7 * rate)), attack = 0.004 * rate
      let a = -Math.sin(w), b = 0, e = g
      for (let i = 0; i < stop; i++) { put(i, b * e * Math.min(1, i / attack)); const x = c * b - a; a = b; b = x; e *= k }
    }
    for (let i = 0; i < Math.min(end, rate * 0.03); i++) put(i, 0.5 * hammer(rnd() * 2 - 1) * Math.exp(-i / (0.005 * rate)))
  }
  /** Acorde de fundo, que entra e sai como névoa. */
  const pad = (t: number, len: number, notes: number[], vel: number) => {
    const at = Math.round(t * rate), end = Math.min(n - at, Math.round(len * rate))
    for (const [j, m] of notes.entries()) for (const [c, cents] of [[0, -5], [1, 5]] as const) {
      const w = (2 * Math.PI * note(m + cents / 100)) / rate, k = 2 * Math.cos(w)
      let a = Math.sin(j - w), b = Math.sin(j)
      for (let i = 0; i < end; i++) { const x = i / end, v = b * 4 * x * (1 - x) * vel, y = k * b - a; a = b; b = y; dry[c][at + i] += v; wet[at + i] += v * 0.4 }
    }
  }
  const hit = (t: number, sound: SoundId, vel: number, pan = 0, take = 0) => {
    const s = render(sound, rate, 1, take), at = Math.round(t * rate), l = Math.cos(((pan + 1) * Math.PI) / 4), r = Math.sin(((pan + 1) * Math.PI) / 4)
    for (let i = 0; i < s.length && at + i < n; i++) { dry[0][at + i] += s[i] * vel * l; dry[1][at + i] += s[i] * vel * r; wet[at + i] += s[i] * vel * 0.12 }
  }

  if (id === 'oficina') {
    const beat = 0.125
    const row: [SoundId, number[], number, number][] = [['creme', [0, 4, 8, 11, 14], 0.8, 0], ['azul', [2, 6, 10, 13], 0.5, 0.35], ['mouse', [1, 3, 5, 7, 9, 12], 0.26, -0.45], ['catraca', [15], 0.4, 0.2]]
    for (const [s, steps, v, pan] of row) for (const [i, b] of steps.entries()) hit(b * beat, s, v, pan, i % 4)
    hit(16.5 * beat, 'interruptor', 0.9); key(16.6 * beat, 72, 0.3, 0); key(16.6 * beat, 79, 0.22, 0.3)
  } else {
    const slow = id === 'nevoa', step = slow ? 0.2 : 0.128, from = slow ? 0.05 : 0.3
    // Lá menor com nona, fá maior com sétima e dó maior com nona: a dúvida, a pista e a ideia.
    const line = [69, 71, 76, 79, 72, 76, 81, 84], bass = [45, 41]
    pad(0, secs * 0.62, [57, 64, 67], 0.05)
    line.forEach((m, i) => key(from + i * step, m, 0.2 + (i % 4 === 0 ? 0.07 : 0) + i * 0.006, (i % 4) * 0.28 - 0.42, slow ? 1.3 : 0.8))
    bass.forEach((m, i) => key(from + i * step * 4, m, 0.3, 0, 1.2))
    const last = from + 8 * step + (slow ? 0.12 : 0.05)
    pad(last - 0.05, secs - last, [48, 55, 64, 71], 0.055)
    for (const [i, m] of [48, 64, 71, 74, 79].entries()) key(last + i * (slow ? 0.05 : 0.022), m, i ? 0.24 : 0.36, i * 0.2 - 0.4, 1.7)
    key(last + (slow ? 0.55 : 0.3), 88, 0.16, 0.35, 1.6)
    if (!slow) {
      for (const [i, t] of [0, 0.1, 0.185].entries()) hit(t, 'lapis', 0.34, i * 0.3 - 0.3, i)
      for (let i = 0; i < 8; i++) hit(from + i * step + 0.004, i % 4 === 0 ? 'creme' : i % 2 ? 'mouseSeco' : 'marrom', i % 4 === 0 ? 0.34 : 0.15, i % 2 ? 0.4 : -0.3, i % 4)
      hit(last - 0.02, 'interruptor', 0.6)
    }
  }

  // Uma sala pequena: quatro ecos que se realimentam, com durações que não se alinham.
  for (const [c, spread] of [[0, 0], [1, 23]] as const) for (const base of [1116, 1277, 1422, 1617]) {
    const d = Math.round(((base + spread) * rate) / 44100), buf = new Float32Array(d)
    let low = 0
    for (let i = 0; i < n; i++) { const y = buf[i % d]; low = y * 0.72 + low * 0.28; buf[i % d] = wet[i] + low * 0.8; dry[c][i] += y * 0.085 }
  }
  let top = 1e-9
  for (const ch of dry) for (const v of ch) top = Math.max(top, Math.abs(v))
  const fade = Math.round(rate * 0.5)
  for (const ch of dry) for (let i = 0; i < n; i++) ch[i] = (Math.tanh((ch[i] / top) * 1.25) / Math.tanh(1.25)) * 0.85 * Math.min(1, (n - 1 - i) / fade)
  return [dry[0], dry[1]]
}
