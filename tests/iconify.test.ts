import { describe, expect, it, vi } from 'vitest'
import { createIconify } from '../electron/iconify'

const MDI = { name: 'Material Design Icons', total: 7447, author: { name: 'Pictogrammers', url: 'https://autor.exemplo/' }, license: { title: 'Apache 2.0', spdx: 'Apache-2.0', url: 'https://licenca.exemplo/LICENSE' }, height: 24, palette: false }
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const svg = (text = '<svg viewBox="0 0 24 24"/>', type = 'image/svg+xml; charset=utf-8', status = 200) => new Response(text, { status, headers: { 'content-type': type } })
const page = (icons: unknown[], collections: unknown = { mdi: MDI }) => ({ icons, total: icons.length, limit: 64, start: 0, collections })
const many = (n: number) => Array.from({ length: n }, (_, i) => `mdi:icone-${i}`)

type Reply = () => Response | Promise<Response>
function setup(...replies: Reply[]) {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => {
    const r = replies.shift()
    if (!r) throw new Error('chamada a mais')
    return r()
  })
  return { api: createIconify(fetcher as unknown as typeof fetch), fetcher, urls: () => fetcher.mock.calls.map(([u]) => u) }
}
const offline: Reply = () => { throw new TypeError('fetch failed') }

describe('busca de ícones', () => {
  it('traduz a resposta em itens com crédito', async () => {
    const { api, fetcher, urls } = setup(() => json(page(['mdi:database-outline'])))
    expect(await api.search('  banco de dados & cia ', 0)).toEqual({
      hits: [{ id: 'mdi:database-outline', name: 'database outline', palette: false, credit: { set: 'Material Design Icons', author: 'Pictogrammers', license: 'Apache 2.0', url: 'https://licenca.exemplo/LICENSE' } }],
      total: 1, next: null,
    })
    expect(urls()).toEqual(['https://api.iconify.design/search?query=banco%20de%20dados%20%26%20cia&limit=64'])
    expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'error', credentials: 'omit', signal: expect.any(AbortSignal) })
    expect(fetcher.mock.calls[0][1]).not.toHaveProperty('headers')
  })
  it('pagina cortando a lista, sem mandar start', async () => {
    const { api, urls } = setup(() => json(page(many(64))), () => json(page(many(128))), () => json(page(many(128))))
    const a = await api.search('x', 0), b = await api.search('x', a.next!), c = await api.search('x', b.next!)
    expect([a.hits.length, a.next, b.hits.length, b.next]).toEqual([64, 64, 64, 128])
    expect(b.hits[0].id).toBe('mdi:icone-64')
    expect(c).toEqual({ hits: [], total: 128, next: null })
    expect(urls().map((u) => u.split('?')[1])).toEqual(['query=x&limit=64', 'query=x&limit=128', 'query=x&limit=192'])
  })
  it('respeita o teto da API', async () => {
    const { api, urls } = setup(() => json(page(many(999))))
    expect((await api.search('x', 960)).next).toBeNull()
    expect(urls()[0]).toContain('limit=999')
    expect(await api.search('x', 999)).toEqual({ hits: [], total: 0, next: null })
  })
  it('não vai à rede sem palavra e limita o tamanho dela', async () => {
    const { api, fetcher, urls } = setup(() => json(page([])))
    expect(await api.search('   ', 0)).toEqual({ hits: [], total: 0, next: null })
    expect(fetcher).not.toHaveBeenCalled()
    await api.search('😀'.repeat(100), 0)
    expect(urls()[0]).toContain(`query=${encodeURIComponent('😀'.repeat(80))}&`)
  })
  it('ignora ids fora do padrão e dados estranhos das coleções', async () => {
    const bad = ['mdi', 'mdi:', ':x', 'MDI:x', 'mdi:../x', 'mdi:x/y', 'mdi:a--b', 'mdi:x:y', 7, null, `mdi:${'x'.repeat(300)}`]
    const { api } = setup(() => json(page([...bad, 'mdi:ok', 'mdi:ok', 'a:b', 'c:d', 'constructor:x'], {
      mdi: { name: 5, author: 'x', license: null, palette: 'sim' }, a: { name: 'A', author: { name: 'Ana', url: 'https://ana.exemplo/' }, license: { title: 'MIT' }, palette: true },
      c: { name: 'C', author: { url: 'http://inseguro.exemplo' }, license: { spdx: 'MIT', url: 'javascript:alert(1)' } },
    })))
    const { hits } = await api.search('x', 0)
    expect(hits.map((h) => [h.id, h.palette, h.credit])).toEqual([
      ['mdi:ok', false, { set: 'mdi', author: '', license: '', url: '' }],
      ['a:b', true, { set: 'A', author: 'Ana', license: 'MIT', url: 'https://ana.exemplo/' }],
      ['c:d', false, { set: 'C', author: '', license: 'MIT', url: '' }],
      ['constructor:x', false, { set: 'constructor', author: '', license: '', url: '' }],
    ])
  })
  it.each([['texto', 'não é json'], ['lista', '[]'], ['sem ícones', '{"total":3}']])('recusa resposta inesperada: %s', async (_n, body) => {
    await expect(setup(() => new Response(body)).api.search('x', 0)).rejects.toThrow('inesperado')
  })
})

