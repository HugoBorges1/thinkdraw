import { localized } from '../i18n'
import type { Pt, Rect, ShapeKind } from './types'

export interface ShapeGeo {
  /** Contorno fechado: recebe traço e preenchimento. */
  main: string
  /** Traços internos, sem preenchimento. */
  details?: string
  /** Pequenas áreas cheias com a cor do traço. */
  solid?: string
  /** Contorno simplificado, usado em cliques e conectores. */
  outline: Pt[]
  /** Onde o texto fica. */
  text: Rect
}

export interface ShapeInfo {
  nome: string
  grupo: 'Básicas' | 'Fluxo' | 'Arquitetura'
  w: number
  h: number
  /** Texto embaixo da forma, em vez de dentro. */
  below?: boolean
  busca?: string
}

export const SHAPES: Record<ShapeKind, ShapeInfo> = {
  rect: { nome: 'Retângulo', grupo: 'Básicas', w: 160, h: 80, busca: 'caixa quadrado' },
  rounded: { nome: 'Cantos redondos', grupo: 'Básicas', w: 160, h: 80, busca: 'caixa serviço' },
  ellipse: { nome: 'Elipse', grupo: 'Básicas', w: 130, h: 90, busca: 'círculo oval' },
  triangle: { nome: 'Triângulo', grupo: 'Básicas', w: 120, h: 100 },
  star: { nome: 'Estrela', grupo: 'Básicas', w: 110, h: 106 },
  callout: { nome: 'Balão', grupo: 'Básicas', w: 170, h: 90, busca: 'fala comentário' },
  note: { nome: 'Nota adesiva', grupo: 'Básicas', w: 150, h: 150, busca: 'post-it lembrete' },
  pill: { nome: 'Início ou fim', grupo: 'Fluxo', w: 150, h: 56, busca: 'terminal pílula' },
  diamond: { nome: 'Decisão', grupo: 'Fluxo', w: 150, h: 110, busca: 'losango condição se' },
  parallelogram: { nome: 'Entrada ou saída', grupo: 'Fluxo', w: 170, h: 76, busca: 'paralelogramo dados' },
  hexagon: { nome: 'Preparação', grupo: 'Fluxo', w: 160, h: 84, busca: 'hexágono api' },
  document: { nome: 'Documento', grupo: 'Fluxo', w: 150, h: 96, busca: 'arquivo relatório' },
  person: { nome: 'Pessoa', grupo: 'Arquitetura', w: 64, h: 76, below: true, busca: 'usuário ator cliente' },
  database: { nome: 'Banco de dados', grupo: 'Arquitetura', w: 120, h: 104, busca: 'cilindro sql storage' },
  queue: { nome: 'Fila', grupo: 'Arquitetura', w: 170, h: 70, busca: 'mensageria kafka rabbit tópico' },
  server: { nome: 'Servidor', grupo: 'Arquitetura', w: 130, h: 104, busca: 'host máquina vm' },
  cloud: { nome: 'Nuvem', grupo: 'Arquitetura', w: 180, h: 112, busca: 'internet aws azure gcp' },
  browser: { nome: 'Navegador', grupo: 'Arquitetura', w: 180, h: 120, busca: 'site web frontend' },
  mobile: { nome: 'Celular', grupo: 'Arquitetura', w: 62, h: 108, below: true, busca: 'app telefone' },
  stack: { nome: 'Réplicas', grupo: 'Arquitetura', w: 170, h: 90, busca: 'instâncias cluster pods' },
  component: { nome: 'Componente', grupo: 'Arquitetura', w: 170, h: 84, busca: 'uml módulo' },
  package: { nome: 'Pacote', grupo: 'Arquitetura', w: 170, h: 110, busca: 'uml pasta biblioteca' },
  cube: { nome: 'Nó', grupo: 'Arquitetura', w: 150, h: 110, busca: 'cubo container docker' },
  table: { nome: 'Tabela ou classe', grupo: 'Arquitetura', w: 200, h: 150, busca: 'entidade er uml dados' },
  lambda: { nome: 'Função', grupo: 'Arquitetura', w: 76, h: 76, below: true, busca: 'lambda serverless' },
  bucket: { nome: 'Armazenamento', grupo: 'Arquitetura', w: 100, h: 96, busca: 'bucket s3 blob arquivos' },
  shield: { nome: 'Segurança', grupo: 'Arquitetura', w: 72, h: 84, below: true, busca: 'escudo auth firewall login' },
  gear: { nome: 'Processo', grupo: 'Arquitetura', w: 80, h: 80, below: true, busca: 'engrenagem worker job cron' },
  globe: { nome: 'Rede', grupo: 'Arquitetura', w: 80, h: 80, below: true, busca: 'globo internet cdn dns' },
  boundary: { nome: 'Área', grupo: 'Arquitetura', w: 420, h: 280, busca: 'limite grupo sistema vpc quadro' },
}

