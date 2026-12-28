import { chmod, copyFile, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibItem } from '../electron/api'
import { openLibrary, writeSafe } from '../electron/library'

let base: string, root: string, cacheFile: string
const trash = vi.fn(async (path: string) => { await rm(path) })
const open = () => openLibrary({ root, cacheFile, trash })
const wait = (ms = 25) => new Promise((r) => setTimeout(r, ms))

const doc = (elements: unknown[] = [], extra: object = {}) => JSON.stringify({ app: 'prancheta', version: 1, ...extra, pages: [{ name: 'Página 1', elements }] })
const file = (...p: string[]) => join(root, ...p)
const json = async (...p: string[]) => JSON.parse(await readFile(file(...p), 'utf8'))
const board = (id: string, name: string, folder = '', text = doc()) => ({ id, name, folder, text })
const names = async (dir = '') => (await readdir(file(dir))).filter((f) => f.endsWith('.thinkdraw')).sort()

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'prancheta-'))
  root = join(base, 'boards')
  cacheFile = join(base, 'cache.json')
  trash.mockClear()
})
afterEach(() => rm(base, { recursive: true, force: true }))

describe('gravação atômica', () => {
  it('troca o conteúdo e não deixa temporários', async () => {
    const f = join(base, 'a.txt')
    await writeSafe(f, 'um')
    await writeSafe(f, 'dois')
    expect(await readFile(f, 'utf8')).toBe('dois')
    expect(await readdir(base)).toEqual(['a.txt'])
  })
  it('apaga o temporário quando falha', async () => {
    await mkdir(join(base, 'pasta', 'x'), { recursive: true })
    await expect(writeSafe(join(base, 'pasta'), 'um')).rejects.toThrow()
    expect(await readdir(base)).toEqual(['pasta'])
  })
  it('respeita um arquivo somente leitura', async () => {
    const f = join(base, 'a.txt')
    await writeFile(f, 'um')
    await chmod(f, 0o444)
    await expect(writeSafe(f, 'dois')).rejects.toThrow()
    expect(await readFile(f, 'utf8')).toBe('um')
    expect(await readdir(base)).toEqual(['a.txt'])
    await chmod(f, 0o666)
  })
  it.skipIf(process.platform === 'win32')('mantém links e permissões', async () => {
    const f = join(base, 'a.txt'), link = join(base, 'link.txt')
    await writeFile(f, 'um')
    await chmod(f, 0o600)
    await symlink(f, link)
    await writeSafe(link, 'dois')
    expect([await readFile(f, 'utf8'), (await lstat(link)).isSymbolicLink(), (await lstat(f)).mode & 0o777]).toEqual(['dois', true, 0o600])
  })
})

describe('arquivo aberto pelo sistema', () => {
  it('reconhece os da pasta de boards, inclusive por um caminho com atalho', async () => {
    const lib = open()
    await lib.save(board('board-1', 'Visão', 'Trabalho'))
    await writeFile(join(base, 'Fora.thinkdraw'), doc([], { id: 'board-1' }))
    await symlink(root, join(base, 'atalho'), 'junction')
    expect(await lib.idAt(file('Trabalho', 'Visão.thinkdraw'))).toBe('board-1')
    expect(await lib.idAt(join(base, 'atalho', 'Trabalho', 'Visão.thinkdraw'))).toBe('board-1')
    expect(await lib.idAt(join(base, 'Fora.thinkdraw'))).toBeNull()
  })
})

