import { arrange, type Flow } from './layout'
import { fitShape, makeLink, makeShape } from './model'
import { choose, tr } from '../i18n'
import type { El, LinkEl, ShapeKind, Style } from './types'

/** Palavras aceitas entre parênteses para escolher a forma. */
const KINDS: Record<string, ShapeKind> = {
  caixa: 'rect', servico: 'rounded', serviço: 'rounded', pessoa: 'person', usuario: 'person', usuário: 'person', ator: 'person',
  banco: 'database', db: 'database', fila: 'queue', topico: 'queue', tópico: 'queue', nuvem: 'cloud', servidor: 'server',
  navegador: 'browser', site: 'browser', web: 'browser', celular: 'mobile', app: 'mobile', replicas: 'stack', réplicas: 'stack',
  funcao: 'lambda', função: 'lambda', lambda: 'lambda', arquivos: 'bucket', bucket: 'bucket', pacote: 'package', componente: 'component',
  no: 'cube', nó: 'cube', container: 'cube', seguranca: 'shield', segurança: 'shield', auth: 'shield', processo: 'gear', worker: 'gear',
  rede: 'globe', cdn: 'globe', api: 'hexagon', decisao: 'diamond', decisão: 'diamond', se: 'diamond', inicio: 'pill', início: 'pill', fim: 'pill',
  dados: 'parallelogram', documento: 'document', nota: 'note', elipse: 'ellipse',
  // Em inglês. Os dois idiomas valem sempre: um diagrama colado não depende da interface de quem o recebe.
  box: 'rect', service: 'rounded', person: 'person', user: 'person', actor: 'person', database: 'database', queue: 'queue', topic: 'queue', cloud: 'cloud', server: 'server',
  browser: 'browser', phone: 'mobile', mobile: 'mobile', function: 'lambda', files: 'bucket', storage: 'bucket', package: 'package', component: 'component',
  node: 'cube', security: 'shield', process: 'gear', network: 'globe', decision: 'diamond', if: 'diamond', start: 'pill', end: 'pill', data: 'parallelogram', document: 'document',
  note: 'note', ellipse: 'ellipse',
}
const FILL: Partial<Record<ShapeKind, string>> = {
  person: 'azul', mobile: 'azul', browser: 'azul', hexagon: 'violeta', shield: 'violeta', database: 'verde', bucket: 'verde', queue: 'laranja',
  lambda: 'laranja', gear: 'laranja', diamond: 'ambar', cloud: 'grafite', globe: 'grafite', pill: 'verde', rounded: 'azul',
}

interface Node { key: string; label: string; kind: ShapeKind }
interface Edge { from: string; to: string; label: string; dashed: boolean; heads: [boolean, boolean]; thick?: boolean }
interface Group { name: string; items: string[] }
export interface Parsed { flow: Flow; nodes: Map<string, Node>; edges: Edge[]; groups: Group[]; errors: { line: number; message: string }[] }

const EXAMPLE = { pt: `direção: direita

Cliente (pessoa) -> Site (web): acessa
Site -> API (api): HTTPS
API -> Pedidos (serviço)
API -> Contas (serviço)
Pedidos -> Banco de pedidos (banco): SQL
Pedidos --> Eventos (fila): publica
Eventos --> Notificações (worker)

grupo Backend: Pedidos, Contas, Eventos, Notificações`, en: `direction: right

Customer (person) -> Website (web): visits
Website -> API (api): HTTPS
API -> Orders (service)
API -> Accounts (service)
Orders -> Orders DB (database): SQL
Orders --> Events (queue): publishes
Events --> Notifications (worker)

group Backend: Orders, Accounts, Events, Notifications` }
export const example = () => choose(EXAMPLE)

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function parse(text: string): Parsed {
  return /^\s*(%%.*\n\s*)*(graph|flowchart)\b/i.test(text) ? parseMermaid(text) : parseSimple(text)
}

