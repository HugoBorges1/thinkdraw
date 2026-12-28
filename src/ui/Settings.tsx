import { Accessibility, FolderOpen, Grid3x3, Info, Keyboard, Palette, Play, RotateCcw, SlidersHorizontal, Trash2, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { attempt, chooseRoot, message } from '../boards'
import { bridge } from '../bridge'
import { DEFAULTS, prefs, setPrefs, setSound, usePrefs } from '../state/prefs'
import { keyOf } from '../keys'
import { set, toast, useApp, type SettingsTab } from '../state/store'
import { Access } from './Access'
import { Keys } from './Keys'
import { hush, play, playOpening } from '../sound/engine'
import { EVENTS, EVENT_IDS, kitEvents, KITS, soundName, type Choice, type EventId, type KitId, type Tuning } from '../sound/events'
import { addMine, readMine, removeMine, useMine } from '../sound/mine'
import { OPENINGS, RECIPES, type OpeningId, type SoundId } from '../sound/synth'

const TABS: [SettingsTab, string, typeof Info][] = [['aparencia', 'Aparência', Palette], ['acesso', 'Acessibilidade', Accessibility], ['quadro', 'Folha', Grid3x3], ['sons', 'Sons', Volume2], ['atalhos', 'Atalhos', Keyboard], ['boards', 'Boards', FolderOpen], ['sobre', 'Sobre', Info]]

export function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <div className="set-row"><div><strong>{title}</strong>{hint && <p className="hint">{hint}</p>}</div>{children}</div>
}
export function Switch({ label, on, change }: { label: string; on: boolean; change: (v: boolean) => void }) {
  return <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => change(!on)}><i /></button>
}
export function Seg<T extends string>({ label, value, options, change }: { label: string; value: T | null; options: [T, string][]; change: (v: T) => void }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(([v, n]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => change(v)}>{n}</button>)}</div>
}

export function Settings() {
  const tab = useApp((s) => s.tab), go = (tab: SettingsTab) => set({ tab })
  return (
    <div className="settings">
      <nav role="tablist" aria-label="Configurações" aria-orientation="vertical">
        {TABS.map(([id, nome, Icon]) => <button key={id} type="button" role="tab" id={`aj-${id}`} aria-selected={tab === id} onClick={() => go(id)}><Icon size={16} />{nome}</button>)}
      </nav>
      <div className="set-body" role="tabpanel" aria-labelledby={`aj-${tab}`} key={tab}>
        {tab === 'aparencia' ? <Look /> : tab === 'quadro' ? <Canvas /> : tab === 'sons' ? <Sounds /> : tab === 'acesso' ? <Access /> : tab === 'atalhos' ? <Keys /> : tab === 'boards' ? <Boards /> : <About />}
      </div>
    </div>
  )
}

function Look() {
  const p = usePrefs()
  return (
    <>
      <Row title="Tema" hint={keyOf('tema') ? `${keyOf('tema')} alterna a qualquer momento.` : undefined}><Seg label="Tema" value={p.theme} options={[['perola', 'Pérola'], ['noite', 'Noite'], ['sistema', 'Do Windows']]} change={(theme) => setPrefs({ theme })} /></Row>
      <Row title="Nomes na barra lateral" hint="O nome de cada ferramenta embaixo do símbolo. Em janelas baixas, some para caber."><Switch label="Nomes na barra lateral" on={p.names} change={(names) => setPrefs({ names })} /></Row>
      <Row title="Dica no rodapé" hint="Diz o que dá para fazer com a ferramenta ou a seleção atual."><Switch label="Dica no rodapé" on={p.hints} change={(hints) => setPrefs({ hints })} /></Row>
      <Row title="Animações" hint="Reduzidas trocam os movimentos por mudanças imediatas."><Seg label="Animações" value={p.motion} options={[['completas', 'Completas'], ['reduzidas', 'Reduzidas'], ['sistema', 'Do Windows']]} change={(motion) => setPrefs({ motion })} /></Row>
      <Row title="Transparência" hint="Painéis translúcidos, com o desenho aparecendo por trás."><Switch label="Transparência" on={p.glass} change={(glass) => setPrefs({ glass })} /></Row>
      <Row title="Névoa em movimento" hint="A lua e a névoa da tela inicial."><Switch label="Névoa em movimento" on={p.mist} change={(mist) => setPrefs({ mist })} /></Row>
      <Row title="Cena de abertura" hint="A lâmpada que se desenha ao abrir o app."><Switch label="Cena de abertura" on={p.splash} change={(splash) => setPrefs({ splash })} /></Row>
    </>
  )
}

