import { useLayoutEffect, useRef, type RefObject } from 'react'
import { calm } from '../state/prefs'

/** Curvas da casa: `OUT` para entrar e sair, `MOVE` para trocar de lugar. Nada que a pessoa inicia passa de 300 ms. */
export const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)', MOVE = 'cubic-bezier(0.77, 0, 0.175, 1)'

/**
 * Saída suave de menus, janelas e painéis. O React tira o elemento na hora; quem some aos poucos é uma cópia,
 * que não recebe foco nem cliques. Assim nada precisa esperar a animação.
 */
export function useLeave(ref: RefObject<HTMLElement | null>, to: Keyframe = { opacity: 0, transform: 'scale(0.98)' }, ms = 110) {
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      if (!el || calm() || document.hidden) return
      const r = el.getBoundingClientRect()
      if (!r.width) return
      const ghost = document.createElement('div')
      ghost.className = `${el.className} ${el.tagName === 'DIALOG' ? 'dialog-ghost' : ''} leaving`
      ghost.setAttribute('aria-hidden', 'true')
      ghost.inert = true
      ghost.innerHTML = el.innerHTML
      Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, right: 'auto', bottom: 'auto', width: `${r.width}px`, height: `${r.height}px`, maxHeight: 'none', margin: '0' })
      document.body.append(ghost)
      // A cópia perde a rolagem; devolve a posição para o conteúdo não pular.
      const from = el.querySelectorAll('*'), into = ghost.querySelectorAll('*')
      from.forEach((x, i) => { if (x.scrollTop && into[i]) into[i].scrollTop = x.scrollTop })
      ghost.animate([{ opacity: 1, transform: 'none' }, to], { duration: ms, easing: OUT, fill: 'forwards' }).finished.catch(() => {}).finally(() => ghost.remove())
    }
  }, [])
}

/** Itens de uma lista deslizam até o lugar novo quando a ordem muda. Cada item precisa de `data-flip` com um id. */
export function useFlip(ref: RefObject<HTMLElement | null>, order: string) {
  const last = useRef<Map<string, { left: number; top: number }> | null>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) { last.current = null; return }
    // Posições contadas a partir da própria lista: rolar a tela não é mudar de lugar.
    const o = box.getBoundingClientRect(), at = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { left: r.left - o.left + box.scrollLeft, top: r.top - o.top + box.scrollTop } }
    const now = new Map([...box.querySelectorAll<HTMLElement>('[data-flip]')].map((el) => [el.dataset.flip!, { el, r: at(el) }]))
    const old = last.current
    if (old && !calm() && now.size < 200) for (const [id, { el, r }] of now) {
      const was = old.get(id)
      if (!was) { el.animate([{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: OUT }); continue }
      const dx = was.left - r.left, dy = was.top - r.top
      if (Math.abs(dx) + Math.abs(dy) > 1 && Math.abs(dy) < innerHeight) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 260, easing: MOVE })
    }
    last.current = new Map([...now].map(([id, { r }]) => [id, r]))
  }, [order])
}