describe('leitura da pasta', () => {
  it('cria a pasta e começa vazia', async () => {
    expect(await open().state()).toEqual({ root, boards: [], folders: [], meta: { favorites: [], positions: {}, relations: [] } })
    expect((await lstat(root)).isDirectory()).toBe(true)
  })
  it('lista a raiz e um nível de coleções, ignorando o resto', async () => {
    await mkdir(file('Trabalho', 'fundo'), { recursive: true })
    await mkdir(file('.oculta'))
    await mkdir(join(base, 'fora'))
    const text = doc([], { id: 'abcdef' })
    for (const p of ['A.thinkdraw', '.x.thinkdraw', 'nota.txt', 'A.thinkdraw.12.tmp', 'Trabalho/B.thinkdraw', 'Trabalho/fundo/C.thinkdraw', '.oculta/D.thinkdraw', '../fora/E.thinkdraw']) await writeFile(file(p), text.replace('abcdef', `id-${p.replace(/\W/g, '-')}`))
    await symlink(join(base, 'fora'), file('atalho'), 'junction')
    const s = await open().state()
    expect(s.boards.map((b) => [b.folder, b.name]).sort()).toEqual([['', 'A'], ['Trabalho', 'B']])
    expect(s.folders).toEqual(['Trabalho'])
  })
  it('resume textos, ligações, páginas e itens', async () => {
    await mkdir(root)
    const page = (elements: unknown[]) => ({ name: 'p', elements })
    await writeFile(file('A.thinkdraw'), JSON.stringify({
      app: 'prancheta', version: 2, id: 'meu-id-1',
      pages: [page([{ type: 'shape', text: 'API' }, { type: 'board', board: 'outro-1' }, { type: 'shape', text: 7, goto: 'outro-2' }]), page([{ type: 'text', text: 'fila', goto: 'outro-1' }, { type: 'board', board: 'meu-id-1' }, { type: 'shape', board: 'nao-conta' }, null])],
    }))
    const [b] = (await open().state()).boards
    expect(b).toMatchObject({ id: 'meu-id-1', pages: 2, items: 6, text: 'API fila', links: ['outro-1', 'outro-2'] })
    const st = await lstat(file('A.thinkdraw'))
    expect([b.created, b.modified]).toEqual([Math.round(st.birthtimeMs), Math.round(st.mtimeMs)])
  })
  it('limita o texto da busca', async () => {
    const b = await open().save(board('abcdef', 'A', '', doc(Array.from({ length: 30 }, () => ({ type: 'text', text: 'x'.repeat(1000) })))))
    expect(b.text).toHaveLength(20000)
  })
  it('dá um id a quem não tem ou tem um inválido, sem mudar a data nem o resto', async () => {
    await mkdir(root)
    await writeFile(file('A.thinkdraw'), doc([{ type: 'text', text: 'oi', extra: { fica: true } }], { futuro: 1 }))
    await writeFile(file('B.thinkdraw'), doc([], { id: '../x' }))
    await utimes(file('A.thinkdraw'), new Date(1e12), new Date(1e12))
    const s = await open().state()
    for (const b of s.boards) {
      expect(b.id).toMatch(/^[\w-]{12}$/)
      expect((await json(`${b.name}.thinkdraw`)).id).toBe(b.id)
    }
    expect(s.boards.find((b) => b.name === 'A')!.modified).toBe(1e12)
    expect(await json('A.thinkdraw')).toMatchObject({ futuro: 1, pages: [{ elements: [{ extra: { fica: true } }] }] })
    expect((await open().state()).boards.map((b) => b.id).sort()).toEqual(s.boards.map((b) => b.id).sort())
  })
  it('não mostra nem altera o que não é da Prancheta', async () => {
    await mkdir(root)
    const bad = { 'a.thinkdraw': '{ quebrado', 'b.thinkdraw': '{"app":"outro","pages":[]}', 'c.thinkdraw': '', 'd.thinkdraw': '{"app":"prancheta","version":9,"pages":[]}' }
    for (const [f, t] of Object.entries(bad)) await writeFile(file(f), t)
    const lib = open()
    expect((await lib.state()).boards).toEqual([])
    expect((await lib.save(board('abcdef', 'A'))).name).toBe('A 2')
    for (const [f, t] of Object.entries(bad)) expect(await readFile(file(f), 'utf8')).toBe(t)
  })
})

