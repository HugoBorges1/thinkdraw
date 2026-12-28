import { Plus, RotateCcw, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ACTIONS, act } from '../actions'
import { actionOf, assign, comboOf, isCustom, keyLabel, keysOf, refusal, resetKeys, unassign } from '../keys'
import { usePrefs } from '../state/prefs'
import { HISTORY, PANELS, TOOLS_SIGNS, type Sign } from './signs'

const ROWS = [
  ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Delete'],
  ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
]
const US: Record<string, string> = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' }
const MODS = ['', 'Shift+', 'Ctrl+', 'Ctrl+Shift+', 'Ctrl+Alt+'] as const
/** Nomes curtos, os mesmos da barra lateral, para caber na tecla. */
const SHORT: Record<string, string> = { ...Object.fromEntries([...PANELS, ...Object.values(TOOLS_SIGNS), ...Object.values(HISTORY)].flatMap((s: Sign) => (s.acao ? [[s.acao, s.nome]] : []))), selecionar: 'Seleção', 'forma-rounded': 'Redondo', 'forma-database': 'Banco', 'forma-note': 'Nota', ajuda: 'Ajuda', 'editar-texto': 'Escrever', comandos: 'Buscar', 'ver-tudo': 'Ver tudo', 'ver-selecao': 'Ver seleção', malha: 'Malha', encaixe: 'Encaixe', tema: 'Tema', sons: 'Sons', portal: 'Portal', ligar: 'Ligar', 'salvar-como': 'Cópia em', exportar: 'Exportar', inicio: 'Boards', novo: 'Novo', abrir: 'Abrir', tudo: 'Tudo', 'copiar-png': 'Imagem', 'organizar-lr': 'Arrumar', bloquear: 'Bloquear', 'zoom-100': '100%', 'camada-nova': 'Nova camada', atalhos: 'Atalhos', seguir: 'Abrir ligado', 'copiar-estilo': 'Copiar estilo', 'colar-estilo': 'Colar estilo' }
type Layout = { get(code: string): string | undefined }
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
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
  const list = useMemo(() => ACTIONS.filter((a) => { const t = plain(`${a.nome} ${a.grupo} ${keysOf(a.id).join(' ')}`); return words.every((w) => t.includes(w)) }), [q, custom])
  const start = (id: string, at: number | null) => { setClash(null); setNo(''); setRec({ id, at }) }
  const jump = (id: string) => { setQ(''); requestAnimationFrame(() => { const el = document.getElementById(`tecla-${id}`); el?.scrollIntoView({ block: 'center' }); el?.querySelector('button')?.focus() }) }
  return (
    <>
      <p className="hint">Veja no teclado o que cada tecla faz. Para trocar, clique na tecla de uma ação na lista abaixo e aperte a combinação nova.</p>
      <div className="choice" role="group" aria-label="Junto com">{MODS.map((m) => <button key={m} type="button" aria-pressed={mod === m} onClick={() => setMod(m)}>{m ? m.replace(/\+$/, '').replaceAll('+', ' + ') : 'Tecla sozinha'}</button>)}</div>
      <div className="keyboard" aria-label="Teclado">
        {ROWS.map((row, i) => (
          <div key={i}>{row.map((code) => {
            const cap = label(code), id = actionOf(mod + cap), a = id ? act[id] : undefined
            return <button key={code} type="button" className={a ? 'on' : ''} disabled={!a} title={a ? `${a.nome}\n${a.grupo}` : undefined} data-tecla={a ? keyLabel(mod + cap) : undefined} onClick={() => a && jump(a.id)}><b>{cap === 'Backspace' ? 'Back' : keyLabel(cap)}</b>{a && <small lang="pt-BR">{SHORT[a.id] ?? a.nome.replace(/…$|\s*\(.*\)$/g, '')}</small>}</button>
          })}</div>
        ))}
      </div>
      <div className="set-row">
        <label className="find"><Search size={15} /><input type="search" placeholder="Buscar ação ou tecla" aria-label="Buscar ação ou tecla" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button type="button" className="soft" disabled={!Object.keys(custom).length} onClick={() => resetKeys()}><RotateCcw size={13} />Voltar todos</button>
      </div>
      {GROUPS.map((g) => {
        const rows = list.filter((a) => a.grupo === g)
        return rows.length ? (
          <section key={g} className="bindings">
            <h2>{g}</h2>
            {rows.map((a) => {
              const keys = keysOf(a.id), mine = rec?.id === a.id
              return (
                <div key={a.id} id={`tecla-${a.id}`} className={mine ? 'rec' : ''}>
                  <span>{a.nome.replace(/…$/, '')}</span>
                  <div className="caps">
                    {keys.map((k, i) => mine && rec.at === i
                      ? <em key={k}>Aperte as teclas…</em>
                      : <span key={k} className="cap"><button type="button" aria-label={`Trocar ${keyLabel(k)} de ${a.nome}`} title="Trocar esta tecla" onClick={() => start(a.id, i)}>{keyLabel(k)}</button><button type="button" aria-label={`Tirar ${keyLabel(k)} de ${a.nome}`} onClick={() => unassign(a.id, k)}><X size={11} /></button></span>)}
                    {mine && rec.at === null ? <em>Aperte as teclas…</em> : <button type="button" className="add" aria-label={`Dar uma tecla a ${a.nome}`} title={keys.length ? 'Mais uma tecla' : 'Escolher tecla'} onClick={() => start(a.id, null)}><Plus size={13} />{!keys.length && 'Escolher'}</button>}
                    {isCustom(a.id) && !mine && <button type="button" className="add" aria-label={`Voltar ${a.nome} à tecla original`} title="Voltar à original" onClick={() => resetKeys(a.id)}><RotateCcw size={12} /></button>}
                  </div>
                  {mine && (clash || no) && (
                    <p role="alert">{no || <>{keyLabel(clash!.combo)} já faz “{act[clash!.other]?.nome.replace(/…$/, '')}”. <button type="button" className="link" onClick={() => { assign(rec.id, clash!.combo, rec.at); setRec(null); setClash(null) }}>Usar aqui e tirar de lá</button></>}</p>
                  )}
                </div>
              )
            })}
          </section>
        ) : null
      })}
      {!list.length && <p className="hint">Nenhuma ação com esse nome ou tecla.</p>}
      <p className="hint">Esc, Tab, Espaço e as setas têm função fixa. Os gestos de mouse estão na Central de ajuda.</p>
    </>
  )
}
