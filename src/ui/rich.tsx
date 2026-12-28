import type { ReactNode } from 'react'
import { act } from '../actions'
import { keyOf } from '../keys'
import { usePrefs } from '../state/prefs'

/** Tecla de uma ação dentro de uma frase. Acompanha as trocas do usuário; sem tecla, mostra o nome do comando. */
export function K({ id }: { id: string }) {
  usePrefs((p) => p.keys)
  const k = keyOf(id)
  return k ? <kbd>{k}</kbd> : <b>{act[id].nome.replace(/…$/, '')}</b>
}

/**
 * Frase já traduzida, com marcas: `[[acao]]` é a tecla de uma ação, `<<Esc>>` uma tecla fixa,
 * `**forte**`, `` `código` `` e `((lugar))` o que vier em `slots`. Assim cada idioma põe as peças na ordem dele.
 */
export const rich = (text: string, slots: Record<string, ReactNode> = {}): ReactNode => text.split(/(\[\[[\w-]+\]\]|<<[^>]+>>|\*\*[^*]+\*\*|`[^`]+`|\(\(\w+\)\))/).map((part, i) => {
  if (i % 2 === 0) return part
  const inner = part.startsWith('`') ? part.slice(1, -1) : part.slice(2, -2)
  if (part.startsWith('[[')) return <K key={i} id={inner} />
  if (part.startsWith('<<')) return <kbd key={i}>{inner}</kbd>
  if (part.startsWith('**')) return <b key={i}>{inner}</b>
  if (part.startsWith('`')) return <code key={i}>{inner}</code>
  return <span key={i} className="slot">{slots[inner]}</span>
})
