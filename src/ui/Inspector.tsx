import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ArrowUpRight, Ban, ChevronRight, Link2, Pipette, Unlink } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { act } from '../actions'
import { targetOf } from '../boards'
import { primsOf } from '../core/display'
import { makeShape } from '../core/model'
import { fontInfo, FONTS, paint, PENS, TONES, type Theme } from '../core/palette'
import { Scene } from '../core/scene'
import type { Color, Dash, El, FillStyle, Finish, Head, Route, Style } from '../core/types'
import { isMissing } from '../fonts'
import { applyLink, applyStyle, elementsOf, set, useApp } from '../state/store'
import { usePrefs } from '../state/prefs'
import { INITIALS } from './Access'
import { FontPanel } from './FontPanel'
import type { MenuState } from './parts'

const FINISH: [Finish, string][] = [['rascunho', 'Rascunho'], ['caneta', 'Caneta'], ['tecnico', 'Técnico']]

/** Amostra real do acabamento, desenhada pelo mesmo motor do quadro. */
function Sample({ finish, theme }: { finish: Finish; theme: Theme }) {
  const prims = useMemo(() => {
    const e = { ...makeShape('rounded', 0, 0, { w: 50, h: 28, finish, seed: 7, width: finish === 'tecnico' ? 1.6 : 1.8, fill: 'none' }) }
    return primsOf(e, Scene.of([e]))
  }, [finish])
  return (
    <svg width="58" height="36" viewBox="-4 -4 58 36" fill="none" strokeLinecap="round" aria-hidden>
      {prims.map((p, i) => p.k === 'path' && <path key={i} d={p.d} stroke={paint('tinta', theme)} strokeWidth={p.width} />)}
    </svg>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section><h2>{title}</h2>{children}</section>
}

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T | null; options: [T, string, ReactNode][]; onPick: (v: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, nome, icon]) => <button key={v} type="button" aria-pressed={v === value} aria-label={nome} title={nome} onClick={() => onPick(v)}>{icon}</button>)}
    </div>
  )
}

function Colors({ label, value, slot, none, onPick, theme }: { label: string; value: Color | null; slot: '' | 'f:'; none?: boolean; onPick: (c: Color) => void; theme: Theme }) {
  const custom = value?.startsWith('#') ? value : null, initials = usePrefs((p) => p.initials)
  return (
    <div className="colors" role="group" aria-label={label}>
      {none && <button type="button" className="swatch none" aria-label="Sem preenchimento" title="Sem preenchimento" aria-pressed={value === 'none'} onClick={() => onPick('none')}><Ban size={15} /></button>}
      {Object.entries(TONES).map(([id, t]) => (
        <button key={id} type="button" className="swatch" aria-label={t.nome} title={t.nome} aria-pressed={value === id} data-ini={initials ? INITIALS[id] : undefined} style={{ '--c': paint(slot + id, theme), '--i': dark(paint(slot + id, theme)) ? '#fff' : '#16181d' } as React.CSSProperties} onClick={() => onPick(id)} />
      ))}
      <label className="swatch custom" title="Outra cor" data-on={!!custom} style={{ '--c': custom ?? 'transparent' } as React.CSSProperties}>
        {!custom && <Pipette size={13} />}
        <input type="color" aria-label="Outra cor" value={custom ?? '#6d7380'} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  )
}

