import type { Theme } from './palette'

/** Cores ajustadas a cada tipo de visão. */
export type Vision = 'comum' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'cinza'
type Tones = Record<string, [traco: string, fundo: string, hachura: string]>

/**
 * Paletas para daltonismo. Foram buscadas por computador: cada cor passou por um simulador de visão (Machado, 2009)
 * e ficou o conjunto em que o par mais parecido ainda se distingue bem, com contraste sobre o papel e sem trocar o nome da cor.
 */
export const VISIONS: Partial<Record<Vision, Record<Theme, Tones>>> = {
  protanopia: {
    perola: { tinta: ['#23262e', '#e0e2e9', '#9297a4'], grafite: ['#6d7380', '#ebecf1', '#b7bbc6'], carmim: ['#b2305a', '#f4c5c9', '#c6596f'], laranja: ['#ac5607', '#eec3b0', '#fda86a'], ambar: ['#453f02', '#f2deac', '#a28c42'], verde: ['#249953', '#a2dbc3', '#a0e3a4'], azul: ['#1f76d0', '#b1cfe8', '#78a5f9'], violeta: ['#481c86', '#e1d6f9', '#9469c4'] },
    noite: { tinta: ['#e6e7ec', '#363a46', '#8a8f9c'], grafite: ['#a3a8b5', '#292c35', '#6b707d'], carmim: ['#e26d83', '#460f1b', '#8e3243'], laranja: ['#c5680d', '#5b2000', '#945623'], ambar: ['#bea154', '#474221', '#958547'], verde: ['#8fd791', '#33624c', '#83b688'], azul: ['#639efb', '#304f6a', '#74ade0'], violeta: ['#a064c2', '#31144c', '#6c3e81'] },
  },
  deuteranopia: {
    perola: { tinta: ['#23262e', '#e0e2e9', '#9297a4'], grafite: ['#6d7380', '#ebecf1', '#b7bbc6'], carmim: ['#7c0004', '#d9c0c4', '#ec897d'], laranja: ['#9c3f02', '#d9c0ac', '#efc8ae'], ambar: ['#987c4a', '#dcc28d', '#b88a00'], verde: ['#356054', '#b6e8d0', '#4f935a'], azul: ['#255ca8', '#9dd2fe', '#4bb3ed'], violeta: ['#8364cc', '#ddd0ec', '#9370c0'] },
    noite: { tinta: ['#e6e7ec', '#363a46', '#8a8f9c'], grafite: ['#a3a8b5', '#292c35', '#6b707d'], carmim: ['#b86762', '#3f1410', '#764241'], laranja: ['#dc8723', '#4d260a', '#a25c07'], ambar: ['#f4e04f', '#513f0e', '#a8901f'], verde: ['#8bd88f', '#325e4f', '#73be8d'], azul: ['#55acfe', '#18385d', '#77a9f2'], violeta: ['#8578b5', '#544a74', '#72418a'] },
  },
  tritanopia: {
    perola: { tinta: ['#23262e', '#e0e2e9', '#9297a4'], grafite: ['#6d7380', '#ebecf1', '#b7bbc6'], carmim: ['#711f29', '#fcb9c1', '#c96052'], laranja: ['#b84708', '#fdcdb2', '#dc9778'], ambar: ['#a97d15', '#cdc98b', '#f3cc60'], verde: ['#25604c', '#c2fee0', '#6cdec1'], azul: ['#0f8bd6', '#d7edfc', '#248cbf'], violeta: ['#6c4080', '#d4c2fc', '#a669b3'] },
    noite: { tinta: ['#e6e7ec', '#363a46', '#8a8f9c'], grafite: ['#a3a8b5', '#292c35', '#6b707d'], carmim: ['#c95462', '#6e474e', '#96424f'], laranja: ['#e88c50', '#3d1b08', '#bd6d3d'], ambar: ['#e6c33f', '#45320b', '#c1a156'], verde: ['#71ebc1', '#24513b', '#0d604a'], azul: ['#0491d1', '#3c5a72', '#73a2f2'], violeta: ['#9e6bb5', '#614a81', '#674774'] },
  },
}

/** Em tons de cinza, o que separa uma cor da outra é só a claridade: os degraus são iguais. */
const ORDER = ['tinta', 'violeta', 'azul', 'carmim', 'verde', 'laranja', 'grafite', 'ambar']
const grey = (l: number) => { const y = l ** 3, c = Math.round(255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055)); return `#${c.toString(16).padStart(2, '0').repeat(3)}` }
const ramp = (a: [number, number], b: [number, number], c: [number, number]): Tones =>
  Object.fromEntries(ORDER.map((id, i) => { const k = i / (ORDER.length - 1), at = ([x, y]: [number, number]) => grey(x + (y - x) * k); return [id, [at(a), at(b), at(c)]] }))
VISIONS.cinza = { perola: ramp([0.2, 0.62], [0.78, 0.95], [0.55, 0.86]), noite: ramp([0.95, 0.6], [0.46, 0.27], [0.78, 0.45]) }