describe('ids repetidos', () => {
  // Nas duas ordens alfabéticas, para a data decidir sozinha.
  it.each([['a', 'z'], ['z', 'a']])('sem histórico, a cópia mais recente ganha outro id: %s -> %s', async (original, copia) => {
    await mkdir(root)
    await writeFile(file(`${original}.thinkdraw`), doc([], { id: 'original-1' }))
    await wait()
    await copyFile(file(`${original}.thinkdraw`), file(`${copia}.thinkdraw`))
    const { boards } = await open().state()
    const id = (n: string) => boards.find((b) => b.name === n)!.id
    expect(id(original)).toBe('original-1')
    expect(id(copia)).not.toBe('original-1')
    expect((await json(`${copia}.thinkdraw`)).id).toBe(id(copia))
    expect((await json(`${original}.thinkdraw`)).id).toBe('original-1')
  })
  it('o original mantém o id mesmo regravado depois da cópia', async () => {
    const lib = open()
    await lib.save(board('original-1', 'Original'))
    await lib.state()
    await wait()
    await copyFile(file('Original.thinkdraw'), file('Copia.thinkdraw'))
    await wait()
    await lib.save(board('original-1', 'Original', '', doc([{ type: 'text', text: 'novo' }])))
    for (const l of [lib, open()]) {
      const { boards } = await l.state()
      expect(boards).toHaveLength(2)
      expect(boards.find((b) => b.id === 'original-1')).toMatchObject({ name: 'Original', text: 'novo' })
    }
  })
  it('resolve três cópias iguais', async () => {
    await mkdir(root)
    for (const n of ['a', 'b', 'c']) await writeFile(file(`${n}.thinkdraw`), doc([], { id: 'mesmo-id' }))
    const { boards } = await open().state()
    expect(new Set(boards.map((b) => b.id)).size).toBe(3)
    expect(boards.filter((b) => b.id === 'mesmo-id')).toHaveLength(1)
  })
})

describe('cache', () => {
  it('só relê o que mudou', async () => {
    await open().save(board('abcdef', 'A', '', doc([{ type: 'text', text: 'antes' }])))
    await open().state()
    const cache = JSON.parse(await readFile(cacheFile, 'utf8')), path = file('A.thinkdraw')
    cache[path].board.text = 'do cache'
    await writeFile(cacheFile, JSON.stringify(cache))
    expect((await open().state()).boards[0].text).toBe('do cache')
    await writeFile(path, doc([{ type: 'text', text: 'depois!' }], { id: 'abcdef' }))
    expect((await open().state()).boards[0].text).toBe('depois!')
  })
  it('não regrava sem mudança e esquece arquivos apagados', async () => {
    const lib = open()
    await lib.save(board('abcdef', 'A'))
    await lib.state()
    const { mtimeMs } = await lstat(cacheFile)
    await wait()
    await lib.state()
    await open().state()
    expect((await lstat(cacheFile)).mtimeMs).toBe(mtimeMs)
    await rm(file('A.thinkdraw'))
    expect((await lib.state()).boards).toEqual([])
    expect(await readFile(cacheFile, 'utf8')).toBe('{}')
  })
  it.each(['{ quebrado', '[]', '{"x":{"mtimeMs":"1"}}'])('descarta um cache corrompido: %s', async (text) => {
    await open().save(board('abcdef', 'A'))
    await writeFile(cacheFile, text)
    expect((await open().state()).boards.map((b) => b.id)).toEqual(['abcdef'])
  })
  it('guarda a data de criação original entre gravações e sessões', async () => {
    const lib = open(), { created } = await lib.save(board('abcdef', 'A'))
    await wait()
    expect((await lib.save(board('abcdef', 'A', '', doc([{ type: 'text', text: 'x' }])))).created).toBe(created)
    expect((await open().state()).boards[0].created).toBe(created)
  })
})