localized(Object.values(SHAPES), 'nome', 'busca')

const n = (v: number) => Math.round(v * 100) / 100
const poly = (pts: Pt[]) => 'M' + pts.map((p) => `${n(p.x)} ${n(p.y)}`).join('L') + 'Z'
const P = (x: number, y: number): Pt => ({ x, y })
const box = (w: number, h: number) => [P(0, 0), P(w, 0), P(w, h), P(0, h)]
const pad = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w: Math.max(8, w), h: Math.max(8, h) })

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  if (r < 0.5) return poly([P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)])
  const k = r * 0.4477
  const X = x + w, Y = y + h
  return `M${n(x + r)} ${n(y)}L${n(X - r)} ${n(y)}C${n(X - k)} ${n(y)} ${n(X)} ${n(y + k)} ${n(X)} ${n(y + r)}` +
    `L${n(X)} ${n(Y - r)}C${n(X)} ${n(Y - k)} ${n(X - k)} ${n(Y)} ${n(X - r)} ${n(Y)}` +
    `L${n(x + r)} ${n(Y)}C${n(x + k)} ${n(Y)} ${n(x)} ${n(Y - k)} ${n(x)} ${n(Y - r)}` +
    `L${n(x)} ${n(y + r)}C${n(x)} ${n(y + k)} ${n(x + k)} ${n(y)} ${n(x + r)} ${n(y)}Z`
}

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  const kx = rx * 0.5523, ky = ry * 0.5523
  return `M${n(cx - rx)} ${n(cy)}C${n(cx - rx)} ${n(cy - ky)} ${n(cx - kx)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)}` +
    `C${n(cx + kx)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - ky)} ${n(cx + rx)} ${n(cy)}` +
    `C${n(cx + rx)} ${n(cy + ky)} ${n(cx + kx)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)}` +
    `C${n(cx - kx)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + ky)} ${n(cx - rx)} ${n(cy)}Z`
}

function ellipsePts(cx: number, cy: number, rx: number, ry: number, count = 36): Pt[] {
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2
    return P(cx + rx * Math.cos(t), cy + ry * Math.sin(t))
  })
}

