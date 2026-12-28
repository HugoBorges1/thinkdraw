import { useEffect, useState } from 'react'
import { TONES, paint } from '../core/palette'
import type { Vision } from '../core/vision'
import { systemFonts } from '../fonts'
import { FACES, setPrefs, usePrefs, ZOOMS } from '../state/prefs'
import { useApp } from '../state/store'
import { Row, Seg, Switch } from './Settings'
import { choose, mark, tr, type Lang } from '../i18n'

const VISION: [Vision, string, string][] = [
  ['comum', mark('Padrão'), mark('As cores peroladas do app.')],
  ['deuteranopia', mark('Deuteranopia'), mark('Dificuldade com o verde. É a mais comum.')],
  ['protanopia', mark('Protanopia'), mark('Dificuldade com o vermelho, que parece escuro.')],
  ['tritanopia', mark('Tritanopia'), mark('Dificuldade entre azul e amarelo.')],
  ['cinza', mark('Tons de cinza'), mark('Só a claridade separa uma cor da outra.')],
]
/** Letras curtas para as cores. Duas quando a primeira se repete. */
const INITIALS: Record<Lang, Record<string, string>> = {
  pt: { tinta: 'N', grafite: mark('G'), carmim: 'Ca', laranja: 'Co', ambar: 'Â', verde: mark('M'), azul: 'Né', violeta: 'L' },
  en: { tinta: 'I', grafite: mark('G'), carmim: 'Ca', laranja: 'Co', ambar: 'A', verde: 'Mo', azul: 'Mi', violeta: 'L' },
}
export const initialOf = (id: string) => choose(INITIALS)[id]

export function Access() {
  const p = usePrefs(), theme = useApp((s) => s.theme), [families, setFamilies] = useState<string[]>([])
  useEffect(() => { void systemFonts().then((m) => setFamilies([...new Set([...m.values()].map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'pt-BR'))), () => {}) }, [])
  const own = p.face.startsWith('pc:') ? p.face.slice(3) : ''
  return (
    <>
      <Row title={tr('Tamanho da interface')} hint={tr('Aumenta tudo: textos, botões e áreas de clique.')}><Seg label={tr('Tamanho da interface')} value={String(p.zoom)} options={ZOOMS.map((z) => [String(z), `${Math.round(z * 100)}%`])} change={(z) => setPrefs({ zoom: +z })} /></Row>
      <section>
        <h2>{tr('Fonte da interface')}</h2>
        <div className="faces-grid" role="radiogroup" aria-label={tr('Fonte da interface')}>
          {Object.entries(FACES).map(([id, f]) => <button key={id} type="button" role="radio" aria-checked={p.face === id} onClick={() => setPrefs({ face: id })}><strong style={{ fontFamily: `${f.css}, sans-serif` }}>{f.nome}</strong><small>{f.sobre}</small></button>)}
          <label className={own ? 'on' : ''}><strong style={own ? { fontFamily: `"${own}"` } : undefined}>{own || tr('Outra do computador')}</strong>
            <select aria-label={tr('Outra fonte do computador')} value={own} onChange={(e) => setPrefs({ face: e.target.value ? `pc:${e.target.value}` : 'titan' })}><option value="">{tr('Escolher…')}</option>{families.map((f) => <option key={f}>{f}</option>)}</select></label>
        </div>
      </section>
      <Row title={tr('Letras mais espaçadas')} hint={tr('Mais ar entre letras, palavras e linhas.')}><Switch label={tr('Letras mais espaçadas')} on={p.airy} change={(airy) => setPrefs({ airy })} /></Row>
      <Row title={tr('Contraste alto')} hint={tr('Textos e contornos mais fortes, painéis sem transparência.')}><Switch label={tr('Contraste alto')} on={p.contrast === 'alto'} change={(v) => setPrefs({ contrast: v ? 'alto' : 'normal' })} /></Row>
      <section>
        <h2>{tr('Visão de cores')}</h2>
        <div className="faces-grid" role="radiogroup" aria-label={tr('Visão de cores')}>
          {VISION.map(([id, nome, sobre]) => <button key={id} type="button" role="radio" aria-checked={p.vision === id} onClick={() => setPrefs({ vision: id, ...(id !== 'comum' ? { initials: true } : {}) })}><strong>{tr(nome)}</strong><small>{tr(sobre)}</small></button>)}
        </div>
        <div className="tones" key={p.vision} aria-label={tr('Cores em uso')}>{Object.entries(TONES).map(([id, t]) => <span key={id} style={{ background: paint('f:' + id, theme), borderColor: paint(id, theme), color: paint('tinta', theme) }}>{t.nome}</span>)}</div>
        <p className="hint">{tr('Vale para a folha, os painéis e o que você exportar. Cores escolhidas à mão não mudam.')}</p>
      </section>
      <Row title={tr('Inicial dentro das cores')} hint={tr('Mostra uma ou duas letras do nome em cada bolinha de cor.')}><Switch label={tr('Inicial dentro das cores')} on={p.initials} change={(initials) => setPrefs({ initials })} /></Row>
    </>
  )
}