describe('salvar', () => {
  it('cria na coleção com o id do parâmetro e preserva o resto', async () => {
    const lib = open(), b = await lib.save(board('abcdef', 'Meu board', 'Casa', doc([{ type: 'text', text: 'oi' }], { id: 'outro-id', futuro: [1] })))
    expect(b).toMatchObject({ id: 'abcdef', name: 'Meu board', folder: 'Casa', items: 1 })
    expect(await json('Casa', 'Meu board.thinkdraw')).toEqual({ app: 'prancheta', version: 1, id: 'abcdef', futuro: [1], pages: [{ name: 'Página 1', elements: [{ type: 'text', text: 'oi' }] }] })
    expect((await lib.read('abcdef')).info).toEqual(b)
  })
  it('regrava no lugar atual, sem mover nem renomear', async () => {
    const lib = open()
    await lib.save(board('abcdef', 'A', 'Casa'))
    expect(await lib.save(board('abcdef', 'Outro nome', 'Outra', doc([{ type: 'text', text: 'v2' }])))).toMatchObject({ name: 'A', folder: 'Casa', text: 'v2' })
    expect(await readdir(root)).toEqual(['Casa'])
  })
  it('acha o board renomeado ou movido no Explorer', async () => {
    const lib = open()
    await lib.save(board('abcdef', 'A'))
    await mkdir(file('Nova'))
    await rename(file('A.thinkdraw'), file('Nova', 'B.thinkdraw'))
    expect(await lib.save(board('abcdef', 'A', '', doc([{ type: 'text', text: 'v2' }])))).toMatchObject({ name: 'B', folder: 'Nova' })
    expect(await names()).toEqual([])
  })
  it('numera nomes repetidos sem diferenciar maiúsculas', async () => {
    const lib = open()
    const r = [await lib.save(board('board-1', 'Fluxo')), await lib.save(board('board-2', 'FLUXO')), await lib.save(board('board-3', 'fluxo')), await lib.save(board('board-4', 'Fluxo', 'Outra'))]
    expect(r.map((b) => b.name)).toEqual(['Fluxo', 'FLUXO 2', 'fluxo 3', 'Fluxo'])
  })
  it.each([
    ['../../fora', 'fora'], ['..\\..\\fora', 'fora'], ['C:\\Windows\\x', 'CWindowsx'], ['a<b>:"/\\|?*\u0007c', 'abc'], ['  . nome . ', 'nome'],
    ['..', 'Sem título'], ['', 'Sem título'], ['CON', 'Sem título'], ['nul.txt', 'txt'], ['com1 .con.fim', 'fim'], ['Console', 'Console'], ['x'.repeat(300), 'x'.repeat(100)],
  ])('limpa o nome %j', async (name, clean) => {
    const b = await open().save(board('abcdef', name))
    expect(b.name).toBe(clean)
    expect(await names()).toEqual([`${clean}.thinkdraw`])
    expect((await readdir(base)).sort()).toEqual(['boards', 'cache.json'])
  })
  it('não sai da pasta pela coleção', async () => {
    const lib = open()
    expect((await lib.save(board('board-1', 'A', '../../fora'))).folder).toBe('fora')
    await expect(lib.save(board('board-2', 'B', '..'))).rejects.toThrow('coleção')
    await expect(lib.save(board('board-3', 'C', 'NUL'))).rejects.toThrow('coleção')
    await mkdir(join(base, 'alvo'))
    await symlink(join(base, 'alvo'), file('atalho'), 'junction')
    await expect(lib.save(board('board-4', 'D', 'atalho'))).rejects.toThrow('atalho')
    expect(await readdir(join(base, 'alvo'))).toEqual([])
    expect((await readdir(base)).sort()).toEqual(['alvo', 'boards', 'cache.json'])
  })
  it('recusa id ou conteúdo inválido', async () => {
    const lib = open()
    for (const id of ['../../x', 'curto', '', 'x'.repeat(65)]) await expect(lib.save(board(id, 'A'))).rejects.toThrow('identificador')
    for (const text of ['{', '[]', '{"app":"outro","pages":[]}', '{"app":"prancheta"}']) await expect(lib.save(board('abcdef', 'A', '', text))).rejects.toThrow('desenho do ThinkDraw')
    await expect(lib.read('../../x')).rejects.toThrow('não está mais')
    expect((await lib.state()).boards).toEqual([])
  })
})

