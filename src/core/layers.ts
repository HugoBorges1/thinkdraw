import type { El, Layer, Page } from './types'
import { tr } from '../i18n'

const id = () => crypto.randomUUID().slice(0, 12)
export const newLayer = (name: string): Layer => ({ id: id(), name })
const first = (): Layer => ({ id: 'base', name: tr('Camada 1') })

/** Dá para selecionar e mudar: nem o elemento nem a camada dele estão bloqueados ou ocultos. */
export const isFree = (e: El) => !e.locked && !e.held && !e.off
export const usable = (l: Layer) => !l.hidden && !l.locked

/**
 * Deixa a página coerente com as camadas: todo elemento pertence a uma, a ordem de desenho segue a ordem delas
 * e cada elemento sabe se está oculto (`off`) ou preso (`held`). O resto do app só consulta essas marcas.
 * Conectores somem junto com as formas que ligam. Devolve a mesma página quando nada muda.
 */
export function settle(page: Page, active?: string): Page {
  const layers = page.layers?.length ? page.layers : [first()], rank = new Map(layers.map((l, i) => [l.id, i]))
  const home = active && rank.has(active) ? active : layers[0].id
  const layerOf = (e: El) => (e.layer && rank.has(e.layer) ? e.layer : home), at = (e: El) => layers[rank.get(layerOf(e))!]
  const gone = new Set(page.elements.filter((e) => e.hidden || at(e).hidden).map((e) => e.id))
  let same = true, sorted = true, last = 0
  const elements = page.elements.map((e) => {
    const layer = layerOf(e), l = at(e), held = !!l.locked
    const off = gone.has(e.id) || (e.type === 'link' && ((!!e.a.id && gone.has(e.a.id)) || (!!e.b.id && gone.has(e.b.id))))
    const r = rank.get(layer)!
    if (r < last) sorted = false
    last = r
    if (e.layer === layer && !!e.off === off && !!e.held === held) return e
    same = false
    return { ...e, layer, off: off || undefined, held: held || undefined }
  })
  if (same && sorted && page.layers === layers) return page
  // A ordenação é estável: dentro da camada, a ordem de quem está na frente não muda.
  if (!sorted) elements.sort((a, b) => rank.get(a.layer!)! - rank.get(b.layer!)!)
  return { ...page, layers, elements: same && sorted ? page.elements : elements }
}
