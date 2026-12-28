import { keyOf } from '../keys'
import { usePrefs } from '../state/prefs'
import { elementsOf, useApp, type State } from '../state/store'
import { mark, tr } from '../i18n'

/** O que dá para fazer agora, em uma linha. */
function hintFor(s: State): string {
  // Sem tecla, a frase que a cita não aparece.
  const k = (id: string, does: string) => { const tecla = keyOf(id); return tecla ? ` ${tr(does, { tecla })}` : '' }
  if (s.editing) return elementsOf(s).find((e) => e.id === s.editing)?.type === 'link' ? tr('Escreva o rótulo. Enter ou Esc termina.') : tr('Escreva à vontade. Enter pula linha, Esc termina.')
  switch (s.tool) {
    case 'shape': return tr('Arraste na folha para desenhar. Um clique cria no tamanho padrão. Shift mantém a proporção.')
    case 'link': return tr('Arraste de uma forma até outra. Soltar no vazio deixa a ponta livre.')
    case 'line': return tr('Arraste para traçar. Shift deixa a linha reta em 15 graus.')
    case 'draw': return tr('Desenhe à vontade. Esc volta para a seleção.')
    case 'text': return tr('Clique onde quer escrever.')
    case 'eraser': return tr('Passe por cima do que quer apagar. O que está bloqueado fica.')
    case 'hand': return tr('Arraste para mover a folha. Esc volta para a seleção.')
  }
  const picks = elementsOf(s).filter((e) => s.selection.includes(e.id))
  if (picks.length > 1) return tr('{n} selecionados.', { n: picks.length }) + k('agrupar', mark('{tecla} agrupa.')) + k('duplicar', mark('{tecla} duplica.')) + k('apagar', mark('{tecla} apaga.'))
  const one = picks[0]
  if (one?.locked) return tr('Bloqueado.') + k('bloquear', mark('{tecla} desbloqueia.'))
  if (one?.type === 'link') return tr('Arraste as pontas para religar ou o meio para dobrar.') + k('editar-texto', mark('{tecla} escreve um rótulo.'))
  if (one?.type === 'board') return tr('Duplo clique abre este board.') + k('seguir', mark('{tecla} também.'))
  if (one) return `${tr('Passe o mouse num dos círculos para criar outra ligada.')}${k('editar-texto', mark('{tecla} escreve.'))} ${tr('Alt ao arrastar copia.')}`
  return tr('Clique para selecionar, arraste no vazio para cercar, duplo clique para escrever.') + k('comandos', mark('{tecla} busca qualquer coisa.'))
}
export function Hint() {
  const on = usePrefs((p) => p.hints)
  usePrefs((p) => p.keys)
  const text = useApp(hintFor)
  return on ? <p className="hintbar" role="status">{text}</p> : <span className="hintbar" />
}