describe('endereço reserva', () => {
  it.each<[string, Reply]>([
    ['rede', offline],
    ['timeout', () => { throw new DOMException('demorou', 'TimeoutError') }],
    ['5xx', () => json({}, 503)],
    ['queda no meio', () => new Response(new ReadableStream({ start: (c) => c.error(new Error('caiu')) }))],
  ])('usa a reserva em falha de %s', async (_n, reply) => {
    const { api, urls } = setup(reply, () => json(page(['mdi:x'])))
    expect((await api.search('x', 0)).hits).toHaveLength(1)
    expect(urls().map((u) => new URL(u).host)).toEqual(['api.iconify.design', 'api2.iconify.design'])
  })
  it('avisa quando está sem internet', async () => {
    const { api, fetcher } = setup(offline, offline)
    await expect(api.search('x', 0)).rejects.toThrow('Sem conexão com a busca de ícones. Verifique a internet e tente de novo.')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('separa serviço fora do ar de falta de internet', async () => {
    await expect(setup(() => json({}, 500), () => json({}, 502)).api.search('x', 0)).rejects.toThrow('fora do ar')
  })
  it.each([[429, 'Espere um pouco'], [400, 'código 400']])('não insiste em %i', async (status, message) => {
    const { api, fetcher } = setup(() => json({}, status))
    await expect(api.search('x', 0)).rejects.toThrow(message)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('SVG de um ícone', () => {
  it('baixa com medidas numéricas', async () => {
    const { api, urls } = setup(() => svg())
    expect(await api.svg('mdi:database-outline')).toBe('<svg viewBox="0 0 24 24"/>')
    expect(urls()).toEqual(['https://api.iconify.design/mdi/database-outline.svg?height=auto'])
  })
  it.each(['', 'mdi', '../x:y', 'mdi:../../x', 'mdi:x?y', 'mdi:X', 'mdi:x\n', 'https://a.b:c'])('recusa o id %j sem ir à rede', async (id) => {
    const { api, fetcher } = setup()
    await expect(api.svg(id)).rejects.toThrow('identificador')
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('explica 404 e 429', async () => {
    await expect(setup(() => svg('', 'text/plain', 404)).api.svg('mdi:x')).rejects.toThrow('Este ícone não está mais disponível.')
    await expect(setup(() => svg('', 'text/plain', 429)).api.svg('mdi:x')).rejects.toThrow('Espere um pouco')
  })
  it('recusa outro tipo, outro corpo ou arquivo grande', async () => {
    await expect(setup(() => svg('<svg/>', 'text/html')).api.svg('mdi:x')).rejects.toThrow('inesperado')
    await expect(setup(() => svg('<html><svg/>')).api.svg('mdi:x')).rejects.toThrow('inesperado')
    const big = setup(() => svg('<svg>' + 'x'.repeat(1024 * 1024)))
    await expect(big.api.svg('mdi:x')).rejects.toThrow('grande demais')
    expect(big.fetcher).toHaveBeenCalledTimes(1)
  })
})
