import type { Color, FontName } from './types'

export type Theme = 'papel' | 'planta'

/** Cada cor tem três tons por tema: traço, preenchimento e hachura. */
interface Tone { nome: string; papel: [string, string, string]; planta: [string, string, string] }

export const TONES: Record<string, Tone> = {
  tinta: { nome: 'Nanquim', papel: ['#1b2a41', '#e3e8ee', '#8b98a9'], planta: ['#e8f1f7', '#2a4a67', '#7f9db5'] },
  grafite: { nome: 'Grafite', papel: ['#6a7787', '#eef1f3', '#b3bcc5'], planta: ['#9fb4c6', '#213e58', '#5f7d95'] },
  carmim: { nome: 'Carmim', papel: ['#c22f4e', '#fbdde2', '#e58c9e'], planta: ['#ff8fa3', '#5b2d46', '#b5607a'] },
  laranja: { nome: 'Laranja', papel: ['#c4590f', '#fde4cf', '#eba877'], planta: ['#ffb27a', '#5a3d33', '#b57f5b'] },
  ambar: { nome: 'Âmbar', papel: ['#94700a', '#fbefb9', '#d9bb4e'], planta: ['#f5d565', '#52502f', '#ac9c4f'] },
  verde: { nome: 'Verde', papel: ['#1b7a52', '#d3f0de', '#7cc4a0'], planta: ['#82dbad', '#1f5450', '#549a84'] },
  azul: { nome: 'Azul', papel: ['#1f62b5', '#d9e8fb', '#86b1e4'], planta: ['#8cc3ff', '#214f80', '#5b8fc4'] },
  violeta: { nome: 'Violeta', papel: ['#6b45b8', '#e8e0fa', '#ae98de'], planta: ['#c3a9ff', '#3f3c74', '#8674c0'] },
}

export const PAPER: Record<Theme, string> = { papel: '#fbfcfa', planta: '#12304a' }

/** Resolve uma cor de instrução de desenho. Prefixos: `f:` preenchimento, `h:` hachura. */
export function paint(color: Color, theme: Theme): string {
  let slot = 0
  if (color.startsWith('f:')) { slot = 1; color = color.slice(2) }
  else if (color.startsWith('h:')) { slot = 2; color = color.slice(2) }
  if (color === 'papel') return PAPER[theme]
  return TONES[color]?.[theme][slot] ?? color
}

/**
 * Canetas técnicas da ISO 9175: cada espessura tem um anel de cor próprio.
 * `px` é a espessura do traço no quadro.
 */
export const PENS = [
  { mm: '0,25', px: 1, ring: '#ffffff' },
  { mm: '0,35', px: 1.5, ring: '#f4c61e' },
  { mm: '0,5', px: 2, ring: '#8a5a35' },
  { mm: '0,7', px: 3, ring: '#2468b8' },
  { mm: '1,0', px: 4.5, ring: '#ee7a1b' },
  { mm: '1,4', px: 7, ring: '#2a9a56' },
] as const

export const FONTS: Record<FontName, { nome: string; css: string; line: number }> = {
  mao: { nome: 'À mão', css: '"Architects Daughter", "Patrick Hand", cursive', line: 1.3 },
  texto: { nome: 'Texto', css: 'Barlow, "Segoe UI", sans-serif', line: 1.3 },
  codigo: { nome: 'Código', css: '"JetBrains Mono", Consolas, monospace', line: 1.4 },
}
