import { build, parse } from './dsl'
import { fitShape, makeLink, makeShape, makeText } from './model'
import { choose, localized, tr } from '../i18n'
import type { El, Style } from './types'

export interface Template { id: string; nome: string; descricao: string; make: () => El[] }

const TECH: Partial<Style> = { finish: 'tecnico', font: 'texto', fontSize: 17, width: 1.5 }
const HAND: Partial<Style> = { finish: 'caneta', font: 'mao', fontSize: 18, width: 2 }

export const TEMPLATES: Template[] = [
  {
    id: 'arquitetura', nome: 'Arquitetura de sistema', descricao: 'Serviços, filas e bancos com áreas e protocolos',
    make: () => build(parse(choose({ pt: `direção: direita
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
grupo Backend: API Gateway, Autenticação, Pedidos, Catálogo, Eventos, Notificações, Banco de pedidos, Banco de produtos`, en: `direction: right
Customer (person) -> Web app (web): uses
Customer -> App (phone): uses
Web app -> API Gateway (api): HTTPS
App -> API Gateway: HTTPS
API Gateway -> Authentication (auth): checks token
API Gateway -> Orders (service): gRPC
API Gateway -> Catalog (service): gRPC
Orders -> Orders DB (database): SQL
Catalog -> Products DB (database): SQL
Orders --> Events (queue): order created
Events --> Notifications (worker): consumes
group Backend: API Gateway, Authentication, Orders, Catalog, Events, Notifications, Orders DB, Products DB` })), TECH),
  },
  {
    id: 'fluxo', nome: 'Fluxograma', descricao: 'Etapas, decisões e caminhos alternativos',
    make: () => build(parse(choose({ pt: `direção: baixo
Recebe o pedido (início) -> Tem estoque? (decisão)
Tem estoque? -> Separa os itens (serviço): sim
Tem estoque? -> Avisa o cliente (documento): não
Separa os itens -> Pagamento aprovado? (decisão)
Pagamento aprovado? -> Envia o pedido (serviço): sim
Pagamento aprovado? -> Avisa o cliente: não
Envia o pedido -> Entregue (fim)`, en: `direction: down
Order received (start) -> In stock? (decision)
In stock? -> Pack the items (service): yes
In stock? -> Tell the customer (document): no
Pack the items -> Payment approved? (decision)
Payment approved? -> Ship the order (service): yes
Payment approved? -> Tell the customer: no
Ship the order -> Delivered (end)` })), HAND),
  },
  {
    id: 'dados', nome: 'Modelo de dados', descricao: 'Tabelas com campos e relacionamentos',
    make: () => {
      const s: Partial<Style> = { ...TECH, font: 'codigo', fontSize: 14, fill: 'none', align: 'left' }
      const t = (x: number, y: number, fill: string, text: string) => fitShape({ ...makeShape('table', x, y, { ...s, fill, text }), h: 40 })
      const c = t(0, 30, 'none', choose({ pt: 'clientes\nid: uuid PK\nnome: text\nemail: text UQ\n---\ncriado_em: timestamp', en: 'customers\nid: uuid PK\nname: text\nemail: text UQ\n---\ncreated_at: timestamp' }))
      const p = t(340, 0, 'none', choose({ pt: 'pedidos\nid: uuid PK\ncliente_id: uuid FK\nstatus: enum\ntotal: numeric\n---\ncriado_em: timestamp', en: 'orders\nid: uuid PK\ncustomer_id: uuid FK\nstatus: enum\ntotal: numeric\n---\ncreated_at: timestamp' }))
      const i = t(700, 30, 'none', choose({ pt: 'itens_pedido\nid: uuid PK\npedido_id: uuid FK\nproduto_id: uuid FK\nquantidade: int', en: 'order_items\nid: uuid PK\norder_id: uuid FK\nproduct_id: uuid FK\nquantity: int' }))
      const r = t(700, 270, 'none', choose({ pt: 'produtos\nid: uuid PK\nnome: text\npreco: numeric', en: 'products\nid: uuid PK\nname: text\nprice: numeric' }))
      const l = (a: El, b: El, headA: 'one' | 'many', headB: 'one' | 'many') => makeLink({ x: 0, y: 0, id: a.id }, { x: 0, y: 0, id: b.id }, { ...s, headA, headB })
      return [l(c, p, 'one', 'many'), l(p, i, 'one', 'many'), l(i, r, 'many', 'one'), c, p, i, r]
    },
  },
  {
    id: 'ideias', nome: 'Mapa de ideias', descricao: 'Um tema no centro e ramos à mão livre',
    make: () => {
      const s: Partial<Style> = { finish: 'rascunho', font: 'mao', width: 2 }
      const hub = makeShape('ellipse', 300, 170, { ...s, w: 200, h: 110, fill: 'ambar', text: tr('Tema central'), fontSize: 24 })
      const spots: [number, number, string, string][] = [[0, 20, 'azul', tr('Quem usa')], [620, 20, 'verde', tr('O que resolve')], [0, 350, 'violeta', tr('Como funciona')], [620, 350, 'carmim', tr('Próximos passos')]]
      const leaves = spots.map(([x, y, fill, text]) => makeShape('rounded', x, y, { ...s, w: 180, h: 76, fill, fillStyle: 'hachure', text, fontSize: 20 }))
      const links = leaves.map((e, i) => makeLink({ x: 0, y: 0, id: hub.id, u: i % 2 ? 0.93 : 0.07, v: i < 2 ? 0.25 : 0.75 }, { x: 0, y: 0, id: e.id, u: i % 2 ? 0 : 1, v: 0.5 }, { ...s, route: 'curve', headB: 'none', stroke: spots[i][2] }))
      return [...links, hub, ...leaves, makeText(300, 60, tr('escreva sem medo de errar'), { ...s, fontSize: 18, textColor: 'grafite', stroke: 'grafite' })]
    },
  },
]
localized(TEMPLATES, 'nome', 'descricao')