function Canvas() {
  const p = usePrefs()
  return (
    <>
      <Row title="Malha" hint={`Pontos de apoio no fundo da folha. ${keyOf('malha')}`}><Switch label="Malha" on={p.grid} change={(grid) => setPrefs({ grid })} /></Row>
      <Row title="Encaixe" hint={`Alinha com a malha e com as outras formas. Ctrl ao arrastar ignora. ${keyOf('encaixe')}`}><Switch label="Encaixe" on={p.snap} change={(snap) => setPrefs({ snap })} /></Row>
      <Row title="Rodinha do mouse" hint={p.wheel === 'zoom' ? 'Gira para aproximar. Com Ctrl, move a folha.' : 'Gira para mover a folha. Com Ctrl, aproxima.'}><Seg label="Rodinha do mouse" value={p.wheel} options={[['mover', 'Move'], ['zoom', 'Aproxima']]} change={(wheel) => setPrefs({ wheel })} /></Row>
      <Row title="Acabamento inicial" hint="Com que traço as formas novas começam."><Seg label="Acabamento inicial" value={p.finish} options={[['rascunho', 'Rascunho'], ['caneta', 'Caneta'], ['tecnico', 'Técnico']]} change={(finish) => setPrefs({ finish })} /></Row>
    </>
  )
}

function Boards() {
  const lib = useApp((s) => s.lib)
  return (
    <>
      <Row title="Pasta dos boards" hint={lib?.root ?? 'Pasta indisponível'}><div className="set-actions"><button type="button" className="soft" disabled={!lib} onClick={() => void attempt(() => bridge.openRoot())}>Abrir a pasta</button><button type="button" className="soft" onClick={() => void chooseRoot()}>Usar outra…</button></div></Row>
      <p className="hint">Cada board é um arquivo e cada coleção é uma subpasta. Seus ícones e fontes ficam na mesma pasta, então copiar a pasta leva tudo junto.</p>
    </>
  )
}

function About() {
  return (
    <>
      <Row title="ThinkDraw" hint={`Versão ${__VERSION__}. Código aberto, licença MIT.`}><a className="soft" href="https://github.com/HugoBorges1/thinkdraw" target="_blank" rel="noreferrer">Ver no GitHub</a></Row>
      <p className="hint">Os sons e a música de abertura são calculados pelo próprio app, sem nenhuma gravação.</p>
      <p className="hint">Interface em Titan Stele, da xType. Textos em Barlow. As demais licenças estão em LICENCAS-DE-TERCEIROS.txt, na pasta do programa.</p>
      <Row title="Voltar tudo ao padrão" hint="Aparência, acessibilidade, folha, sons e atalhos. Seus boards não mudam."><button type="button" className="soft" onClick={() => { setPrefs({ ...DEFAULTS, tour: 'visto' }); toast('Configurações de volta ao padrão') }}>Restaurar</button></Row>
    </>
  )
}

const TYPES = [...new Set(Object.values(RECIPES).map((r) => r.tipo))]
const percent = (v: number) => `${Math.round(v * 100)}%`
function Slider({ label, value, min, max, step, show, change, done }: { label: string; value: number; min: number; max: number; step: number; show: string; change: (v: number) => void; done?: () => void }) {
  return <label className="slider"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => change(+e.target.value)} onPointerUp={done} onKeyUp={(e) => e.key.startsWith('Arrow') && done?.()} /><output>{show}</output></label>
}

