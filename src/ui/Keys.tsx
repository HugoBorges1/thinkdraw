import { Plus, RotateCcw, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ACTIONS, act, type Action } from '../actions'
import { plain } from '../core/text'
import { actionOf, assign, comboOf, isCustom, keyLabel, keysOf, refusal, resetKeys, unassign } from '../keys'
import { usePrefs } from '../state/prefs'
import { HISTORY, PANELS, TOOLS_SIGNS, type Sign } from './signs'
import { locale, mark, tr } from '../i18n'

const ROWS = [
  ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Delete'],
  ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
]
const US: Record<string, string> = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' }
const MODS = ['', 'Shift+', 'Ctrl+', 'Ctrl+Shift+', 'Ctrl+Alt+'] as const
/** Nomes curtos para caber na tecla: os da barra lateral e mais estes. */
const SHORT: Record<string, string> = { selecionar: mark('Cursor'), seta: mark('Seta'), 'forma-rect': mark('Caixa'), 'forma-rounded': mark('Redondo'), 'forma-database': mark('Banco'), 'forma-note': mark('Nota'), ajuda: mark('Ajuda'), 'editar-texto': mark('Escrever'), comandos: mark('Buscar'), 'ver-tudo': mark('Ver tudo'), 'ver-selecao': mark('Ver seleção'), malha: mark('Malha'), encaixe: mark('Encaixe'), tema: mark('Tema'), sons: mark('Sons'), portal: mark('Portal'), ligar: mark('Ligar'), 'salvar-como': mark('Cópia em'), exportar: mark('Exportar'), inicio: mark('Boards'), novo: mark('Novo'), abrir: mark('Abrir'), tudo: mark('Tudo'), 'copiar-png': mark('Imagem'), 'organizar-lr': mark('Arrumar'), bloquear: mark('Bloquear'), 'camada-nova': mark('Nova camada'), atalhos: mark('Atalhos'), seguir: mark('Abrir ligado'), 'copiar-estilo': mark('Copiar estilo'), 'colar-estilo': mark('Colar estilo') }
const SIGNS: Sign[] = [...PANELS, ...Object.values(TOOLS_SIGNS), ...Object.values(HISTORY)]
const shortName = (a: Action) => (a.id === 'zoom-100' ? tr('100%') : SHORT[a.id] ? tr(SHORT[a.id]) : SIGNS.find((s) => s.acao === a.id)?.nome ?? a.nome.replace(/…$|\s*\(.*\)$/g, ''))
type Layout = { get(code: string): string | undefined }
const GROUPS = [...new Set(ACTIONS.map((a) => a.grupo))]