const dark = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 140 }
const line = (d: string, extra: React.SVGProps<SVGPathElement> = {}) => <svg width="26" height="16" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} {...extra} /></svg>
const DASH: [Dash, string, ReactNode][] = [['solid', 'Contínuo', line('M2 8H24')], ['dashed', 'Tracejado', line('M2 8H24', { strokeDasharray: '5 4.5' })], ['dotted', 'Pontilhado', line('M2 8H24', { strokeDasharray: '0.1 4.4', strokeWidth: 2.4 })]]
const FILL: [FillStyle, string, ReactNode][] = [
  ['solid', 'Cheio', line('M4 2H22V14H4Z', { fill: 'currentColor' })], ['hachure', 'Hachura', line('M4 14L10 2M10 14L16 2M16 14L22 2', { strokeWidth: 1.4 })],
  ['cross', 'Hachura cruzada', line('M5 14L13 2M13 14L21 2M5 2L13 14M13 2L21 14', { strokeWidth: 1.2 })], ['dots', 'Pontos', line('M5 4H5M11 4H11M17 4H17M8 8H8M14 8H14M20 8H20M5 12H5M11 12H11M17 12H17', { strokeWidth: 2.4 })],
]
const ROUTE: [Route, string, ReactNode][] = [['ortho', 'Ângulos retos', line('M2 13H13V3H24')], ['curve', 'Curva', line('M2 13C14 13 12 3 24 3')], ['straight', 'Reta', line('M2 13L24 3')]]
const HEADS: [Head, string, string][] = [
  ['none', 'Sem ponta', ''], ['arrow', 'Seta', 'M18 3L24 8L18 13'], ['triangle', 'Seta cheia', 'M17 3.5L24 8L17 12.5Z'], ['dot', 'Bolinha', 'M18 8A3 3 0 1 0 24 8A3 3 0 1 0 18 8Z'],
  ['diamond', 'Losango', 'M14 8L19 4.5L24 8L19 11.5Z'], ['one', 'Um (dados)', 'M19 3V13'], ['many', 'Vários (dados)', 'M16 8L24 3M16 8L24 13M13 3V13'],
]
function Heads({ label, value, flip, onPick }: { label: string; value: Head | null; flip?: boolean; onPick: (h: Head) => void }) {
  return (
    <div className="heads" role="group" aria-label={label}>
      {HEADS.map(([h, nome, d]) => (
        <button key={h} type="button" aria-pressed={h === value} aria-label={`${label}: ${nome}`} title={nome} onClick={() => onPick(h)}>
          <svg width="26" height="16" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
            <path d="M3 8H24" /><path d={d} fill={['triangle', 'dot', 'diamond'].includes(h) ? 'currentColor' : 'none'} />
          </svg>
        </button>
      ))}
    </div>
  )
}

/** Canetas técnicas: a cor do anel indica a espessura, como nas canetas da norma ISO 9175. */
function Pens({ value, onPick }: { value: number | null; onPick: (px: number) => void }) {
  return (
    <div className="pens" role="group" aria-label="Espessura">
      {PENS.map((p) => (
        <button key={p.px} type="button" aria-pressed={value === p.px} aria-label={`${p.mm} milímetros`} title={`${p.mm} mm`} onClick={() => onPick(p.px)}>
          <svg width="30" height="58" viewBox="0 0 30 58" aria-hidden>
            <path d="M9 0H21V27H9Z" className="pen-body" />
            <path d="M9 21H21V26H9Z" fill={p.ring} className="pen-ring" />
            <path d="M10.5 27H19.5L17.5 38H12.5Z" className="pen-tip" />
            <path d={`M${15 - Math.max(0.6, p.px * 0.32)} 38H${15 + Math.max(0.6, p.px * 0.32)}V43H${15 - Math.max(0.6, p.px * 0.32)}Z`} className="pen-nib" />
            <path d="M5 50H25" className="pen-line" strokeWidth={p.px} />
          </svg>
          <span>{p.mm}</span>
        </button>
      ))}
    </div>
  )
}

/** Board ligado ao elemento, com o caminho para abrir, trocar ou tirar. */
function Target({ el }: { el: El }) {
  const boards = useApp((s) => s.lib?.boards), id = targetOf(el), board = boards?.find((b) => b.id === id)
  if (!id) return <button type="button" className="soft" onClick={act.ligar.run}><Link2 size={14} />Ligar a um board</button>
  return (
    <Section title={el.type === 'board' ? 'Portal' : 'Ligado a'}>
      <div className="target">
        <button type="button" className="soft" disabled={!board} onClick={act.seguir.run}><ArrowUpRight size={14} /><span>{board?.name ?? 'Board não encontrado'}</span></button>
        {el.type !== 'board' && <button type="button" className="icon-btn" aria-label="Tirar a ligação" title="Tirar a ligação" onClick={act.desligar.run}><Unlink size={15} /></button>}
      </div>
    </Section>
  )
}