describe('renomear, mover, duplicar e apagar', () => {
  it('renomeia sem mudar o id, inclusive só maiúsculas', async () => {
    const lib = open()
    await lib.save(board('board-1', 'fluxo'))
    await lib.save(board('board-2', 'Outro'))
    expect(await lib.rename('board-1', 'FLUXO')).toMatchObject({ id: 'board-1', name: 'FLUXO' })
    expect(await names()).toEqual(['FLUXO.thinkdraw', 'Outro.thinkdraw'])
    expect((await lib.rename('board-1', 'outro')).name).toBe('outro 2')
    expect((await lib.rename('board-1', 'Outro')).name).toBe('Outro 2')
    expect((await lib.rename('board-1', '../x')).name).toBe('x')
    expect((await open().state()).boards.map((b) => [b.id, b.name]).sort()).toEqual([['board-1', 'x'], ['board-2', 'Outro']])
  })
  it('move entre coleções e resolve nomes repetidos', async () => {
    const lib = open()
    await lib.save(board('board-1', 'A'))
    await lib.save(board('board-2', 'a', 'Casa'))
    expect(await lib.move('board-1', 'casa')).toMatchObject({ name: 'A 2', folder: 'Casa' })
    expect(await lib.move('board-1', 'Casa')).toMatchObject({ name: 'A 2', folder: 'Casa' })
    expect(await lib.move('board-1', '')).toMatchObject({ name: 'A 2', folder: '' })
    await expect(lib.move('board-1', '..')).rejects.toThrow('coleção')
  })
  it('duplica com outro id', async () => {
    const lib = open()
    await lib.save(board('board-1', 'A', 'Casa', doc([{ type: 'text', text: 'oi' }])))
    const c = await lib.duplicate('board-1')
    expect(c).toMatchObject({ name: 'A (cópia)', folder: 'Casa', text: 'oi' })
    expect(c.id).not.toBe('board-1')
    expect((await json('Casa', 'A (cópia).thinkdraw')).id).toBe(c.id)
    expect((await lib.duplicate('board-1')).name).toBe('A (cópia) 2')
    await lib.rename('board-1', 'n'.repeat(100))
    expect((await lib.duplicate('board-1')).name).toBe(`${'n'.repeat(92)} (cópia)`)
  })
  it('manda para a lixeira e limpa os metadados', async () => {
    const lib = open()
    for (const n of [1, 2, 3]) await lib.save(board(`board-${n}`, `B${n}`))
    await lib.saveMeta({
      favorites: ['board-1', 'board-2'], positions: { 'board-1': { x: 1, y: 2 }, 'board-2': { x: 3, y: 4 } },
      relations: [{ id: 'r1', a: 'board-1', b: 'board-2', text: '' }, { id: 'r2', a: 'board-2', b: 'board-3', text: 'usa' }],
    })
    await lib.trash('board-1')
    expect(trash).toHaveBeenCalledExactlyOnceWith(file('B1.thinkdraw'))
    expect(await json('biblioteca.json')).toEqual({ favorites: ['board-2'], positions: { 'board-2': { x: 3, y: 4 } }, relations: [{ id: 'r2', a: 'board-2', b: 'board-3', text: 'usa' }] })
    await expect(lib.trash('board-1')).rejects.toThrow('não está mais')
    trash.mockRejectedValueOnce(new Error('Failed to move item'))
    await expect(lib.trash('board-2')).rejects.toThrow('Lixeira')
    expect((await lib.state()).meta.favorites).toEqual(['board-2'])
  })
})

describe('coleções', () => {
  it('cria, recusa repetidas e limpa o nome', async () => {
    const lib = open()
    expect(await lib.folderCreate('../Casa')).toBe('Casa')
    await expect(lib.folderCreate('CASA')).rejects.toThrow('Já existe')
    await expect(lib.folderCreate(' .. ')).rejects.toThrow('nome válido')
    await expect(lib.folderCreate('con')).rejects.toThrow('nome válido')
    expect((await lib.state()).folders).toEqual(['Casa'])
  })
  it('renomeia levando os boards', async () => {
    const lib = open()
    await lib.save(board('board-1', 'A', 'Casa'))
    await lib.folderCreate('Outra')
    expect(await lib.folderRename('Casa', 'CASA')).toBe('CASA')
    expect(await readdir(root)).toContain('CASA')
    await expect(lib.folderRename('CASA', 'outra')).rejects.toThrow('Já existe')
    await expect(lib.folderRename('../boards', 'x')).rejects.toThrow('não existe mais')
    expect(await lib.folderRename('CASA', '../Lar')).toBe('Lar')
    const s = await lib.state()
    expect(s.folders).toEqual(['Lar', 'Outra'])
    expect(s.boards).toMatchObject([{ id: 'board-1', name: 'A', folder: 'Lar' }])
  })
  it('ao remover, devolve os boards para a raiz e apaga a pasta vazia', async () => {
    const lib = open()
    await lib.save(board('board-1', 'A'))
    await lib.save(board('board-2', 'A', 'Casa'))
    await lib.folderRemove('Casa')
    const s = await lib.state()
    expect(s.folders).toEqual([])
    expect(s.boards.map((b) => [b.id, b.name, b.folder]).sort()).toEqual([['board-1', 'A', ''], ['board-2', 'A 2', '']])
    for (const f of ['', '..', 'Casa']) await expect(lib.folderRemove(f)).rejects.toThrow('não existe mais')
  })
  it('não apaga uma pasta que ainda tem arquivos', async () => {
    const lib = open()
    await lib.save(board('board-1', 'A', 'Casa'))
    await writeFile(file('Casa', 'notas.txt'), 'importante')
    await writeFile(file('Casa', 'estranho.thinkdraw'), 'lixo')
    await lib.folderRemove('Casa')
    expect((await readdir(file('Casa'))).sort()).toEqual(['estranho.thinkdraw', 'notas.txt'])
    expect((await lib.state()).boards[0].folder).toBe('')
  })
})