function parseSimple(text: string): Parsed {
  const out: Parsed = { flow: 'LR', nodes: new Map(), edges: [], groups: [], errors: [] }
  const node = (raw: string): string | null => {
    const m = raw.trim().match(/^(.*?)(?:\s*\(([^()]+)\))?$/)
    if (!m || !m[1].trim()) return null
    let label = m[1].trim(), kind = m[2] && Object.hasOwn(KINDS, norm(m[2])) ? KINDS[norm(m[2])] : undefined
    if (m[2] && !kind) label = raw.trim()
    const key = norm(label), old = out.nodes.get(key)
    if (!old) out.nodes.set(key, { key, label, kind: kind ?? 'rounded' })
    else if (kind) old.kind = kind
    return key
  }
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), bad = (message: string) => out.errors.push({ line: i + 1, message })
    if (!line || line.startsWith('#') || line.startsWith('//')) return
    const dir = line.match(/^(?:dire[cç][aã]o|direction)\s*:\s*(\S+)/i)
    if (dir) {
      const f = ({ direita: 'LR', baixo: 'TB', esquerda: 'RL', cima: 'BT', right: 'LR', down: 'TB', left: 'RL', up: 'BT' } as Record<string, Flow>)[dir[1].toLowerCase()]
      if (f) out.flow = f
      else bad(tr('Use direita, baixo, esquerda ou cima.'))
      return
    }
    const grp = line.match(/^(?:grupo|group)\s+([^:]+):\s*(.+)$/i)
    if (grp) {
      out.groups.push({ name: grp[1].trim(), items: grp[2].split(',').map(node).filter((k): k is string => !!k) })
      return
    }
    const parts = line.split(/\s*(<-->|<->|-->|->|--)\s*/)
    if (parts.length === 1) { node(line); return }
    let last = parts[parts.length - 1], label = ''
    const colon = last.indexOf(':')
    if (colon >= 0) { label = last.slice(colon + 1).trim(); last = last.slice(0, colon) }
    parts[parts.length - 1] = last
    for (let k = 1; k < parts.length; k += 2) {
      const from = node(parts[k - 1]), to = node(parts[k + 1]), op = parts[k]
      if (!from || !to) { bad(tr('Falta o nome de um dos lados da seta.')); return }
      out.edges.push({ from, to, label, dashed: op === '-->' || op === '<-->', heads: [op.startsWith('<'), op.endsWith('>')] })
    }
  })
  return out
}

