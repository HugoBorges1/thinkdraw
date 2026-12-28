import { useEffect, useLayoutEffect, useRef, useState } from 'react'

interface Shown { name: string; key: string; about: string; at: DOMRect; side: boolean }
/**
 * Dica única para o app inteiro: nome, tecla e o que faz. Lê o `title` de qualquer elemento
 * (e o retira enquanto o ponteiro está em cima, para a dica do sistema não aparecer junto).
 */
export function Tip() {
  const [tip, setTip] = useState<Shown | null>(null), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let timer = 0, now: HTMLElement | null = null, title = '', closed = 0
    const hide = () => {
      clearTimeout(timer)
      if (now && title && !now.title) now.title = title
      if (now) closed = performance.now()
      now = null
      setTip(null)
    }
    const show = (el: HTMLElement, wait: number) => {
      if (el === now) return
      hide()
      now = el
      title = el.title
      el.removeAttribute('title')
      timer = window.setTimeout(() => {
        if (!el.isConnected) return
        const [name, ...rest] = title.split('\n')
        setTip({ name, key: el.dataset.tecla ?? '', about: el.dataset.sobre ?? rest.join(' '), at: el.getBoundingClientRect(), side: !!el.closest('.rail') })
      }, wait)
    }
    const over = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>('[title]')
      if (el && !el.closest('dialog.set .sound') && e.pointerType !== 'touch') show(el, performance.now() - closed < 350 ? 40 : 420)
      else if (now && !now.contains(e.target as Node)) hide()
    }
    const focus = (e: FocusEvent) => { const el = e.target as HTMLElement; if (el.title && el.matches(':focus-visible')) show(el, 250) }
    addEventListener('pointerover', over); addEventListener('focusin', focus); addEventListener('focusout', hide)
    addEventListener('pointerdown', hide, true); addEventListener('keydown', hide, true); addEventListener('wheel', hide, true); addEventListener('blur', hide)
    return () => {
      hide()
      removeEventListener('pointerover', over); removeEventListener('focusin', focus); removeEventListener('focusout', hide)
      removeEventListener('pointerdown', hide, true); removeEventListener('keydown', hide, true); removeEventListener('wheel', hide, true); removeEventListener('blur', hide)
    }
  }, [])
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !tip) return
    const w = el.offsetWidth, h = el.offsetHeight, r = tip.at
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8
    if (tip.side) { x = r.right + 10; y = r.top + r.height / 2 - h / 2 } else if (y + h > innerHeight - 6) y = r.top - h - 8
    el.style.left = `${Math.max(6, Math.min(x, innerWidth - w - 6))}px`
    el.style.top = `${Math.max(6, y)}px`
  }, [tip])
  if (!tip?.name) return null
  return <div ref={box} className="tip" role="tooltip"><strong>{tip.name}{tip.key && <kbd>{tip.key}</kbd>}</strong>{tip.about && <span>{tip.about}</span>}</div>
}
