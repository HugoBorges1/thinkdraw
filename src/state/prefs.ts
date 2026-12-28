import { create } from 'zustand'
import type { Finish } from '../core/types'
import { DEFAULT_SOUND, readSound, type SoundPrefs } from '../sound/events'

/** Tudo que a pessoa ajusta em Configurações. Fica neste computador e vale para todos os boards. */
export interface Prefs {
  theme: 'perola' | 'noite' | 'sistema'
  motion: 'completas' | 'reduzidas' | 'sistema'
  /** Painéis translúcidos. */
  glass: boolean
  /** Névoa e lua em movimento na tela inicial. */
  mist: boolean
  /** Lâmpada que se desenha ao abrir. */
  splash: boolean
  grid: boolean
  snap: boolean
  /** O que a rodinha do mouse faz no quadro. */
  wheel: 'mover' | 'zoom'
  /** Acabamento com que cada sessão começa. */
  finish: Finish
  sound: SoundPrefs
}
const KEY = 'prancheta.ajustes'
export const DEFAULTS: Prefs = { theme: 'sistema', motion: 'sistema', glass: true, mist: true, splash: true, grid: true, snap: true, wheel: 'mover', finish: 'caneta', sound: DEFAULT_SOUND }

const one = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d)
const yes = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
/** Aproveita o que for válido e completa o resto com o padrão. */
export function readPrefs(raw: unknown): Prefs {
  const v = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>, D = DEFAULTS
  return {
    theme: one(v.theme, ['perola', 'noite', 'sistema'], D.theme), motion: one(v.motion, ['completas', 'reduzidas', 'sistema'], D.motion),
    glass: yes(v.glass, D.glass), mist: yes(v.mist, D.mist), splash: yes(v.splash, D.splash), grid: yes(v.grid, D.grid), snap: yes(v.snap, D.snap),
    wheel: one(v.wheel, ['mover', 'zoom'], D.wheel), finish: one(v.finish, ['rascunho', 'caneta', 'tecnico'], D.finish), sound: readSound(v.sound),
  }
}

function stored(): Prefs {
  const text = localStorage.getItem(KEY)
  if (text) try { return readPrefs(JSON.parse(text)) } catch { /* estragado: volta ao padrão */ }
  // Versões anteriores guardavam cada ajuste numa chave própria.
  const old = localStorage.getItem('prancheta.tema'), on = (k: string) => localStorage.getItem(k) !== '0'
  return { ...DEFAULTS, theme: old === 'noite' || old === 'planta' ? 'noite' : old ? 'perola' : 'sistema', grid: on('prancheta.malha'), snap: on('prancheta.encaixe') }
}

export const usePrefs = create<Prefs>(() => (typeof localStorage === 'undefined' ? DEFAULTS : stored()))
export const prefs = usePrefs.getState
export function setPrefs(p: Partial<Prefs>) {
  usePrefs.setState(p)
  localStorage.setItem(KEY, JSON.stringify(prefs()))
}
export const setSound = (p: Partial<SoundPrefs>) => setPrefs({ sound: { ...prefs().sound, ...p } })

const media = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches
/** Movimento reduzido, por escolha aqui ou no Windows. */
export const calm = () => { const m = prefs().motion; return m === 'reduzidas' || (m === 'sistema' && media('(prefers-reduced-motion: reduce)')) }
export const themeNow = (): 'perola' | 'noite' => { const t = prefs().theme; return t === 'sistema' ? (media('(prefers-color-scheme: dark)') ? 'noite' : 'perola') : t }
export const solid = () => !prefs().glass || media('(prefers-reduced-transparency: reduce)')