/** Subconjunto de fluxogramas Mermaid: nós, setas, rótulos e subgraphs. */
function parseMermaid(text: string): Parsed {
  const out: Parsed = { flow: 'TB', nodes: new Map(), edges: [], groups: [], errors: [] }
  const stack: Group[] = []
  const SHAPE: [RegExp, ShapeKind][] = [
    [/^\[\((.*?)\)\]/, 'database'], [/^\(\[(.*?)\]\)/, 'pill'], [/^\[\[(.*?)\]\]/, 'component'], [/^\(\((.*?)\)\)/, 'ellipse'], [/^\{\{(.*?)\}\}/, 'hexagon'],
    [/^\[\/(.*?)[/\\]\]/, 'parallelogram'], [/^\{(.*?)\}/, 'diamond'], [/^\[(.*?)\]/, 'rect'], [/^\((.*?)\)/, 'rounded'], [/^>(.*?)\]/, 'callout'],
  ]
  const clean = (s: string) => s.trim().replace(/^"(.*)"$/, '$1').replace(/<br\s*\/?>/gi, '\n')
  const LINK = /^\s*(<)?(?:(--|==|-\.)\s*([^-=.>|][^>|]*?)\s*(-->|---|==>|===|\.->|-\.->|\.-)|(-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-|--[xo]))\s*(?:\|([^|]*)\|)?\s*/
  text.split(/\r?\n|;/).forEach((raw, i) => {
    let s = raw.trim()
    if (!s || s.startsWith('%%') || /^(style|classDef|class|click|linkStyle|direction)\b/.test(s)) return
    const head = s.match(/^(graph|flowchart)\s*(TB|TD|LR|RL|BT)?/i)
    if (head) { out.flow = ((head[2] ?? 'TB').toUpperCase().replace('TD', 'TB')) as Flow; return }
    const sub = s.match(/^subgraph\s+(.+)$/)
    if (sub) {
      const t = sub[1].match(/^\S+\s*\[(.+)\]$/)
      const g = { name: clean(t ? t[1] : sub[1]), items: [] }
      out.groups.push(g); stack.push(g)
      return
    }
    if (/^end$/.test(s)) { stack.pop(); return }
    const nodes = (): string[] | null => {
      const keys: string[] = []
      for (;;) {
        const m = s.match(/^\s*([\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.]))*)/u)
        if (!m) return keys.length ? keys : null
        s = s.slice(m[0].length)
        const key = m[1]
        let label: string | undefined, kind: ShapeKind | undefined
        for (const [re, k] of SHAPE) { const h = s.match(re); if (h) { label = clean(h[1]); kind = k; s = s.slice(h[0].length); break } }
        s = s.replace(/^:::\w+/, '')
        const old = out.nodes.get(key)
        if (!old) {
          out.nodes.set(key, { key, label: label ?? key, kind: kind ?? 'rect' })
          stack[stack.length - 1]?.items.push(key)
        } else if (kind) { old.label = label!; old.kind = kind }
        keys.push(key)
        const amp = s.match(/^\s*&\s*/)
        if (!amp) return keys
        s = s.slice(amp[0].length)
      }
    }
    let from = nodes()
    while (from && s.trim()) {
      const m = s.match(LINK)
      if (!m) break
      s = s.slice(m[0].length)
      const op = m[4] ?? m[5], to = nodes()
      if (!to) break
      for (const a of from) for (const b of to) {
        out.edges.push({ from: a, to: b, label: clean(m[3] ?? m[6] ?? ''), dashed: op.includes('.'), thick: op.includes('='), heads: [!!m[1], /[>xo]$/.test(op)] })
      }
      from = to
    }
    if (!from || s.trim()) out.errors.push({ line: i + 1, message: tr('Não entendi esta linha.') })
  })
  return out
}

export function build(p: Parsed, style: Partial<Style> = {}): El[] {
  const nodes = new Map<string, El>()
  for (const n of p.nodes.values()) {
    const fill = FILL[n.kind] ?? 'none'
    nodes.set(n.key, fitShape(makeShape(n.kind, 0, 0, { ...style, fill, fillStyle: 'solid', stroke: 'tinta', align: 'center', text: n.label })))
  }
  const areas = new Map<string, string[]>(), boxes: El[] = []
  const taken = new Set<string>()
  for (const g of p.groups) {
    const kids = g.items.filter((k) => nodes.has(k) && !taken.has(k))
    if (!kids.length) continue
    kids.forEach((k) => taken.add(k))
    const area = makeShape('boundary', 0, 0, { finish: style.finish, font: style.font, text: g.name })
    boxes.push(area)
    areas.set(area.id, kids.map((k) => nodes.get(k)!.id))
  }
  const links = p.edges.map((e): LinkEl => makeLink(
    { x: 0, y: 0, id: nodes.get(e.from)!.id }, { x: 0, y: 0, id: nodes.get(e.to)!.id },
    { ...style, text: e.label, fill: 'none', stroke: 'tinta', dash: e.dashed ? 'dashed' : 'solid', width: e.thick ? 3 : style.width ?? 2, fontSize: 15, headA: e.heads[0] ? 'arrow' : 'none', headB: e.heads[1] ? 'arrow' : 'none' },
  ))
  return arrange([...boxes, ...links, ...nodes.values()], p.flow, areas)
}
