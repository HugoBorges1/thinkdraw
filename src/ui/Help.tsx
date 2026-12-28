import { GraduationCap, Keyboard } from 'lucide-react'
import { useState } from 'react'
import { keyOf } from '../keys'
import { set } from '../state/store'
import { startTour } from '../tour'
import { rich } from './rich'
import { BOARDS_SIGNS, HISTORY, ON_SHEET, PANELS, TOOLS_SIGNS, type Sign } from './signs'
import { mark, tr } from '../i18n'

const HOW: [string, string][] = [
  [mark('Criar e ligar formas'), mark('Escolha uma forma na barra ou aperte [[forma-rect]] e arraste na folha. Depois, passe o mouse num dos círculos em volta dela: o + cria outra igual já ligada, e o botão ao lado deixa escolher qual.')],
  [mark('Escrever'), mark('Com a forma selecionada, [[editar-texto]] abre o texto. Um duplo clique no vazio cria um texto solto. Setas também aceitam rótulo.')],
  [mark('Mudar a aparência'), mark('Selecione algo e o painel da direita mostra acabamento, espessura, cores e fonte. [[copiar-estilo]] copia o estilo e [[colar-estilo]] aplica em outro lugar.')],
  [mark('Andar pela folha'), mark('A rodinha do mouse move; com Ctrl, aproxima. Segure Espaço e arraste para ir a qualquer lado. [[ver-tudo]] mostra o desenho inteiro.')],
  [mark('Organizar um desenho grande'), mark('Agrupe com [[agrupar]], separe em camadas com [[camadas]] ou deixe o app arrumar tudo com [[organizar-lr]].')],
  [mark('Desenhar escrevendo'), mark('[[diagrama]] abre uma janela em que `Site -> API` vira duas caixas ligadas. Fluxogramas Mermaid também funcionam.')],
  [mark('Ligar um board a outro'), mark('[[portal]] põe um board dentro do outro. [[ligar]] faz uma forma abrir outro board. Em Boards, o Mapa mostra todas as conexões.')],
  [mark('Guardar e exportar'), mark('Boards se salvam sozinhos. [[exportar]] gera PNG, SVG ou PDF, e [[copiar-png]] copia como imagem para colar em outro programa.')],
  [mark('Achar qualquer coisa'), mark('[[comandos]] busca comandos, formas, boards e textos dentro dos desenhos. Se esquecer onde algo fica, comece por aqui.')],
]
const GESTURES: [string, string][] = [
  [mark('Segurar Espaço ou o botão do meio e arrastar'), mark('Move a folha')], [mark('Ctrl + rodinha'), mark('Aproxima e afasta')], [mark('Duplo clique no vazio'), mark('Escreve um texto')], [mark('Duplo clique numa forma'), mark('Edita o texto dela')], [mark('Duplo clique num portal'), mark('Abre o outro board')],
  [mark('Arrastar no vazio'), mark('Cerca e seleciona')], [mark('Shift + clique'), mark('Soma à seleção')], [mark('Alt ao arrastar'), mark('Deixa uma cópia no lugar')], [mark('Ctrl ao arrastar'), mark('Ignora o encaixe')], [mark('Shift ao desenhar'), mark('Mantém a proporção')], [mark('Botão direito'), mark('Mostra o que dá para fazer ali')],
]

function Signs({ title, list }: { title: string; list: Sign[] }) {
  return <section><h2>{title}</h2><ul className="signs">{list.map((s) => <li key={s.nome}><i>{s.icon}</i><div><strong>{s.nome}{s.acao && keyOf(s.acao) && <kbd>{keyOf(s.acao)}</kbd>}</strong><span>{s.sobre}</span></div></li>)}</ul></section>
}

export function Help() {
  const [tab, setTab] = useState<'como' | 'signos' | 'gestos'>('como')
  return (
    <div className="help">
      <div className="help-top">
        <div className="choice" role="tablist" aria-label={tr('Ajuda')}>{([['como', tr('Como fazer')], ['signos', tr('Símbolos')], ['gestos', tr('Mouse')]] as const).map(([id, n]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{n}</button>)}</div>
        <button type="button" className="soft" onClick={() => set({ dialog: 'ajustes', tab: 'atalhos' })}><Keyboard size={15} />{tr('Atalhos')}</button>
        <button type="button" className="primary" onClick={() => void startTour()}><GraduationCap size={16} />{tr('Fazer o tutorial')}</button>
      </div>
      <div className="help-body" key={tab}>
        {tab === 'como' && <div className="how">{HOW.map(([title, body]) => <section key={title}><h3>{tr(title)}</h3><p>{rich(tr(body))}</p></section>)}</div>}
        {tab === 'signos' && <><Signs title={tr('Painéis')} list={PANELS} /><Signs title={tr('Ferramentas')} list={[...Object.values(TOOLS_SIGNS), ...Object.values(HISTORY)]} /><Signs title={tr('Em volta do que está selecionado')} list={ON_SHEET} /><Signs title={tr('Boards e camadas')} list={BOARDS_SIGNS} /></>}
        {tab === 'gestos' && <dl>{GESTURES.map(([k, v]) => <div key={k}><dt>{tr(v)}</dt><dd>{tr(k)}</dd></div>)}</dl>}
      </div>
    </div>
  )
}
