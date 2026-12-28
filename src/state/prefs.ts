import { create } from 'zustand'
import { langFor, localized, setLang, type Lang } from '../i18n'
import type { Finish } from '../core/types'
import type { Vision } from '../core/vision'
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
  /** Trocas de atalho feitas pelo usuário, por ação. */
  keys: Record<string, string[]>
  /** Nome embaixo de cada ícone da barra lateral. */
  names: boolean
  /** Dica do que fazer agora, no rodapé. */
  hints: boolean
  /** Fonte da interface: uma das nossas ou `pc:` e o nome de uma família instalada. */
  face: string
  /** Mais espaço entre letras e palavras. */
  airy: boolean
  contrast: 'normal' | 'alto'
  vision: Vision
  /** Inicial do nome dentro de cada cor. */
  initials: boolean
  /** Tamanho de tudo na interface. */
  zoom: number
  tour: 'novo' | 'visto'
  lang: Lang | 'sistema'
}
export const ZOOMS = [0.85, 1, 1.15, 1.3, 1.5]
/** No Linux, a fonte do sistema muda de uma distribuição para outra: o navegador sabe qual é. */
const LINUX = typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent)
export const FACES: Record<string, { nome: string; css: string; sobre: string }> = {
  titan: { nome: 'Titan Stele', css: 'Interface, Barlow', sobre: 'A do app' },
  barlow: { nome: 'Barlow', css: 'Barlow', sobre: 'Simples e estreita' },
  atkinson: { nome: 'Atkinson Hyperlegible', css: '"Atkinson Hyperlegible"', sobre: 'Feita para baixa visão' },
  dislexia: { nome: 'OpenDyslexic', css: 'OpenDyslexic', sobre: 'Base pesada, para dislexia' },
  // A chave é a de quando só havia Windows: mudá-la apagaria a escolha de quem já usa.
  windows: LINUX ? { nome: 'Fonte do sistema', css: 'system-ui', sobre: 'A do seu Linux' } : { nome: 'Segoe UI', css: '"Segoe UI Variable Text", "Segoe UI"', sobre: 'A do Windows' },
}
localized(Object.values(FACES), 'nome', 'sobre')
const KEY = 'prancheta.ajustes'
export const DEFAULTS: Prefs = { theme: 'sistema', motion: 'sistema', glass: true, mist: true, splash: true, grid: true, snap: true, wheel: 'mover', finish: 'caneta', sound: DEFAULT_SOUND, keys: {}, names: true, hints: true, face: 'titan', airy: false, contrast: 'normal', vision: 'comum', initials: false, zoom: 1, tour: 'novo', lang: 'sistema' }

const one = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d)
const yes = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
function readKeys(v: unknown): Record<string, string[]> {
  if (typeof v !== 'object' || !v || Array.isArray(v)) return {}
  return Object.fromEntries(Object.entries(v).filter(([id, l]) => /^[\w-]{2,40}$/.test(id) && Array.isArray(l)).map(([id, l]) => [id, (l as unknown[]).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 30).slice(0, 6)]))
}
/** Aproveita o que for válido e completa o resto com o padrão. */
export function readPrefs(raw: unknown): Prefs {
  const v = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>, D = DEFAULTS
  return {
    theme: one(v.theme, ['perola', 'noite', 'sistema'], D.theme), motion: one(v.motion, ['completas', 'reduzidas', 'sistema'], D.motion),
    glass: yes(v.glass, D.glass), mist: yes(v.mist, D.mist), splash: yes(v.splash, D.splash), grid: yes(v.grid, D.grid), snap: yes(v.snap, D.snap),
    wheel: one(v.wheel, ['mover', 'zoom'], D.wheel), finish: one(v.finish, ['rascunho', 'caneta', 'tecnico'], D.finish), sound: readSound(v.sound),
    keys: readKeys(v.keys), names: yes(v.names, D.names), hints: yes(v.hints, D.hints), airy: yes(v.airy, D.airy), initials: yes(v.initials, D.initials),
    face: typeof v.face === 'string' && (Object.hasOwn(FACES, v.face) || /^pc:[^"\\<>{};\x00-\x1f]{1,100}$/.test(v.face)) ? v.face : D.face,
    contrast: one(v.contrast, ['normal', 'alto'], D.contrast), vision: one(v.vision, ['comum', 'protanopia', 'deuteranopia', 'tritanopia', 'cinza'], D.vision),
    zoom: ZOOMS.includes(v.zoom as number) ? (v.zoom as number) : D.zoom, tour: one(v.tour, ['novo', 'visto'], D.tour), lang: one(v.lang, ['pt', 'en', 'sistema'], D.lang),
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
export const langNow = (l = prefs().lang) => (l === 'sistema' ? langFor(typeof navigator === 'undefined' ? '' : navigator.language) : l)
setLang(langNow())
export function setPrefs(p: Partial<Prefs>) {
  // Antes do aviso de mudança: quem redesenhar por causa dele já encontra o idioma novo.
  if (p.lang) setLang(langNow(p.lang))
  usePrefs.setState(p)
  localStorage.setItem(KEY, JSON.stringify(prefs()))
}
export const setSound = (p: Partial<SoundPrefs>) => setPrefs({ sound: { ...prefs().sound, ...p } })

const media = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches
/** Movimento reduzido, por escolha aqui ou no sistema. */
export const calm = () => { const m = prefs().motion; return m === 'reduzidas' || (m === 'sistema' && media('(prefers-reduced-motion: reduce)')) }
export const themeNow = (): 'perola' | 'noite' => { const t = prefs().theme; return t === 'sistema' ? (media('(prefers-color-scheme: dark)') ? 'noite' : 'perola') : t }
/** Letras na interface: as fixas do app e as que a pessoa escreve. A Titan Stele só pode ser usada nas fixas. */
export function faceCss(face = prefs().face): { ui: string; own: string } {
  const css = face.startsWith('pc:') ? `"${face.slice(3)}"` : FACES[face].css
  const rest = '"Segoe UI", system-ui, sans-serif'
  return { ui: `${css}, ${rest}`, own: `${face === 'titan' ? 'Barlow' : css}, ${rest}` }
}
export const solid = () => !prefs().glass || prefs().contrast === 'alto' || media('(prefers-reduced-transparency: reduce)')
