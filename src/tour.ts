import { newBoard } from './boards'
import { setPrefs } from './state/prefs'
import { get, set } from './state/store'
import { tr } from './i18n'

/** Id do board de treino, para o tutorial saber voltar a ele. */
export let trainingId = ''
/** Abre um board de treino e começa. O desenho feito ali é de verdade e fica guardado. */
export async function startTour() {
  set({ dialog: null })
  await newBoard('', [], tr('Treino'))
  if (get().view !== 'board') return
  trainingId = get().doc.id
  setPrefs({ tour: 'visto' })
  set({ tour: 0 })
}
export const endTour = () => set({ tour: null })
