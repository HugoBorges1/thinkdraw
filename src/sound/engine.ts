import { prefs } from '../state/prefs'
import type { Choice, EventId, Tuning } from './events'
import { useMine } from './mine'
import { render, renderOpening, type OpeningId, type SoundId } from './synth'

/** Quantas tomadas de cada som ficam prontas, para dois toques seguidos não soarem copiados. */
const TAKES = 4
/** Intervalo mínimo entre dois sons iguais, em ms: arrastar e digitar rápido não viram metralhadora. */
const GAP: Partial<Record<EventId, number>> = { encaixe: 70, riscar: 62, digitar: 28 }
/** Ninguém precisa ouvir mais que os primeiros segundos de um arquivo trazido por engano. */
const LONGEST = 4

let ctx: AudioContext | null = null, out: GainNode | null = null, sleep = 0, voices = 0
const buffers = new Map<string, AudioBuffer>(), last = new Map<string, number>()

function wake(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    // Vários sons juntos não podem estourar.
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -8; limit.ratio.value = 12; limit.attack.value = 0.001; limit.release.value = 0.08; limit.knee.value = 4
    out = ctx.createGain()
    out.connect(limit).connect(ctx.destination)
  }
  clearTimeout(sleep)
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}
/** Com a janela em segundo plano, a placa de som fica livre. */
export function rest() { clearTimeout(sleep); sleep = window.setTimeout(() => { if (voices <= 0) void ctx?.suspend() }, 3000) }
export function stir() { if (ctx) wake() }

function synth(c: AudioContext, id: SoundId, tail: number, take: number): AudioBuffer {
  const t = Math.round(tail * 20) / 20, key = `${id}|${t}|${take}`
  let b = buffers.get(key)
  if (!b) {
    const x = render(id, c.sampleRate, t, take)
    b = c.createBuffer(1, x.length, c.sampleRate)
    b.copyToChannel(x, 0)
    // Arrastar o controle de duração cria muitas versões: as antigas saem.
    if (buffers.size > 240) buffers.delete(buffers.keys().next().value!)
    buffers.set(key, b)
  }
  return b
}
async function mine(c: AudioContext, id: string): Promise<AudioBuffer | null> {
  const key = `meu:${id}`, have = buffers.get(key)
  if (have) return have
  const s = useMine.getState().list.find((x) => x.id === id)
  if (!s) return null
  try { const b = await c.decodeAudioData(s.data.slice(0)); buffers.set(key, b); return b } catch { return null }
}

/** Toca um som com os ajustes dados. `loud` é o volume geral. */
export async function play(t: Tuning, loud = prefs().sound.volume) {
  if (t.sound === 'nenhum' || t.volume <= 0 || loud <= 0) return
  const c = wake(), own = t.sound.startsWith('meu:'), b = own ? await mine(c, t.sound.slice(4)) : synth(c, t.sound as SoundId, t.tail, Math.floor(Math.random() * TAKES))
  if (!b || voices > 14) return
  const src = c.createBufferSource(), gain = c.createGain(), now = c.currentTime
  src.buffer = b
  src.playbackRate.value = t.pitch * (own ? 1 : 1 + (Math.random() - 0.5) * 0.03)
  gain.gain.value = t.volume * loud
  if (own && t.tail < 1) gain.gain.setTargetAtTime(0, now, Math.max(0.01, b.duration * t.tail * 0.5))
  let head: AudioNode = src
  if (t.bright) { const f = c.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 2600; f.gain.value = t.bright; head = head.connect(f) }
  head.connect(gain).connect(out!)
  voices++
  src.onended = () => { voices--; src.disconnect(); gain.disconnect() }
  src.start(now, 0, LONGEST)
}

/** Som de uma interação, conforme as configurações. */
export function som(event: EventId) {
  const s = prefs().sound
  if (!s.on || typeof AudioContext === 'undefined') return
  const now = performance.now()
  if (now - (last.get(event) ?? -1e9) < (GAP[event] ?? 22)) return
  last.set(event, now)
  void play(s.events[event])
}
export const isSilent = (c: Choice) => c === 'nenhum'

let jingle: { src: AudioBufferSourceNode; gain: GainNode } | null = null
/** Para a música de abertura com uma descida curta, sem estalo. */
export function hush() {
  if (!jingle || !ctx) return
  const { src, gain } = jingle
  jingle = null
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
  src.stop(ctx.currentTime + 0.5)
}
function opening(c: AudioContext, id: OpeningId): AudioBuffer {
  const key = `abertura:${id}`
  let b = buffers.get(key)
  if (!b) { const ch = renderOpening(id, c.sampleRate); b = c.createBuffer(2, ch[0].length, c.sampleRate); ch.forEach((x, i) => b!.copyToChannel(x, i)); buffers.set(key, b) }
  return b
}
/** Calcula a música antes da hora, para ela e a cena de abertura começarem juntas. */
export const prepareOpening = (id: OpeningId) => { opening(wake(), id) }
export function playOpening(id: OpeningId, volume = prefs().sound.openingVolume * prefs().sound.volume) {
  hush()
  if (volume <= 0) return
  const c = wake(), b = opening(c, id)
  const src = c.createBufferSource(), gain = c.createGain()
  src.buffer = b
  gain.gain.value = volume
  src.connect(gain).connect(out!)
  voices++
  src.onended = () => { voices--; if (jingle?.src === src) jingle = null; src.disconnect(); gain.disconnect() }
  src.start()
  jingle = { src, gain }
}