const SIZES: [number, string][] = [[14, 'P'], [18, 'M'], [26, 'G'], [40, 'GG']]

export function Inspector({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const theme = useApp((s) => s.theme), tool = useApp((s) => s.tool), selection = useApp((s) => s.selection)
  const list = useApp(elementsOf), style = useApp((s) => s.style), link = useApp((s) => s.link)
  const picks = useMemo(() => { const ids = new Set(selection); return list.filter((e) => ids.has(e.id)) }, [list, selection])
  const fonts = useApp((s) => s.fonts)
  useApp((s) => s.fontTick)
  const making = ['shape', 'text', 'link', 'line', 'draw'].includes(tool)
  if (!picks.length && !making) return null

  /** Valor comum à seleção, ou null quando há mais de um. */
  const val = <K extends keyof Style>(k: K): Style[K] | null => {
    if (!picks.length) return style[k]
    return picks.every((e) => e[k] === picks[0][k]) ? picks[0][k] : null
  }
  const font = val('font'), other = !!font && !Object.hasOwn(FONTS, font)
  const links = picks.filter((e) => e.type === 'link')
  const lval = <K extends 'route' | 'headA' | 'headB'>(k: K) => (links.length ? (links.every((e) => e[k] === links[0][k]) ? links[0][k] : null) : link[k])
  const types = picks.length ? new Set(picks.map((e) => e.type)) : new Set([tool === 'line' ? 'link' : tool])
  const has = (...t: string[]) => t.some((x) => types.has(x as never))
  const fill = val('fill'), size = val('fontSize')
  const icons = has('icon'), boxes = picks.filter((e) => e.type !== 'link').length
  const onlyImage = picks.length > 0 && [...types].every((t) => t === 'image' || t === 'board' || t === 'icon')

  return (
    <>
    {fonts && has('shape', 'text', 'link', 'icon') && <FontPanel value={font} openMenu={openMenu} />}
    <aside className="panel inspector" aria-label="Aparência">
      {!onlyImage && has('shape', 'link', 'draw') && (
        <>
          <Section title="Acabamento">
            <div className="finish" role="group" aria-label="Acabamento">
              {FINISH.map(([f, nome]) => (
                <button key={f} type="button" aria-pressed={val('finish') === f} onClick={() => applyStyle({ finish: f })}><Sample finish={f} theme={theme} /><span>{nome}</span></button>
              ))}
            </div>
          </Section>
          <Section title="Espessura (mm)"><Pens value={val('width')} onPick={(width) => applyStyle({ width })} /></Section>
          <Section title="Cor e tipo do traço">
            <Colors label="Cor do traço" value={val('stroke')} slot="" theme={theme} onPick={(stroke) => applyStyle({ stroke })} />
            {has('shape', 'link') && <Choice label="Tipo de traço" value={val('dash')} options={DASH} onPick={(dash) => applyStyle({ dash })} />}
          </Section>
        </>
      )}
      {icons && onlyImage && <Section title="Cor do ícone"><Colors label="Cor do ícone" value={val('stroke')} slot="" theme={theme} onPick={(stroke) => applyStyle({ stroke })} /></Section>}
      {has('shape') && (
        <Section title="Preenchimento">
          <Colors label="Cor do preenchimento" value={fill} slot="f:" none theme={theme} onPick={(c) => applyStyle({ fill: c })} />
          {fill !== 'none' && <Choice label="Tipo de preenchimento" value={val('fillStyle')} options={FILL} onPick={(fillStyle) => applyStyle({ fillStyle })} />}
        </Section>
      )}
      {has('link') && (
        <Section title="Caminho e pontas">
          {(tool !== 'line' || picks.length > 0) && <Choice label="Caminho" value={lval('route')} options={ROUTE} onPick={(route) => applyLink({ route })} />}
          {(tool !== 'line' || picks.length > 0) && <><h3>No início</h3><Heads label="Início" flip value={lval('headA')} onPick={(headA) => applyLink({ headA })} /><h3>No fim</h3><Heads label="Fim" value={lval('headB')} onPick={(headB) => applyLink({ headB })} /></>}
        </Section>
      )}
      {has('shape', 'text', 'link', 'icon') && (
        <Section title="Texto">
          <div className="choice fonts" role="group" aria-label="Fonte">
            {Object.keys(FONTS).map((f) => <button key={f} type="button" aria-pressed={val('font') === f} style={{ fontFamily: FONTS[f].css }} onClick={() => applyStyle({ font: f })}>{FONTS[f].nome}</button>)}
          </div>
          <button type="button" className="soft font-more" aria-expanded={fonts} onClick={() => set({ fonts: !fonts })}><span style={other ? { fontFamily: fontInfo(font!).css } : undefined}>{other ? fontInfo(font!).nome : 'Todas as fontes'}</span><ChevronRight size={14} /></button>
          {other && isMissing(font!) && <p className="hint">Esta fonte não está neste computador. Enquanto isso, o texto usa Barlow.</p>}
          <div className="row">
            <div className="choice" role="group" aria-label="Tamanho">
              {SIZES.map(([n, nome]) => <button key={n} type="button" title={`${n} px`} aria-pressed={size === n} onClick={() => applyStyle({ fontSize: n })}>{nome}</button>)}
            </div>
            <input className="num" type="number" min={4} max={400} aria-label="Tamanho em pixels" value={size === null ? '' : Math.round(size)} onChange={(e) => { const n = +e.target.value; if (n >= 4 && n <= 400) applyStyle({ fontSize: n }) }} />
          </div>
          <h3>Cor do texto</h3>
          <Colors label="Cor do texto" value={val('textColor')} slot="" theme={theme} onPick={(textColor) => applyStyle({ textColor })} />
          {has('shape', 'text') && <Choice label="Alinhamento do texto" value={val('align')} options={[['left', 'À esquerda', <AlignLeft size={16} />], ['center', 'Ao centro', <AlignCenter size={16} />], ['right', 'À direita', <AlignRight size={16} />]]} onPick={(a) => applyStyle({ align: a })} />}
        </Section>
      )}
      {boxes > 1 && (
        <Section title="Alinhar">
          <div className="choice wrap" role="group" aria-label="Alinhar">
            {([['al-esq', AlignStartVertical], ['al-cx', AlignCenterVertical], ['al-dir', AlignEndVertical], ['al-topo', AlignStartHorizontal], ['al-cy', AlignCenterHorizontal], ['al-base', AlignEndHorizontal],
              ...(boxes > 2 ? [['dist-x', AlignHorizontalDistributeCenter], ['dist-y', AlignVerticalDistributeCenter]] as const : [])] as const).map(([id, Icon]) => (
              <button key={id} type="button" aria-label={act[id].nome} title={act[id].nome} onClick={act[id].run}><Icon size={16} /></button>
            ))}
          </div>
        </Section>
      )}
      {picks.length === 1 && <Target el={picks[0]} />}
      <Section title="Opacidade">
        <div className="row"><input type="range" min={10} max={100} step={5} aria-label="Opacidade" value={Math.round((val('opacity') ?? 1) * 100)} onChange={(e) => applyStyle({ opacity: +e.target.value / 100 })} /><output>{val('opacity') === null ? '' : `${Math.round(val('opacity')! * 100)}%`}</output></div>
      </Section>
    </aside>
    </>
  )
}
