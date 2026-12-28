import { GraduationCap, Keyboard } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { act } from '../actions'
import { keyOf } from '../keys'
import { usePrefs } from '../state/prefs'
import { set } from '../state/store'
import { startTour } from '../tour'
import { BOARDS_SIGNS, HISTORY, ON_SHEET, PANELS, TOOLS_SIGNS, type Sign } from './signs'

/** Tecla de uma ação dentro de uma frase. Acompanha as trocas do usuário; sem tecla, mostra o nome do comando. */
export function K({ id }: { id: string }) {
  usePrefs((p) => p.keys)
  const k = keyOf(id)
  return k ? <kbd>{k}</kbd> : <b>{act[id].nome.replace(/…$/, '')}</b>
}

const HOW: [string, ReactNode][] = [
  ['Criar e ligar formas', <>Escolha uma forma na barra ou aperte <K id="forma-rect" /> e arraste na folha. Depois, passe o mouse num dos círculos em volta dela: o + cria outra igual já ligada, e o botão ao lado deixa escolher qual.</>],
  ['Escrever', <>Com a forma selecionada, <K id="editar-texto" /> abre o texto. Um duplo clique no vazio cria um texto solto. Setas também aceitam rótulo.</>],
  ['Mudar a aparência', <>Selecione algo e o painel da direita mostra acabamento, espessura, cores e fonte. <K id="copiar-estilo" /> copia o estilo e <K id="colar-estilo" /> aplica em outro lugar.</>],
  ['Andar pela folha', <>A rodinha do mouse move; com Ctrl, aproxima. Segure Espaço e arraste para ir a qualquer lado. <K id="ver-tudo" /> mostra o desenho inteiro.</>],
  ['Organizar um desenho grande', <>Agrupe com <K id="agrupar" />, separe em camadas com <K id="camadas" /> ou deixe o app arrumar tudo com <K id="organizar-lr" />.</>],
  ['Desenhar escrevendo', <><K id="diagrama" /> abre uma janela em que <code>Site -&gt; API</code> vira duas caixas ligadas. Fluxogramas Mermaid também funcionam.</>],
  ['Ligar um board a outro', <><K id="portal" /> põe um board dentro do outro. <K id="ligar" /> faz uma forma abrir outro board. Em Boards, o Mapa mostra todas as conexões.</>],
  ['Guardar e exportar', <>Boards se salvam sozinhos. <K id="exportar" /> gera PNG, SVG ou PDF, e <K id="copiar-png" /> copia como imagem para colar em outro programa.</>],
  ['Achar qualquer coisa', <><K id="comandos" /> busca comandos, formas, boards e textos dentro dos desenhos. Se esquecer onde algo fica, comece por aqui.</>],
]
const GESTURES: [string, string][] = [
  ['Segurar Espaço ou o botão do meio e arrastar', 'Move a folha'], ['Ctrl + rodinha', 'Aproxima e afasta'], ['Duplo clique no vazio', 'Escreve um texto'], ['Duplo clique numa forma', 'Edita o texto dela'], ['Duplo clique num portal', 'Abre o outro board'],
  ['Arrastar no vazio', 'Cerca e seleciona'], ['Shift + clique', 'Soma à seleção'], ['Alt ao arrastar', 'Deixa uma cópia no lugar'], ['Ctrl ao arrastar', 'Ignora o encaixe'], ['Shift ao desenhar', 'Mantém a proporção'], ['Botão direito', 'Mostra o que dá para fazer ali'],
]

function Signs({ title, list }: { title: string; list: Sign[] }) {
  return <section><h2>{title}</h2><ul className="signs">{list.map((s) => <li key={s.nome}><i>{s.icon}</i><div><strong>{s.nome}{s.acao && keyOf(s.acao) && <kbd>{keyOf(s.acao)}</kbd>}</strong><span>{s.sobre}</span></div></li>)}</ul></section>
}

export function Help() {
  const [tab, setTab] = useState<'como' | 'signos' | 'gestos'>('como')
  return (
    <div className="help">
      <div className="help-top">
        <div className="choice" role="tablist" aria-label="Ajuda">{([['como', 'Como fazer'], ['signos', 'Símbolos'], ['gestos', 'Mouse']] as const).map(([id, n]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{n}</button>)}</div>
        <button type="button" className="soft" onClick={() => set({ dialog: 'ajustes', tab: 'atalhos' })}><Keyboard size={15} />Atalhos</button>
        <button type="button" className="primary" onClick={() => void startTour()}><GraduationCap size={16} />Fazer o tutorial</button>
      </div>
      <div className="help-body" key={tab}>
        {tab === 'como' && <div className="how">{HOW.map(([t, body]) => <section key={t}><h3>{t}</h3><p>{body}</p></section>)}</div>}
        {tab === 'signos' && <><Signs title="Painéis" list={PANELS} /><Signs title="Ferramentas" list={[...Object.values(TOOLS_SIGNS), ...Object.values(HISTORY)]} /><Signs title="Em volta do que está selecionado" list={ON_SHEET} /><Signs title="Boards e camadas" list={BOARDS_SIGNS} /></>}
        {tab === 'gestos' && <dl>{GESTURES.map(([k, v]) => <div key={k}><dt>{v}</dt><dd>{k}</dd></div>)}</dl>}
      </div>
    </div>
  )
}
