import { mark, tr } from '../src/i18n'
import type { Credit, IconHit, IconPage } from './api'

const HOSTS = ['https://api.iconify.design', 'https://api2.iconify.design']
const TIMEOUT = 8000
const MAX_BYTES = 1024 * 1024
const PAGE = 64
const CEILING = 999
const ID = /^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$/

const OFFLINE = mark('Sem conexão com a busca de ícones. Verifique a internet e tente de novo.')
const DOWN = mark('A busca de ícones está fora do ar. Tente de novo mais tarde.')
const SLOW = mark('Muitos pedidos seguidos à busca de ícones. Espere um pouco e tente de novo.')
const ODD = mark('A busca de ícones respondeu de um jeito inesperado. Tente de novo mais tarde.')

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '')
const isId = (v: unknown): v is string => typeof v === 'string' && v.length <= 200 && ID.test(v)

function httpsUrl(v: unknown): string {
  try {
    const u = new URL(String(v))
    return u.protocol === 'https:' && u.href.length <= 500 ? u.href : ''
  } catch { return '' }
}

/** Várias coleções não têm o endereço da licença; nesse caso vale o do autor. */
function creditOf(prefix: string, set: unknown): Credit {
  const s = isObj(set) ? set : {}, author = isObj(s.author) ? s.author : {}, license = isObj(s.license) ? s.license : {}
  return { set: str(s.name) || prefix, author: str(author.name), license: str(license.title) || str(license.spdx), url: httpsUrl(license.url) || httpsUrl(author.url) }
}

/** Lê o corpo até o limite; devolve null se passar dele. */
async function readText(res: Response): Promise<string | null> {
  const chunks: Uint8Array[] = [], reader = res.body?.getReader()
  let size = 0
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) { await reader.cancel().catch(() => {}); return null }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function createIconify(fetcher: typeof fetch) {
  /** Tenta cada endereço até um responder. Uma resposta 4xx valeria nos dois, então não insiste. */
  async function get(path: string): Promise<{ status: number; type: string; text: string }> {
    let down = false
    for (const host of HOSTS) {
      let res: Response, text: string | null = ''
      try {
        res = await fetcher(host + path, { signal: AbortSignal.timeout(TIMEOUT), redirect: 'error', credentials: 'omit' })
        if (res.ok) text = await readText(res)
        else await res.body?.cancel().catch(() => {})
      } catch { continue }
      if (res.status >= 500) { down = true; continue }
      if (res.status === 429) throw new Error(tr(SLOW))
      if (text === null) throw new Error(tr('A resposta da busca de ícones é grande demais.'))
      return { status: res.status, type: (res.headers.get('content-type') ?? '').toLowerCase(), text }
    }
    throw new Error(tr(down ? DOWN : OFFLINE))
  }

  return {
    async search(query: string, start: number): Promise<IconPage> {
      const q = [...String(query ?? '').trim()].slice(0, 80).join('').trim(), from = Number.isInteger(start) && start > 0 ? start : 0
      if (!q || from >= CEILING) return { hits: [], total: 0, next: null }
      // `limit` conta desde o primeiro resultado e `start` >= `limit` dá erro 400: pede tudo até o fim da página e corta aqui.
      const limit = Math.min(from + PAGE, CEILING)
      const { status, text } = await get(`/search?query=${encodeURIComponent(q)}&limit=${limit}`)
      if (status !== 200) throw new Error(tr('A busca de ícones não aceitou este pedido (código {n}). Tente com outras palavras.', { n: status }))
      let v: unknown
      try { v = JSON.parse(text) } catch { throw new Error(tr(ODD)) }
      if (!isObj(v) || !Array.isArray(v.icons)) throw new Error(tr(ODD))
      const count = v.icons.length, sets = isObj(v.collections) ? v.collections : {}
      const hits = [...new Set(v.icons.slice(from).filter(isId))].map((id): IconHit => {
        const [prefix, name] = id.split(':'), set = Object.hasOwn(sets, prefix) ? sets[prefix] : undefined
        return { id, name: name.replaceAll('-', ' '), credit: creditOf(prefix, set), palette: isObj(set) && set.palette === true }
      })
      return { hits, total: count, next: count >= limit && count < CEILING ? count : null }
    },

    async svg(id: string): Promise<string> {
      if (!isId(id)) throw new Error(tr('Este ícone tem um identificador inválido.'))
      const [prefix, name] = id.split(':')
      // `height=auto` copia as medidas do viewBox; sem ele, a API devolve `1em`.
      const { status, type, text } = await get(`/${prefix}/${name}.svg?height=auto`)
      if (status === 404) throw new Error(tr('Este ícone não está mais disponível.'))
      const svg = text.trimStart()
      if (status !== 200 || !/^image\/svg\+xml\s*(;|$)/.test(type) || !svg.startsWith('<svg')) throw new Error(tr(ODD))
      return svg
    },
  }
}