export function shapeGeo(kind: ShapeKind, w: number, h: number): ShapeGeo {
  const inner = pad(10, 8, w - 20, h - 16)
  switch (kind) {
    case 'rect': return { main: poly(box(w, h)), outline: box(w, h), text: inner }
    case 'rounded': return { main: roundRect(0, 0, w, h, Math.min(14, w / 4, h / 4)), outline: box(w, h), text: inner }
    case 'boundary': return { main: roundRect(0, 0, w, h, Math.min(10, w / 4, h / 4)), outline: box(w, h), text: pad(14, 10, w - 28, 28) }
    case 'pill': return { main: roundRect(0, 0, w, h, h / 2), outline: box(w, h), text: pad(h / 4, 6, w - h / 2, h - 12) }
    case 'ellipse':
      return { main: ellipse(w / 2, h / 2, w / 2, h / 2), outline: ellipsePts(w / 2, h / 2, w / 2, h / 2), text: pad(w * 0.14, h * 0.14, w * 0.72, h * 0.72) }
    case 'diamond': {
      const o = [P(w / 2, 0), P(w, h / 2), P(w / 2, h), P(0, h / 2)]
      return { main: poly(o), outline: o, text: pad(w * 0.2, h * 0.22, w * 0.6, h * 0.56) }
    }
    case 'triangle': {
      const o = [P(w / 2, 0), P(w, h), P(0, h)]
      return { main: poly(o), outline: o, text: pad(w * 0.22, h * 0.45, w * 0.56, h * 0.5) }
    }
    case 'parallelogram': {
      const s = Math.min(w * 0.2, h * 0.5)
      const o = [P(s, 0), P(w, 0), P(w - s, h), P(0, h)]
      return { main: poly(o), outline: o, text: pad(s, 8, w - 2 * s, h - 16) }
    }
    case 'hexagon': {
      const s = Math.min(w * 0.2, h * 0.5)
      const o = [P(s, 0), P(w - s, 0), P(w, h / 2), P(w - s, h), P(s, h), P(0, h / 2)]
      return { main: poly(o), outline: o, text: pad(s * 0.8, 8, w - 1.6 * s, h - 16) }
    }
    case 'star': {
      const o = Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1
        return P(w / 2 + (Math.cos(a) * r * w) / 1.9022, h * 0.55279 + (Math.sin(a) * r * h) / 1.80902)
      })
      return { main: poly(o), outline: o, text: pad(w * 0.28, h * 0.36, w * 0.44, h * 0.36) }
    }
    case 'callout': {
      const t = Math.min(20, h * 0.25), b = h - t
      const o = [P(0, 0), P(w, 0), P(w, b), P(w * 0.42, b), P(w * 0.2, h), P(w * 0.22, b), P(0, b)]
      return { main: poly(o), outline: o, text: pad(10, 6, w - 20, b - 12) }
    }
    case 'note': {
      const f = Math.min(22, w * 0.2, h * 0.2)
      const o = [P(0, 0), P(w, 0), P(w, h - f), P(w - f, h), P(0, h)]
      return { main: poly(o), details: `M${n(w)} ${n(h - f)}L${n(w - f)} ${n(h - f)}L${n(w - f)} ${n(h)}`, outline: o, text: pad(12, 12, w - 24, h - 24) }
    }
    case 'document': {
      const v = Math.min(14, h * 0.16)
      return {
        main: `M0 0L${n(w)} 0L${n(w)} ${n(h - v)}C${n(w * 0.75)} ${n(h - 3 * v)} ${n(w * 0.45)} ${n(h + v)} 0 ${n(h - v * 0.4)}Z`,
        outline: [P(0, 0), P(w, 0), P(w, h - v), P(w / 2, h - v), P(0, h - v * 0.4)], text: pad(10, 6, w - 20, h - 2 * v - 10),
      }
    }
    case 'database': {
      const e = Math.min(h * 0.16, 18), k = 0.5523
      const top = `C0 ${n(e - e * k)} ${n(w / 2 - (w / 2) * k)} 0 ${n(w / 2)} 0C${n(w / 2 + (w / 2) * k)} 0 ${n(w)} ${n(e - e * k)} ${n(w)} ${n(e)}`
      const down = (y: number) => `C${n(w)} ${n(y + e * k)} ${n(w / 2 + (w / 2) * k)} ${n(y + e)} ${n(w / 2)} ${n(y + e)}C${n(w / 2 - (w / 2) * k)} ${n(y + e)} 0 ${n(y + e * k)} 0 ${n(y)}`
      return {
        main: `M0 ${n(e)}${top}L${n(w)} ${n(h - e)}${down(h - e)}Z`,
        details: `M${n(w)} ${n(e)}${down(e)}`,
        outline: [P(0, e), P(w * 0.2, e * 0.3), P(w / 2, 0), P(w * 0.8, e * 0.3), P(w, e), P(w, h - e), P(w * 0.8, h - e * 0.3), P(w / 2, h), P(w * 0.2, h - e * 0.3), P(0, h - e)],
        text: pad(8, 2 * e + 4, w - 16, h - 3 * e - 6),
      }
    }
    case 'queue': {
      const e = Math.min(w * 0.12, 16), k = 0.5523, m = h / 2
      const right = `C${n(w - e + e * k)} 0 ${n(w)} ${n(m - m * k)} ${n(w)} ${n(m)}C${n(w)} ${n(m + m * k)} ${n(w - e + e * k)} ${n(h)} ${n(w - e)} ${n(h)}`
      const left = `C${n(e - e * k)} ${n(h)} 0 ${n(m + m * k)} 0 ${n(m)}C0 ${n(m - m * k)} ${n(e - e * k)} 0 ${n(e)} 0`
      const x = w - e
      return {
        main: `M${n(e)} 0L${n(x)} 0${right}L${n(e)} ${n(h)}${left}Z`,
        details: `M${n(x)} 0C${n(x - e * k)} 0 ${n(x - e)} ${n(m - m * k)} ${n(x - e)} ${n(m)}C${n(x - e)} ${n(m + m * k)} ${n(x - e * k)} ${n(h)} ${n(x)} ${n(h)}`,
        outline: [P(e, 0), P(x, 0), P(w, m), P(x, h), P(e, h), P(0, m)], text: pad(e, 6, w - 3 * e, h - 12),
      }
    }
    case 'cloud': {
      const c = (a: number, b: number, d: number, e: number, f: number, g: number) => `C${n(a * w)} ${n(b * h)} ${n(d * w)} ${n(e * h)} ${n(f * w)} ${n(g * h)}`
      return {
        main: `M${n(0.22 * w)} ${n(0.94 * h)}` + c(0.02, 0.96, -0.06, 0.6, 0.12, 0.5) + c(0.08, 0.2, 0.3, 0.1, 0.38, 0.24) +
          c(0.48, -0.08, 0.8, -0.02, 0.8, 0.32) + c(1.02, 0.3, 1.08, 0.7, 0.92, 0.84) + c(0.88, 0.96, 0.8, 0.94, 0.76, 0.94) + 'Z',
        outline: [P(0.22 * w, 0.94 * h), P(0.05 * w, 0.82 * h), P(0.02 * w, 0.65 * h), P(0.12 * w, 0.5 * h), P(0.16 * w, 0.28 * h), P(0.38 * w, 0.2 * h),
          P(0.5 * w, 0.04 * h), P(0.7 * w, 0.06 * h), P(0.8 * w, 0.32 * h), P(0.97 * w, 0.48 * h), P(0.97 * w, 0.76 * h), P(0.8 * w, 0.94 * h)],
        text: pad(w * 0.16, h * 0.34, w * 0.68, h * 0.5),
      }
    }
    case 'person': {
      const r = Math.min(w * 0.3, h * 0.25), b = r * 2 + h * 0.06
      return {
        main: ellipse(w / 2, r, r, r) + `M0 ${n(h)}C0 ${n(b + (h - b) * 0.25)} ${n(w * 0.2)} ${n(b)} ${n(w / 2)} ${n(b)}C${n(w * 0.8)} ${n(b)} ${n(w)} ${n(b + (h - b) * 0.25)} ${n(w)} ${n(h)}Z`,
        outline: [P(w / 2 - r, 0), P(w / 2 + r, 0), P(w / 2 + r, b), P(w, b + (h - b) * 0.5), P(w, h), P(0, h), P(0, b + (h - b) * 0.5), P(w / 2 - r, b)],
        text: below(w, h),
      }
    }
    case 'server': {
      const u = Math.min(26, h * 0.24)
      const dot = (y: number) => ellipse(w - 16, y, 3, 3)
      return {
        main: roundRect(0, 0, w, h, 6), details: `M0 ${n(u)}L${n(w)} ${n(u)}M0 ${n(h - u)}L${n(w)} ${n(h - u)}M12 ${n(u / 2)}L${n(w * 0.45)} ${n(u / 2)}M12 ${n(h - u / 2)}L${n(w * 0.45)} ${n(h - u / 2)}`,
        solid: dot(u / 2) + dot(h - u / 2), outline: box(w, h), text: pad(8, u + 2, w - 16, h - 2 * u - 4),
      }
    }
    case 'browser': {
      const u = Math.min(24, h * 0.25)
      return {
        main: roundRect(0, 0, w, h, 8), details: `M0 ${n(u)}L${n(w)} ${n(u)}`,
        solid: [14, 25, 36].map((x) => ellipse(x, u / 2, 3, 3)).join(''), outline: box(w, h), text: pad(10, u + 4, w - 20, h - u - 10),
      }
    }
    case 'mobile':
      return {
        main: roundRect(0, 0, w, h, Math.min(12, w / 4)), details: `M0 ${n(h * 0.13)}L${n(w)} ${n(h * 0.13)}M0 ${n(h * 0.85)}L${n(w)} ${n(h * 0.85)}M${n(w * 0.38)} ${n(h * 0.925)}L${n(w * 0.62)} ${n(h * 0.925)}`,
        outline: box(w, h), text: below(w, h),
      }
    case 'stack': {
      const s = Math.min(9, w * 0.08, h * 0.12)
      return {
        main: poly([P(0, 2 * s), P(s, 2 * s), P(s, s), P(2 * s, s), P(2 * s, 0), P(w, 0), P(w, h - 2 * s), P(w - s, h - 2 * s), P(w - s, h - s), P(w - 2 * s, h - s), P(w - 2 * s, h), P(0, h)]),
        details: `M${n(s)} ${n(2 * s)}L${n(w - 2 * s)} ${n(2 * s)}L${n(w - 2 * s)} ${n(h - s)}M${n(2 * s)} ${n(s)}L${n(w - s)} ${n(s)}L${n(w - s)} ${n(h - 2 * s)}`,
        outline: box(w, h), text: pad(10, 2 * s + 6, w - 2 * s - 20, h - 2 * s - 12),
      }
    }
    case 'component': {
      const x = w - 32
      return {
        main: poly(box(w, h)), details: `M${n(x + 4)} 10L${n(x + 20)} 10L${n(x + 20)} 28L${n(x + 4)} 28ZM${n(x)} 14L${n(x + 8)} 14L${n(x + 8)} 17.5L${n(x)} 17.5ZM${n(x)} 21L${n(x + 8)} 21L${n(x + 8)} 24.5L${n(x)} 24.5Z`,
        outline: box(w, h), text: pad(14, 8, w - 52, h - 16),
      }
    }
    case 'package': {
      const t = Math.min(20, h * 0.2), tw = Math.min(70, w * 0.42)
      return {
        main: poly([P(0, 0), P(tw, 0), P(tw, t), P(w, t), P(w, h), P(0, h)]), details: `M0 ${n(t)}L${n(tw)} ${n(t)}`,
        outline: [P(0, 0), P(tw, 0), P(tw, t), P(w, t), P(w, h), P(0, h)], text: pad(10, t + 6, w - 20, h - t - 12),
      }
    }
    case 'cube': {
      const d = Math.min(20, w * 0.18, h * 0.2)
      const o = [P(d, 0), P(w, 0), P(w, h - d), P(w - d, h), P(0, h), P(0, d)]
      return { main: poly(o), details: `M0 ${n(d)}L${n(w - d)} ${n(d)}L${n(w)} 0M${n(w - d)} ${n(d)}L${n(w - d)} ${n(h)}`, outline: o, text: pad(8, d + 6, w - d - 16, h - d - 12) }
    }
    case 'table': return { main: poly(box(w, h)), outline: box(w, h), text: pad(0, 0, w, h) }
    case 'lambda': {
      const s = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`
      return {
        main: ellipse(w / 2, h / 2, w / 2, h / 2), details: `M${s(0.34, 0.27)}L${s(0.43, 0.27)}L${s(0.64, 0.74)}L${s(0.71, 0.74)}M${s(0.49, 0.42)}L${s(0.34, 0.74)}`,
        outline: ellipsePts(w / 2, h / 2, w / 2, h / 2), text: below(w, h),
      }
    }
    case 'bucket': {
      const e = Math.min(12, h * 0.13)
      return {
        main: `M0 ${n(e)}C0 ${n(-e / 3)} ${n(w)} ${n(-e / 3)} ${n(w)} ${n(e)}L${n(w * 0.86)} ${n(h - e)}C${n(w * 0.84)} ${n(h + e / 3)} ${n(w * 0.16)} ${n(h + e / 3)} ${n(w * 0.14)} ${n(h - e)}Z`,
        details: `M0 ${n(e)}C0 ${n(e * 2.33)} ${n(w)} ${n(e * 2.33)} ${n(w)} ${n(e)}`,
        outline: [P(0, e), P(w / 2, 0), P(w, e), P(w * 0.86, h - e), P(w / 2, h), P(w * 0.14, h - e)], text: pad(w * 0.12, 2 * e + 4, w * 0.76, h - 3 * e - 6),
      }
    }
    case 'shield': {
      const s = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`
      return {
        main: `M${s(0.5, 0)}C${s(0.66, 0.1)} ${s(0.82, 0.14)} ${s(1, 0.14)}L${s(1, 0.5)}C${s(1, 0.76)} ${s(0.76, 0.92)} ${s(0.5, 1)}C${s(0.24, 0.92)} ${s(0, 0.76)} ${s(0, 0.5)}L${s(0, 0.14)}C${s(0.18, 0.14)} ${s(0.34, 0.1)} ${s(0.5, 0)}Z`,
        details: `M${s(0.3, 0.5)}L${s(0.45, 0.64)}L${s(0.72, 0.36)}`,
        outline: [P(w / 2, 0), P(w, h * 0.14), P(w, h * 0.5), P(w * 0.8, h * 0.84), P(w / 2, h), P(w * 0.2, h * 0.84), P(0, h * 0.5), P(0, h * 0.14)], text: below(w, h),
      }
    }
    case 'gear': {
      const pts: Pt[] = []
      for (let i = 0; i < 8; i++) for (const [o, r] of [[-0.24, 0.76], [-0.15, 1], [0.15, 1], [0.24, 0.76]]) {
        const a = (i * Math.PI) / 4 + o
        pts.push(P(w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2))
      }
      return { main: poly(pts), details: ellipse(w / 2, h / 2, w * 0.16, h * 0.16), outline: ellipsePts(w / 2, h / 2, w / 2, h / 2), text: below(w, h) }
    }
    case 'globe':
      return {
        main: ellipse(w / 2, h / 2, w / 2, h / 2),
        details: ellipse(w / 2, h / 2, w * 0.22, h / 2) + `M0 ${n(h / 2)}L${n(w)} ${n(h / 2)}M${n(w * 0.07)} ${n(h * 0.25)}L${n(w * 0.93)} ${n(h * 0.25)}M${n(w * 0.07)} ${n(h * 0.75)}L${n(w * 0.93)} ${n(h * 0.75)}`,
        outline: ellipsePts(w / 2, h / 2, w / 2, h / 2), text: below(w, h),
      }
  }
}

/** Área do texto que fica embaixo de uma forma ou de um ícone. */
export function below(w: number, h: number): Rect {
  const tw = Math.max(w * 1.6, 130)
  return { x: (w - tw) / 2, y: h + 6, w: tw, h: 24 }
}
