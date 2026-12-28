import { useApp } from '../state/store'
import { prefs } from '../state/prefs'
import { rest, som, stir } from './engine'
import type { EventId } from './events'

/** Lugares em que os botões são escolhas de um grupo, e não ações. */
const GROUPS = '.choice, .heads, .pens, .colors, .finish, .faces, .family, .side, .shapes, [role=tablist], [role=radiogroup], [role=listbox]'

function eventOf(target: EventTarget | null): EventId | null {
  const el = (target as HTMLElement | null)?.closest?.<HTMLElement>('button, [role=switch], [role=option], summary')
  if (!el || (el as HTMLButtonElement).disabled) return null
  // Quem tem som próprio (as ferramentas, por exemplo) avisa que o clique deve ficar calado.
  const own = el.closest<HTMLElement>('[data-som]')?.dataset.som
  if (own !== undefined) return (own || null) as EventId | null
  if (el.getAttribute('role') === 'switch') return el.getAttribute('aria-checked') === 'true' ? 'desligar' : 'ligar'
  if (el.closest(GROUPS)) return 'opcao'
  const on = el.getAttribute('aria-pressed')
  return on === null ? 'botao' : on === 'true' ? 'desligar' : 'ligar'
}
const field = (t: EventTarget | null) => { const e = t as HTMLElement | null; return !!e && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && /^(text|search|number)$/.test((e as HTMLInputElement).type))) }

/** Liga os sons que valem para o app inteiro. Os do quadro são chamados por quem faz a ação. */
export function listenSounds() {
  addEventListener('pointerdown', (e) => { stir(); if (e.button === 0) { const id = eventOf(e.target); if (id) som(id) } }, true)
  // Botão acionado pelo teclado não tem pointerdown.
  addEventListener('click', (e) => { if (e.detail === 0 && e.isTrusted) { const id = eventOf(e.target); if (id) som(id) } }, true)
  addEventListener('keydown', (e) => { if (!e.repeat && !e.ctrlKey && !e.altKey && field(e.target) && (e.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(e.key))) som('digitar') }, true)
  addEventListener('blur', rest)
  addEventListener('focus', stir)
  useApp.subscribe((s, p) => {
    if (s.view !== p.view) som(s.view === 'board' ? 'abrir' : 'voltar')
    else if (s.view === 'board' && s.doc.id !== p.doc.id) som('abrir')
    const open = !!(s.dialog || s.ask || s.pick), was = !!(p.dialog || p.ask || p.pick)
    if (open !== was) som(open ? 'janela' : 'fechar')
    if (s.tool !== p.tool && s.tool !== 'select') som('ferramenta')
  })
}
export const soundOn = () => prefs().sound.on