export function Keys() {
  const custom = usePrefs((p) => p.keys), [mod, setMod] = useState<(typeof MODS)[number]>(''), [layout, setLayout] = useState<Layout | null>(null), [q, setQ] = useState('')
  const [rec, setRec] = useState<{ id: string; at: number | null } | null>(null), [clash, setClash] = useState<{ combo: string; other: string } | null>(null), [no, setNo] = useState('')
  // As letras impressas seguem o teclado de verdade: ABNT2, US ou outro.
  useEffect(() => { void (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Layout> } }).keyboard?.getLayoutMap().then(setLayout, () => {}) }, [])
  useEffect(() => {
    if (!rec) return
    const down = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopImmediatePropagation()
      if (e.key === 'Escape') { setRec(null); setClash(null); setNo(''); return }
      const combo = comboOf(e)
      if (!combo) return
      const why = refusal(combo)
      if (why) { setNo(why); setClash(null); return }
      setNo('')
      const other = actionOf(combo)
      if (other && other !== rec.id) { setClash({ combo, other }); return }
      assign(rec.id, combo, rec.at); setRec(null)
    }
    addEventListener('keydown', down, true)
    return () => removeEventListener('keydown', down, true)
  }, [rec])
  const label = (code: string) => { const c = layout?.get(code) ?? US[code]; return code.startsWith('Digit') ? code[5] : c ? c.toUpperCase() : code.replace('Key', '') }
  const words = plain(q).split(/\s+/).filter(Boolean)
  const list = useMemo(() => ACTIONS.filter((a) => { const t = plain(`${a.nome} ${tr(a.grupo)} ${keysOf(a.id).join(' ')}`); return words.every((w) => t.includes(w)) }), [q, custom])
  const start = (id: string, at: number | null) => { setClash(null); setNo(''); setRec({ id, at }) }
  const jump = (id: string) => { setQ(''); requestAnimationFrame(() => { const el = document.getElementById(`tecla-${id}`); el?.scrollIntoView({ block: 'center' }); el?.querySelector('button')?.focus() }) }
  return (
    <>
      <p className="hint">{tr('Veja no teclado o que cada tecla faz. Para trocar, clique na tecla de uma ação na lista abaixo e aperte a combinação nova.')}</p>
      <div className="choice" role="group" aria-label={tr('Junto com')}>{MODS.map((m) => <button key={m} type="button" aria-pressed={mod === m} onClick={() => setMod(m)}>{m ? m.replace(/\+$/, '').replaceAll('+', ' + ') : tr('Tecla sozinha')}</button>)}</div>
      <div className="keyboard" aria-label={tr('Teclado')}>
        {ROWS.map((row, i) => (
          <div key={i}>{row.map((code) => {
            const cap = label(code), id = actionOf(mod + cap), a = id ? act[id] : undefined
            return <button key={code} type="button" className={a ? 'on' : ''} disabled={!a} title={a ? `${a.nome}\n${tr(a.grupo)}` : undefined} data-tecla={a ? keyLabel(mod + cap) : undefined} onClick={() => a && jump(a.id)}><b>{cap === 'Backspace' ? 'Back' : keyLabel(cap)}</b>{a && <small lang={locale()}>{shortName(a)}</small>}</button>
          })}</div>
        ))}
      </div>
      <div className="set-row">
        <label className="find"><Search size={15} /><input type="search" placeholder={tr('Buscar ação ou tecla')} aria-label={tr('Buscar ação ou tecla')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button type="button" className="soft" disabled={!Object.keys(custom).length} onClick={() => resetKeys()}><RotateCcw size={13} />{tr('Voltar todos')}</button>
      </div>
      {GROUPS.map((g) => {
        const rows = list.filter((a) => a.grupo === g)
        return rows.length ? (
          <section key={g} className="bindings">
            <h2>{tr(g)}</h2>
            {rows.map((a) => {
              const keys = keysOf(a.id), mine = rec?.id === a.id
              return (
                <div key={a.id} id={`tecla-${a.id}`} className={mine ? 'rec' : ''}>
                  <span>{a.nome.replace(/…$/, '')}</span>
                  <div className="caps">
                    {keys.map((k, i) => mine && rec.at === i
                      ? <em key={k}>{tr('Aperte as teclas…')}</em>
                      : <span key={k} className="cap"><button type="button" aria-label={tr('Trocar {tecla} de {nome}', { tecla: keyLabel(k), nome: a.nome })} title={tr('Trocar esta tecla')} onClick={() => start(a.id, i)}>{keyLabel(k)}</button><button type="button" aria-label={tr('Tirar {tecla} de {nome}', { tecla: keyLabel(k), nome: a.nome })} onClick={() => unassign(a.id, k)}><X size={11} /></button></span>)}
                    {mine && rec.at === null ? <em>{tr('Aperte as teclas…')}</em> : <button type="button" className="add" aria-label={tr('Dar uma tecla a {nome}', { nome: a.nome })} title={keys.length ? tr('Mais uma tecla') : tr('Escolher tecla')} onClick={() => start(a.id, null)}><Plus size={13} />{!keys.length && tr('Escolher')}</button>}
                    {isCustom(a.id) && !mine && <button type="button" className="add" aria-label={tr('Voltar {nome} à tecla original', { nome: a.nome })} title={tr('Voltar à original')} onClick={() => resetKeys(a.id)}><RotateCcw size={12} /></button>}
                  </div>
                  {mine && (clash || no) && (
                    <p role="alert">{no || <>{tr('{tecla} já faz “{nome}”.', { tecla: keyLabel(clash!.combo), nome: act[clash!.other]?.nome.replace(/…$/, '') })} <button type="button" className="link" onClick={() => { assign(rec.id, clash!.combo, rec.at); setRec(null); setClash(null) }}>{tr('Usar aqui e tirar de lá')}</button></>}</p>
                  )}
                </div>
              )
            })}
          </section>
        ) : null
      })}
      {!list.length && <p className="hint">{tr('Nenhuma ação com esse nome ou tecla.')}</p>}
      <p className="hint">{tr('Esc, Tab, Espaço e as setas têm função fixa. Os gestos de mouse estão na Central de ajuda.')}</p>
    </>
  )
}
