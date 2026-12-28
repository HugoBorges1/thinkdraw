import type { Credit } from '../../electron/api'

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** Nome de uma cor da paleta (muda com o tema) ou um hexadecimal livre. */
export type Color = string
export type Finish = 'rascunho' | 'caneta' | 'tecnico'
export type FillStyle = 'solid' | 'hachure' | 'cross' | 'dots'
export type Dash = 'solid' | 'dashed' | 'dotted'
/** Uma das fontes do app (`mao`, `titulo`, `texto`, `codigo`) ou `f:` seguido do nome PostScript de qualquer outra. */
export type FontName = string
export type Align = 'left' | 'center' | 'right'
export type Route = 'straight' | 'curve' | 'ortho'
export type Head = 'none' | 'arrow' | 'triangle' | 'dot' | 'diamond' | 'one' | 'many'

export type ShapeKind =
  | 'rect' | 'rounded' | 'ellipse' | 'diamond' | 'triangle' | 'parallelogram' | 'hexagon' | 'pill'
  | 'star' | 'callout' | 'note' | 'document'
  | 'database' | 'queue' | 'cloud' | 'person' | 'server' | 'browser' | 'mobile' | 'stack' | 'lambda'
  | 'bucket' | 'package' | 'component' | 'cube' | 'table' | 'shield' | 'gear' | 'globe' | 'boundary'

export interface Style {
  stroke: Color
  fill: Color
  fillStyle: FillStyle
  width: number
  dash: Dash
  finish: Finish
  opacity: number
  font: FontName
  fontSize: number
  align: Align
  textColor: Color
}

export interface Base extends Style {
  id: string
  x: number
  y: number
  w: number
  h: number
  angle: number
  seed: number
  group?: string
  locked?: boolean
  /** Id do board aberto por este elemento. */
  goto?: string
  layer?: string
  /** Oculto pelo usuário. */
  hidden?: boolean
  /** Calculados por `settle`: não aparece / a camada está bloqueada. */
  off?: boolean
  held?: boolean
}

export interface ShapeEl extends Base { type: 'shape'; kind: ShapeKind; text: string }
export interface TextEl extends Base { type: 'text'; text: string; auto: boolean }
export interface DrawEl extends Base { type: 'draw'; pts: [number, number, number][]; bw: number; bh: number }
export interface ImageEl extends Base { type: 'image'; src: string }

/** Ícone da biblioteca. `src` é texto SVG, com `currentColor` onde a cor do traço entra, ou uma imagem em `data:`. */
export interface IconEl extends Base { type: 'icon'; src: string; text: string; credit?: Credit }
/** Portal: mostra outro board e leva até ele. `text` guarda o último nome conhecido. */
export interface BoardEl extends Base { type: 'board'; board: string; text: string }

/** Ponta de um conector. Com `id`, segue a forma; com `u`/`v`, fica presa a um ponto dela. */
export interface End { x: number; y: number; id?: string; u?: number; v?: number }
export interface LinkEl extends Base {
  type: 'link'
  a: End
  b: End
  via: Pt[]
  route: Route
  headA: Head
  headB: Head
  text: string
}

export type El = ShapeEl | TextEl | DrawEl | ImageEl | IconEl | BoardEl | LinkEl
export type BoxEl = Exclude<El, LinkEl>

/** Da mais funda para a mais alta. */
export interface Layer { id: string; name: string; hidden?: boolean; locked?: boolean }
export interface Page { id: string; name: string; elements: El[]; layers?: Layer[] }
export interface Doc { app: 'prancheta'; version: 3; id?: string; pages: Page[] }
