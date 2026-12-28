import { keyOf } from '../keys'
import { usePrefs } from '../state/prefs'
import { elementsOf, useApp, type State } from '../state/store'

/** O que dá para fazer agora, em uma linha. */
function hintFor(s: State): string {
  const k = (id: string, does: string) => { const key = keyOf(id); return key ? ` ${key} ${does}.` : '' }
  if (s.editing) return elementsOf(s).find((e) => e.id === s.editing)?.type === 'link' ? 'Escreva o rótulo. Enter ou Esc termina.' : 'Escreva à vontade. Enter pula linha, Esc termina.'
  switch (s.tool) {
    case 'shape': return 'Arraste na folha para desenhar. Um clique cria no tamanho padrão. Shift mantém a proporção.'
    case 'link': return 'Arraste de uma forma até outra. Soltar no vazio deixa a ponta livre.'
    case 'line': return 'Arraste para traçar. Shift deixa a linha reta em 15 graus.'
    case 'draw': return 'Desenhe à vontade. Esc volta para a seleção.'
    case 'text': return 'Clique onde quer escrever.'
    case 'eraser': return 'Passe por cima do que quer apagar. O que está bloqueado fica.'
    case 'hand': return 'Arraste para mover a folha. Esc volta para a seleção.'
  }
  const picks = elementsOf(s).filter((e) => s.selection.includes(e.id))
  if (picks.length > 1) return `${picks.length} selecionados.${k('agrupar', 'agrupa')}${k('duplicar', 'duplica')}${k('apagar', 'apaga')}`
  const one = picks[0]
  if (one?.locked) return `Bloqueado.${k('bloquear', 'desbloqueia')}`
  if (one?.type === 'link') return `Arraste as pontas para religar ou o meio para dobrar.${k('editar-texto', 'escreve um rótulo')}`
  if (one?.type === 'board') return `Duplo clique abre este board.${k('seguir', 'também')}`
  if (one) return `Passe o mouse num dos círculos para criar outra ligada.${k('editar-texto', 'escreve')} Alt ao arrastar copia.`
  return `Clique para selecionar, arraste no vazio para cercar, duplo clique para escrever.${k('comandos', 'busca qualquer coisa')}`
}
export function Hint() {
  const on = usePrefs((p) => p.hints)
  usePrefs((p) => p.keys)
  const text = useApp(hintFor)
  return on ? <p className="hintbar" role="status">{text}</p> : <span className="hintbar" />
}
