import { Check, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { openBoard } from '../boards'
import type { El } from '../core/types'
import { som } from '../sound/engine'
import { cameraOf, elementsOf, get, set, toScreen, useApp, viewport, type State } from '../state/store'
import { endTour, trainingId } from '../tour'
import { rich } from './rich'
import { mark, tr } from '../i18n'

interface Step { title: string; text: string; /** O que destacar: um seletor ou uma área da janela. */ target?: string | ((s: State) => DOMRect | null); done: (s: State, from: State, memo: { seen?: boolean }) => boolean }
const boxes = (s: State) => elementsOf(s).filter((e) => e.type !== 'link'), ties = (s: State) => elementsOf(s).filter((e) => e.type === 'link')
const textOf = (e: El) => ('text' in e ? e.text.trim() : '')
/** Lado direito da forma selecionada, onde ficam os botões de criar outra. */
const beside = (s: State): DOMRect | null => {
  const e = boxes(s).find((x) => s.selection.includes(x.id)) ?? boxes(s).at(-1)
  if (!e) return null
  const p = toScreen({ x: e.x + e.w, y: e.y + e.h / 2 }, cameraOf(s))
  return new DOMRect(viewport.x + p.x + 16, viewport.y + p.y - 15, 48, 30)
}

const STEPS: Step[] = [
  { title: mark('Desenhe uma forma'), text: mark('Aperte [[forma-rect]] ou clique em Forma, na barra. Depois arraste em qualquer lugar da folha.'), target: '.rail [data-sinal="shape"]', done: (s, f) => boxes(s).length > boxes(f).length },
  { title: mark('Dê um nome a ela'), text: mark('Com a forma selecionada, aperte [[editar-texto]], escreva algo e termine com <<Esc>>.'), done: (s) => !s.editing && boxes(s).some((e) => textOf(e)) },
  { title: mark('Crie outra já ligada'), text: mark('Passe o mouse no círculo à direita da forma e clique no +. Escreva um nome e aperte <<Esc>>.'), target: beside, done: (s, f) => !s.editing && ties(s).length > ties(f).length },
  { title: mark('Agora, escolha a forma'), text: mark('No mesmo lugar, o botão ao lado do + abre uma caixinha. Escolha Banco de dados, ou outra que quiser, e aperte <<Esc>>.'), target: beside, done: (s, f) => !s.editing && ties(s).length > ties(f).length },
  { title: mark('Mude o jeito do traço'), text: mark('Clique numa forma. No painel da direita, troque o acabamento: rascunho, caneta ou técnico.'), target: '.inspector .finish', done: (s, f) => elementsOf(s).some((e) => { const o = elementsOf(f).find((x) => x.id === e.id); return o && o.finish !== e.finish }) },
  { title: mark('Passeie pela folha'), text: mark('Gire a rodinha do mouse para mover e, com <<Ctrl>>, para aproximar. Segurar <<Espaço>> e arrastar também funciona.'), done: (s, f) => { const a = cameraOf(s), b = cameraOf(f); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 20 || Math.abs(a.z / b.z - 1) > 0.08 } },
  { title: mark('Errar não custa nada'), text: mark('[[desfazer]] desfaz, quantas vezes precisar. Experimente uma vez.'), target: '.rail [data-sinal="undo"]', done: (s) => s.future.length > 0 },
  { title: mark('Perdeu algo? Busque'), text: mark('[[comandos]] encontra comandos, formas, boards e textos. Abra, espie e feche com <<Esc>>.'), target: '.titlebar .search', done: (s, _f, memo) => { if (s.dialog === 'comandos') memo.seen = true; return !!memo.seen && !s.dialog } },
  { title: mark('Volte para os seus boards'), text: mark('Este treino já está salvo: nada aqui precisa de “salvar”. Clique em Boards.'), target: '.titlebar .back', done: (s) => s.view === 'home' },
]

export function Tour() {
  const step = useApp((s) => s.tour)
  return step === null ? null : <Coach key={step} index={step} />
}

function Coach({ index }: { index: number }) {
  const step = STEPS[index], card = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), [ok, setOk] = useState(false), away = useApp((s) => s.view === 'home' && index < STEPS.length - 1), finished = index >= STEPS.length
  useEffect(() => {
    if (!step || away) return
    const from = get(), memo = {}
    let left = 0
    const look = (s: State) => {
      if (left || !step.done(s, from, memo)) return
      // Um instante para ver que deu certo, sem travar o que a pessoa está fazendo.
      setOk(true); som('ligar')
      left = window.setTimeout(() => set({ tour: index + 1 }), 750)
    }
    const off = useApp.subscribe(look)
    return () => { off(); clearTimeout(left) }
  }, [index, away])
  // O destaque segue o alvo mesmo com a folha andando ou painéis abrindo.
  useLayoutEffect(() => {
    let frame = 0
    const place = () => {
      frame = requestAnimationFrame(place)
      const c = card.current, r = ring.current
      if (!c || !r) return
      const t = away || !step?.target ? null : typeof step.target === 'string' ? document.querySelector(step.target)?.getBoundingClientRect() ?? null : step.target(get()), w = c.offsetWidth, h = c.offsetHeight
      r.style.display = t ? '' : 'none'
      let x = innerWidth / 2 - w / 2, y = innerHeight - h - 62
      if (t) {
        Object.assign(r.style, { left: `${t.x - 5}px`, top: `${t.y - 5}px`, width: `${t.width + 10}px`, height: `${t.height + 10}px` })
        if (t.right + w + 24 < innerWidth) { x = t.right + 18; y = t.y + t.height / 2 - h / 2 } else if (t.x - w - 24 > 0) { x = t.x - w - 18; y = t.y + t.height / 2 - h / 2 } else { x = t.x + t.width / 2 - w / 2; y = t.bottom + 18 }
        // Perto de uma forma, o cartão desce para não tapar onde a próxima vai nascer.
        if (typeof step?.target === 'function') { x = t.x + t.width / 2 - w / 2; y = t.bottom + 70 }
      }
      c.style.left = `${Math.max(10, Math.min(x, innerWidth - w - 10))}px`
      c.style.top = `${Math.max(50, Math.min(y, innerHeight - h - 10))}px`
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [index, away])

  if (finished) {
    return (
      <div className="coach end" role="dialog" aria-label={tr('Tutorial concluído')}>
        <strong>{tr('É isso. Você já sabe desenhar aqui.')}</strong>
        <p>{rich(tr('O board Treino ficou guardado para você continuar ou apagar. Quando esquecer algo, a Central de ajuda abre com [[ajuda]].'))}</p>
        <footer><button type="button" className="soft" onClick={() => { endTour(); set({ dialog: 'ajuda' }) }}>{tr('Ver os símbolos e dicas')}</button><button type="button" className="primary" onClick={endTour}>{tr('Começar a desenhar')}</button></footer>
      </div>
    )
  }
  return (
    <>
      <div ref={ring} className="spot" aria-hidden />
      <div ref={card} className={`coach ${ok ? 'ok' : ''}`} role="dialog" aria-label={tr('Tutorial, passo {n} de {total}', { n: index + 1, total: STEPS.length })} aria-live="polite">
        <header><small>{tr('{n} de {total}', { n: index + 1, total: STEPS.length })}</small><button type="button" className="icon-btn" aria-label={tr('Encerrar o tutorial')} onClick={endTour}><X size={14} /></button></header>
        {away
          ? <><strong>{tr('O tutorial continua no board Treino')}</strong><footer><button type="button" className="soft" onClick={endTour}>{tr('Encerrar')}</button><button type="button" className="primary" onClick={() => void openBoard(trainingId)}>{tr('Voltar para ele')}</button></footer></>
          : <><strong>{ok && <Check size={16} />}{ok ? tr('Isso mesmo!') : tr(step.title)}</strong><p>{rich(tr(step.text))}</p><footer><progress max={STEPS.length} value={index + (ok ? 1 : 0)} /><button type="button" className="soft" onClick={() => set({ tour: index + 1 })}>{tr('Pular este')}</button></footer></>}
      </div>
    </>
  )
}
