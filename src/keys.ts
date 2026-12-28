import { prefs, setPrefs } from './state/prefs'
import { tr } from './i18n'

/** Atalhos de fábrica, registrados por `actions.ts`. As trocas do usuário ficam nas preferências. */
interface Entry { id: string; keys: string[] }
let entries: Entry[] = []
let byId = new Map<string, Entry>()
export function registerKeys(list: { id: string; keys?: string[] }[]) {
  entries = list.map((a) => ({ id: a.id, keys: a.keys ?? [] }))
  byId = new Map(entries.map((e) => [e.id, e]))
}

const custom = (id: string) => (Object.hasOwn(prefs().keys, id) ? prefs().keys[id] : undefined)
export const keysOf = (id: string): string[] => custom(id) ?? byId.get(id)?.keys ?? []
/** Tecla principal de uma ação, já legível, ou vazio. É o que aparece em menus, dicas e avisos. */
export const keyOf = (id: string) => keyLabel(keysOf(id)[0] ?? '')
export const isCustom = (id: string) => custom(id) !== undefined

const NAMES: Record<string, string> = { Delete: 'Del', Backspace: 'Backspace', PageUp: 'Page Up', PageDown: 'Page Down', Insert: 'Ins' }
export const keyLabel = (combo: string) => combo.replace(/[^+]+$/, (k) => NAMES[k] ?? k)

/** Combinação de um evento de teclado. Nulo para modificadores sozinhos e para o AltGr, que serve para escrever. */
export function comboOf(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'CapsLock', 'Process', 'Unidentified'].includes(e.key) || e.metaKey || e.getModifierState('AltGraph')) return null
  const mods = (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '')
  // Com Shift, a fileira de números produz símbolos que mudam de teclado para teclado: vale o número impresso.
  const digit = /^Digit(\d)$/.exec(e.code)?.[1]
  return mods + (digit ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key))
}

let index: { of: unknown; map: Map<string, string> } | null = null
export function actionOf(combo: string): string | undefined {
  const of = prefs().keys
  if (index?.of !== of) {
    const map = new Map<string, string>()
    for (const e of entries) for (const k of keysOf(e.id)) if (!map.has(k)) map.set(k, e.id)
    index = { of, map }
  }
  return index.map.get(combo)
}

/** Motivo para uma combinação não poder ser usada, ou nulo. */
export function refusal(combo: string): string | null {
  const key = combo.replace(/^(Ctrl\+|Alt\+|Shift\+)*/, '')
  if (/^(Escape|Tab| |Arrow\w+)$/.test(key)) return { Escape: tr('Esc sempre cancela ou fecha.'), Tab: tr('Tab passa de um botão para outro.'), ' ': tr('Espaço move a folha.') }[key] ?? tr('As setas movem o que está selecionado.')
  if (/^Alt\+F4$|^Ctrl\+Alt\+Delete$/.test(combo)) return tr('Esta combinação é do sistema.')
  return null
}

/** Dá uma combinação a uma ação, no lugar da de posição `at` ou como mais uma. Se era de outra ação, sai de lá. */
export function assign(id: string, combo: string, at: number | null) {
  const keys = { ...prefs().keys }, other = actionOf(combo)
  if (other && other !== id) keys[other] = keysOf(other).filter((k) => k !== combo)
  const mine = keysOf(id).filter((k, i) => k !== combo || i === at)
  if (at === null) mine.push(combo)
  else mine[at] = combo
  keys[id] = [...new Set(mine)]
  setPrefs({ keys })
}
export const unassign = (id: string, combo: string) => setPrefs({ keys: { ...prefs().keys, [id]: keysOf(id).filter((k) => k !== combo) } })
export function resetKeys(id?: string) {
  if (!id) { setPrefs({ keys: {} }); return }
  const { [id]: _, ...rest } = prefs().keys, back = byId.get(id)?.keys ?? []
  // As teclas de fábrica voltam para esta ação, mesmo que outra as tenha pego.
  for (const [k, list] of Object.entries(rest)) if (list.some((c) => back.includes(c))) rest[k] = list.filter((c) => !back.includes(c))
  setPrefs({ keys: rest })
}
