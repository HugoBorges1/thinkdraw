import { useEffect, useState } from 'react'
import { TONES, paint } from '../core/palette'
import type { Vision } from '../core/vision'
import { systemFonts } from '../fonts'
import { FACES, setPrefs, usePrefs, ZOOMS } from '../state/prefs'
import { useApp } from '../state/store'
import { Row, Seg, Switch } from './Settings'

const VISION: [Vision, string, string][] = [
  ['comum', 'Padrão', 'As cores peroladas do app.'],
  ['deuteranopia', 'Deuteranopia', 'Dificuldade com o verde. É a mais comum.'],
  ['protanopia', 'Protanopia', 'Dificuldade com o vermelho, que parece escuro.'],
  ['tritanopia', 'Tritanopia', 'Dificuldade entre azul e amarelo.'],
  ['cinza', 'Tons de cinza', 'Só a claridade separa uma cor da outra.'],
]
/** Letras curtas para as cores. Duas quando a primeira se repete. */
export const INITIALS: Record<string, string> = { tinta: 'N', grafite: 'G', carmim: 'Ca', laranja: 'Co', ambar: 'Â', verde: 'M', azul: 'Né', violeta: 'L' }

export function Access() {
  const p = usePrefs(), theme = useApp((s) => s.theme), [families, setFamilies] = useState<string[]>([])
  useEffect(() => { void systemFonts().then((m) => setFamilies([...new Set([...m.values()].map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'pt-BR'))), () => {}) }, [])
  const own = p.face.startsWith('pc:') ? p.face.slice(3) : ''
  return (
    <>
      <Row title="Tamanho da interface" hint="Aumenta tudo: textos, botões e áreas de clique."><Seg label="Tamanho da interface" value={String(p.zoom)} options={ZOOMS.map((z) => [String(z), `${Math.round(z * 100)}%`])} change={(z) => setPrefs({ zoom: +z })} /></Row>
      <section>
        <h2>Fonte da interface</h2>
        <div className="faces-grid" role="radiogroup" aria-label="Fonte da interface">
          {Object.entries(FACES).map(([id, f]) => <button key={id} type="button" role="radio" aria-checked={p.face === id} onClick={() => setPrefs({ face: id })}><strong style={{ fontFamily: `${f.css}, sans-serif` }}>{f.nome}</strong><small>{f.sobre}</small></button>)}
          <label className={own ? 'on' : ''}><strong style={own ? { fontFamily: `"${own}"` } : undefined}>{own || 'Outra do computador'}</strong>
            <select aria-label="Outra fonte do computador" value={own} onChange={(e) => setPrefs({ face: e.target.value ? `pc:${e.target.value}` : 'titan' })}><option value="">Escolher…</option>{families.map((f) => <option key={f}>{f}</option>)}</select></label>
        </div>
      </section>
      <Row title="Letras mais espaçadas" hint="Mais ar entre letras, palavras e linhas."><Switch label="Letras mais espaçadas" on={p.airy} change={(airy) => setPrefs({ airy })} /></Row>
      <Row title="Contraste alto" hint="Textos e contornos mais fortes, painéis sem transparência."><Switch label="Contraste alto" on={p.contrast === 'alto'} change={(v) => setPrefs({ contrast: v ? 'alto' : 'normal' })} /></Row>
      <section>
        <h2>Visão de cores</h2>
        <div className="faces-grid" role="radiogroup" aria-label="Visão de cores">
          {VISION.map(([id, nome, sobre]) => <button key={id} type="button" role="radio" aria-checked={p.vision === id} onClick={() => setPrefs({ vision: id, ...(id !== 'comum' ? { initials: true } : {}) })}><strong>{nome}</strong><small>{sobre}</small></button>)}
        </div>
        <div className="tones" key={p.vision} aria-label="Cores em uso">{Object.entries(TONES).map(([id, t]) => <span key={id} style={{ background: paint('f:' + id, theme), borderColor: paint(id, theme), color: paint('tinta', theme) }}>{t.nome}</span>)}</div>
        <p className="hint">Vale para a folha, os painéis e o que você exportar. Cores escolhidas à mão não mudam.</p>
      </section>
      <Row title="Inicial dentro das cores" hint="Mostra uma ou duas letras do nome em cada bolinha de cor."><Switch label="Inicial dentro das cores" on={p.initials} change={(initials) => setPrefs({ initials })} /></Row>
    </>
  )
}