function Sounds() {
  const s = usePrefs((p) => p.sound), mine = useMine((m) => m.list), file = useRef<HTMLInputElement>(null), [open, setOpen] = useState<EventId | null>(null), waiting = useRef<EventId | null>(null)
  useEffect(() => { void attempt(readMine); return hush }, [])
  const tune = (id: EventId, t: Partial<Tuning>) => setSound({ kit: null, events: { ...prefs().sound.events, [id]: { ...prefs().sound.events[id], ...t } } })
  const hear = (id: EventId) => void play(prefs().sound.events[id])
  const bring = async (files: File[]) => {
    const target = waiting.current
    waiting.current = null
    for (const f of files) try {
      const m = await addMine(f)
      if (target) { tune(target, { sound: `meu:${m.id}`, volume: 0.7, pitch: 1, bright: 0, tail: 1 }); hear(target) } else toast(`${m.name} já pode ser usado nas interações`)
    } catch (e) { toast(message(e), true) }
  }
  return (
    <>
      <Row title="Efeitos sonoros" hint="Cliques, teclas e papel nas ações do app."><Switch label="Efeitos sonoros" on={s.on} change={(on) => setSound({ on })} /></Row>
      <Slider label="Volume geral" value={s.volume} min={0} max={1} step={0.05} show={percent(s.volume)} change={(volume) => setSound({ volume })} done={() => hear('botao')} />
      <section>
        <h2>Conjunto</h2>
        <div className="kits" role="radiogroup" aria-label="Conjunto de sons">
          {(Object.keys(KITS) as KitId[]).map((k) => <button key={k} type="button" role="radio" aria-checked={s.kit === k} data-som="" onClick={() => { setSound({ kit: k, events: kitEvents(k) }); (['botao', 'criar', 'ligar'] as const).forEach((e, i) => setTimeout(() => hear(e), i * 170)) }}><strong>{KITS[k].nome}</strong><small>{KITS[k].sobre}</small></button>)}
        </div>
        {!s.kit && <p className="hint">Você mudou alguns sons. Escolher um conjunto substitui as suas mudanças.</p>}
      </section>
      <section>
        <h2>Música de abertura</h2>
        <div className="set-row">
          <select aria-label="Música de abertura" value={s.opening} onChange={(e) => { const opening = e.target.value as OpeningId | 'nenhuma'; setSound({ opening }); if (opening === 'nenhuma') hush(); else playOpening(opening) }}>
            {(Object.keys(OPENINGS) as OpeningId[]).map((o) => <option key={o} value={o}>{OPENINGS[o].nome}: {OPENINGS[o].sobre.toLowerCase()}</option>)}<option value="nenhuma">Nenhuma</option>
          </select>
          <button type="button" className="icon-btn" data-som="" aria-label="Ouvir a música de abertura" disabled={s.opening === 'nenhuma'} onClick={() => s.opening !== 'nenhuma' && playOpening(s.opening)}><Play size={15} /></button>
        </div>
        <Slider label="Volume da música" value={s.openingVolume} min={0} max={1} step={0.05} show={percent(s.openingVolume)} change={(openingVolume) => setSound({ openingVolume })} />
      </section>
      {[...new Set(EVENT_IDS.map((e) => EVENTS[e].grupo))].map((g) => (
        <section key={g}>
          <h2>{g}</h2>
          {EVENT_IDS.filter((e) => EVENTS[e].grupo === g).map((id) => {
            const t = s.events[id], more = open === id, off = t.sound === 'nenhum'
            return (
              <div key={id} className={`sound ${more ? 'open' : ''}`} data-som="">
                <div>
                  <button type="button" className="icon-btn" aria-label={`Ouvir ${EVENTS[id].nome}`} disabled={off} onClick={() => hear(id)}><Play size={14} /></button>
                  <span>{EVENTS[id].nome}</span>
                  <select aria-label={`Som de ${EVENTS[id].nome}`} value={t.sound} onChange={(e) => {
                    if (e.target.value === 'trazer') { waiting.current = id; file.current!.click(); return }
                    tune(id, { sound: e.target.value as Choice }); hear(id)
                  }}>
                    <option value="nenhum">Nenhum</option>
                    {TYPES.map((k) => <optgroup key={k} label={k}>{(Object.keys(RECIPES) as SoundId[]).filter((r) => RECIPES[r].tipo === k).map((r) => <option key={r} value={r}>{RECIPES[r].nome}</option>)}</optgroup>)}
                    <optgroup label="Meus sons">{mine.map((m) => <option key={m.id} value={`meu:${m.id}`}>{m.name}</option>)}{t.sound.startsWith('meu:') && !mine.some((m) => `meu:${m.id}` === t.sound) && <option value={t.sound}>{soundName(t.sound, mine)}</option>}<option value="trazer">Trazer um arquivo…</option></optgroup>
                  </select>
                  <button type="button" className="icon-btn" aria-expanded={more} aria-label={`Ajustar ${EVENTS[id].nome}`} title="Ajustar" disabled={off} onClick={() => setOpen(more ? null : id)}><SlidersHorizontal size={14} /></button>
                </div>
                {more && !off && (
                  <div className="tuning">
                    <Slider label="Volume" value={t.volume} min={0} max={1.5} step={0.05} show={percent(t.volume)} change={(volume) => tune(id, { volume })} done={() => hear(id)} />
                    <Slider label="Tom" value={Math.log2(t.pitch) * 12} min={-12} max={12} step={0.5} show={`${t.pitch >= 1 ? '+' : ''}${(Math.log2(t.pitch) * 12).toFixed(1).replace('.', ',')}`} change={(v) => tune(id, { pitch: 2 ** (v / 12) })} done={() => hear(id)} />
                    <Slider label="Brilho" value={t.bright} min={-18} max={18} step={1} show={`${t.bright > 0 ? '+' : ''}${t.bright} dB`} change={(bright) => tune(id, { bright })} done={() => hear(id)} />
                    <Slider label="Duração" value={t.tail} min={0.3} max={2} step={0.05} show={percent(t.tail)} change={(tail) => tune(id, { tail })} done={() => hear(id)} />
                    <button type="button" className="soft" onClick={() => { const { kit } = prefs().sound, d = kitEvents(kit ?? 'crocante')[id]; tune(id, d); hear(id) }}><RotateCcw size={13} />Som original</button>
                  </div>
                )}
              </div>
            )
          })}
        </section>
      ))}
      <section>
        <h2>Meus sons</h2>
        {mine.map((m) => <div key={m.id} className="sound" data-som=""><div><button type="button" className="icon-btn" aria-label={`Ouvir ${m.name}`} onClick={() => void play({ sound: `meu:${m.id}`, volume: 0.8, pitch: 1, bright: 0, tail: 1 })}><Play size={14} /></button><span>{m.name}</span><button type="button" className="icon-btn" aria-label={`Apagar ${m.name}`} title="Apagar" onClick={() => void attempt(() => removeMine(m.id))}><Trash2 size={14} /></button></div></div>)}
        <input ref={file} type="file" hidden multiple accept=".wav,.mp3,.ogg,.m4a,.flac" onChange={(e) => { void bring([...(e.target.files ?? [])]); e.target.value = '' }} />
        <button type="button" className="soft" onClick={() => { waiting.current = null; file.current!.click() }}>Trazer sons do computador…</button>
        <p className="hint">WAV, MP3, OGG, M4A ou FLAC de até 3 MB. Só os primeiros 4 segundos tocam.</p>
      </section>
    </>
  )
}