describe('favoritos e conexões', () => {
  const rel = (id: string, a: string, b: string, text = '') => ({ id, a, b, text })
  it('esconde o que aponta para boards ausentes sem perder ao gravar', async () => {
    const lib = open()
    for (const n of [1, 2, 3]) await lib.save(board(`board-${n}`, `B${n}`))
    const all = { favorites: ['board-1', 'board-3'], positions: { 'board-1': { x: 1, y: 1 }, 'board-3': { x: 3, y: 3 } }, relations: [rel('r1', 'board-1', 'board-2'), rel('r2', 'board-2', 'board-3')] }
    await lib.saveMeta(all)
    await rename(file('B3.thinkdraw'), join(base, 'B3'))
    const { meta } = await lib.state()
    expect(meta).toEqual({ favorites: ['board-1'], positions: { 'board-1': { x: 1, y: 1 } }, relations: [rel('r1', 'board-1', 'board-2')] })
    // O board volta antes de a interface saber: a conexão dele não pode sumir junto.
    await rename(join(base, 'B3'), file('B3.thinkdraw'))
    await expect(lib.read('board-3')).resolves.toBeTruthy()
    await lib.saveMeta({ ...meta, relations: [] })
    expect((await lib.state()).meta).toEqual({ ...all, relations: [rel('r2', 'board-2', 'board-3')] })
    await lib.saveMeta({ favorites: [], positions: {}, relations: [] })
    expect((await lib.state()).meta).toEqual({ favorites: [], positions: {}, relations: [] })
  })
  it('valida ao gravar', async () => {
    const lib = open()
    for (const n of [1, 2, 3]) await lib.save(board(`board-${n}`, `B${n}`))
    await lib.saveMeta({
      favorites: ['board-1', 'board-1', '../x'], positions: { 'board-1': { x: NaN, y: 0 }, 'board-2': { x: 1, y: 2, z: 3 } } as never,
      relations: [rel('r1', 'board-1', 'board-2', 't'.repeat(300)), rel('r2', 'board-2', 'board-1'), rel('r3', 'board-1', 'board-1'), rel('r4', 'board-1', 'board-3')],
    })
    expect(await json('biblioteca.json')).toEqual({ favorites: ['board-1'], positions: { 'board-2': { x: 1, y: 2 } }, relations: [rel('r1', 'board-1', 'board-2', 't'.repeat(200)), rel('r4', 'board-1', 'board-3')] })
    await expect(lib.saveMeta(null as never)).rejects.toThrow('inválidos')
  })
  it.each(['{ quebrado', '', '[]', '"x"'])('guarda o arquivo corrompido antes de recomeçar: %j', async (text) => {
    await mkdir(root)
    await writeFile(file('biblioteca.json'), text)
    const lib = open()
    await lib.saveMeta({ favorites: ['board-1'], positions: {}, relations: [] })
    const kept = (await readdir(root)).filter((f) => /^biblioteca\.json\.corrompido-\d+$/.test(f))
    expect(kept).toHaveLength(1)
    expect(await readFile(file(kept[0]), 'utf8')).toBe(text)
    expect((await json('biblioteca.json')).favorites).toEqual(['board-1'])
  })
})

