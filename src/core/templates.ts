import { build, parse } from './dsl'
import { fitShape, makeLink, makeShape, makeText } from './model'
import type { El, Style } from './types'

export interface Template { id: string; nome: string; descricao: string; make: () => El[] }

const TECH: Partial<Style> = { finish: 'tecnico', font: 'texto', fontSize: 17, width: 1.5 }
const HAND: Partial<Style> = { finish: 'caneta', font: 'mao', fontSize: 18, width: 2 }

export const TEMPLATES: Template[] = [
  {
    id: 'arquitetura', nome: 'Arquitetura de sistema', descricao: 'Serviços, filas e bancos com áreas e protocolos',
    make: () => build(parse(`direção: direita
Cliente (pessoa) -> Aplicação web (web): usa
Cliente -> App (celular): usa
Aplicação web -> API Gateway (api): HTTPS
App -> API Gateway: HTTPS
API Gateway -> Autenticação (auth): valida token
API Gateway -> Pedidos (serviço): gRPC
API Gateway -> Catálogo (serviço): gRPC
Pedidos -> Banco de pedidos (banco): SQL
Catálogo -> Banco de produtos (banco): SQL
Pedidos --> Eventos (fila): pedido criado
Eventos --> Notificações (worker): consome
grupo Backend: API Gateway, Autenticação, Pedidos, Catálogo, Eventos, Notificações, Banco de pedidos, Banco de produtos`), TECH),
  },
  {
    id: 'fluxo', nome: 'Fluxograma', descricao: 'Etapas, decisões e caminhos alternativos',
    make: () => build(parse(`direção: baixo
Recebe o pedido (início) -> Tem estoque? (decisão)
Tem estoque? -> Separa os itens (serviço): sim
Tem estoque? -> Avisa o cliente (documento): não
Separa os itens -> Pagamento aprovado? (decisão)
Pagamento aprovado? -> Envia o pedido (serviço): sim
Pagamento aprovado? -> Avisa o cliente: não
Envia o pedido -> Entregue (fim)`), HAND),
  },
  {
    id: 'dados', nome: 'Modelo de dados', descricao: 'Tabelas com campos e relacionamentos',
    make: () => {
      const s: Partial<Style> = { ...TECH, font: 'codigo', fontSize: 14, fill: 'none', align: 'left' }
      const t = (x: number, y: number, fill: string, text: string) => fitShape({ ...makeShape('table', x, y, { ...s, fill, text }), h: 40 })
      const c = t(0, 30, 'none', 'clientes\nid: uuid PK\nnome: text\nemail: text UQ\n---\ncriado_em: timestamp')
      const p = t(340, 0, 'none', 'pedidos\nid: uuid PK\ncliente_id: uuid FK\nstatus: enum\ntotal: numeric\n---\ncriado_em: timestamp')
      const i = t(700, 30, 'none', 'itens_pedido\nid: uuid PK\npedido_id: uuid FK\nproduto_id: uuid FK\nquantidade: int')
      const r = t(700, 270, 'none', 'produtos\nid: uuid PK\nnome: text\npreco: numeric')
      const l = (a: El, b: El, headA: 'one' | 'many', headB: 'one' | 'many') => makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id }, { ...s, headA, headB })
      return [l(c, p, 'one', 'many'), l(p, i, 'one', 'many'), l(i, r, 'many', 'one'), c, p, i, r]
    },
  },
  {
    id: 'ideias', nome: 'Mapa de ideias', descricao: 'Um tema no centro e ramos à mão livre',
    make: () => {
      const s: Partial<Style> = { finish: 'rascunho', font: 'mao', width: 2 }
      const hub = makeShape('ellipse', 300, 170, { ...s, w: 200, h: 110, fill: 'ambar', text: 'Tema central', fontSize: 24 })
      const spots: [number, number, string, string][] = [[0, 20, 'azul', 'Quem usa'], [620, 20, 'verde', 'O que resolve'], [0, 350, 'violeta', 'Como funciona'], [620, 350, 'carmim', 'Próximos passos']]
      const leaves = spots.map(([x, y, fill, text]) => makeShape('rounded', x, y, { ...s, w: 180, h: 76, fill, fillStyle: 'hachure', text, fontSize: 20 }))
      const links = leaves.map((e, i) => makeLink({ x: 0, y: 0, id: hub.id, u: i % 2 ? 0.93 : 0.07, v: i < 2 ? 0.25 : 0.75 }, { x: 0, y: 0, id: e.id, u: i % 2 ? 0 : 1, v: 0.5 }, { ...s, route: 'curve', headB: 'none', stroke: spots[i][2] }))
      return [...links, hub, ...leaves, makeText(300, 60, 'escreva sem medo de errar', { ...s, fontSize: 18, textColor: 'grafite', stroke: 'grafite' })]
    },
  },
]