describe('ícones', () => {
  const icon = (over: Partial<LibItem> = {}): LibItem => ({ id: 'i1', name: 'Banco', group: '', kind: 'icon', src: '<svg/>', w: 24, h: 24, ...over })
  it('guarda e lê de volta', async () => {
    const items = [icon({ credit: { set: 'MDI', author: 'P', license: 'Apache 2.0', url: '' } }), icon({ id: 'i2', kind: 'drawing', src: 'data:image/png;base64,AA', elements: '[]' })]
    expect(await open().icons()).toEqual([])
    await open().saveIcons(items)
    expect(await open().icons()).toEqual(items)
  })
  it.each([
    ['src sem imagem', { src: 'javascript:alert(1)' }], ['tipo de imagem', { src: 'data:text/html;base64,AA' }], ['tamanho', { src: '<svg' + 'x'.repeat(3 * 1024 * 1024) }],
    ['kind', { kind: 'outro' }], ['medidas', { w: 0 }], ['crédito', { credit: { set: 1 } }],
  ])('recusa item inválido e mantém o que havia: %s', async (_n, over) => {
    const lib = open()
    await lib.saveIcons([icon()])
    await expect(lib.saveIcons([icon(), icon(over as never)])).rejects.toThrow('Banco')
    expect(await lib.icons()).toEqual([icon()])
  })
  it('limita a quantidade', async () => {
    await expect(open().saveIcons(Array.from({ length: 5001 }, (_, i) => icon({ id: `i${i}` })))).rejects.toThrow('5000')
  })
  it('guarda uma cópia quando só parte do arquivo se aproveita', async () => {
    await mkdir(root)
    const text = JSON.stringify([icon(), { id: 'x', kind: 'futuro' }])
    await writeFile(file('icones.json'), text)
    const lib = open()
    expect(await lib.icons()).toEqual([icon()])
    expect(await lib.icons()).toEqual([icon()])
    const kept = (await readdir(root)).filter((f) => f.includes('corrompido'))
    expect(kept).toHaveLength(1)
    expect(await readFile(file(kept[0]), 'utf8')).toBe(text)
  })
  it('não sobrescreve um arquivo corrompido', async () => {
    await mkdir(root)
    await writeFile(file('icones.json'), '[{')
    await open().saveIcons([icon()])
    const kept = (await readdir(root)).find((f) => f.startsWith('icones.json.corrompido-'))!
    expect(await readFile(file(kept), 'utf8')).toBe('[{')
    expect(await open().icons()).toEqual([icon()])
  })
})

describe('fila', () => {
  it('salvamentos seguidos do mesmo board não se atropelam', async () => {
    const lib = open()
    await Promise.all(Array.from({ length: 12 }, (_, i) => lib.save(board('abcdef', 'A', '', doc([{ type: 'text', text: `v${i}` }])))))
    expect(await names()).toEqual(['A.thinkdraw'])
    expect((await lib.state()).boards).toMatchObject([{ id: 'abcdef', text: 'v11' }])
  })
  it('um erro não trava as próximas operações', async () => {
    const lib = open()
    const r = await Promise.allSettled([lib.save(board('x', 'A')), lib.rename('nao-existe', 'B'), lib.save(board('board-1', 'A')), lib.save(board('board-2', 'A'))])
    expect(r.map((x) => x.status)).toEqual(['rejected', 'rejected', 'fulfilled', 'fulfilled'])
    expect(await names()).toEqual(['A 2.thinkdraw', 'A.thinkdraw'])
  })
  it('explica erros do sistema em português', async () => {
    const lib = open()
    await lib.save(board('abcdef', 'A'))
    await rm(root, { recursive: true })
    await writeFile(root, 'agora é um arquivo')
    await expect(lib.state()).rejects.toThrow('Não foi possível abrir a pasta de boards')
  })
})

describe('arquivos de quando o app se chamava Prancheta', () => {
  const old = 'Antigo.prancheta'
  beforeEach(async () => { await mkdir(root); await writeFile(file(old), doc([], { id: 'antigo-1' })) })
  it('aparecem, abrem e são regravados no mesmo arquivo', async () => {
    const lib = open(), [b] = (await lib.state()).boards
    expect([b.id, b.name, b.file]).toEqual(['antigo-1', 'Antigo', old])
    await lib.save(board('antigo-1', 'Antigo', '', doc([{ type: 'x' }])))
    expect(await readdir(root)).toEqual([old])
  })
  it('mantêm a extensão ao renomear, mover e voltar para a raiz', async () => {
    const lib = open()
    expect((await lib.rename('antigo-1', 'Novo nome')).file).toBe('Novo nome.prancheta')
    expect((await lib.move('antigo-1', 'Pasta')).file).toBe('Novo nome.prancheta')
    await lib.folderRemove('Pasta')
    expect(await readdir(root)).toEqual(['Novo nome.prancheta'])
  })
  it('não ficam com o mesmo nome de um board novo', async () => {
    const lib = open()
    expect((await lib.save(board('novo-01', 'Antigo'))).file).toBe('Antigo 2.thinkdraw')
    expect((await lib.duplicate('antigo-1')).file).toBe('Antigo (cópia).thinkdraw')
  })
})
