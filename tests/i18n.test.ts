import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { EN } from '../src/i18n/en'
import { langFor, setLang, TABLED, tr } from '../src/i18n'

/** Código sem comentários, para só sobrar o que roda. */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\/])\/\/.*$/gm, '$1')
const sources = ['src', 'electron'].flatMap((d) => (readdirSync(d, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/i18n/.test(f)).map((f) => ({ file: join(d, f), code: strip(readFileSync(join(d, f), 'utf8')) })))
const literal = /'((?:[^'\\\n]|\\.)*)'/g
const unescape = (s: string) => s.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1')
/** Textos dentro de `tr(...)` e `mark(...)`, inclusive os dois lados de uma escolha. */
const wrapped = () => {
  const out = new Map<string, string>()
  for (const { file, code } of sources) for (const m of code.matchAll(/(?<![\w.])(?:tr|mark)\(/g)) {
    let depth = 1, i = m.index + m[0].length, first = ''
    for (; i < code.length && depth; i++) {
      if (code[i] === "'") { const j = i; for (i++; code[i] !== "'"; i++) if (code[i] === '\\') i++; if (depth === 1) first += code.slice(j, i + 1); continue }
      if (code[i] === ',' && depth === 1) break
      if ('([{'.includes(code[i])) depth++
      if (')]}'.includes(code[i])) depth--
    }
    for (const l of first.matchAll(literal)) if (/[a-zà-ú]/i.test(l[1])) out.set(unescape(l[1]), file)
  }
  return out
}

beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  vi.stubGlobal('window', { prancheta: {} }); vi.stubGlobal('innerWidth', 1000)
  // Carregadas com o app em inglês: o que for traduzido cedo demais fica preso no idioma errado e aparece aqui.
  vi.stubGlobal('navigator', { language: 'en-US', userAgent: '' })
  const { ACTIONS } = await import('../src/actions'), { SHAPES } = await import('../src/core/shapes'), { EVENTS } = await import('../src/sound/events'), { RECIPES } = await import('../src/sound/synth')
  await import('../src/core/templates'); await import('../src/ui/signs')
  for (const g of [...ACTIONS.map((a) => a.grupo), ...Object.values(SHAPES).map((s) => s.grupo), ...Object.values(EVENTS).map((e) => e.grupo), ...Object.values(RECIPES).map((r) => r.tipo)]) TABLED.add(g)
  setLang('pt')
})
afterEach(() => setLang('pt'))

describe('tradução', () => {
  it('todo texto usado tem versão em inglês', () => {
    // Nomes próprios ficam iguais nos dois idiomas e não precisam de entrada.
    const same = new Set(['Titan Stele', 'Barlow', 'Atkinson Hyperlegible', 'OpenDyslexic', 'Segoe UI'])
    const missing = [...wrapped().keys(), ...TABLED].filter((k) => !Object.hasOwn(EN, k) && !same.has(k))
    expect(missing).toEqual([])
  })
  it('não sobra tradução sem uso', () => {
    const used = new Set([...wrapped().keys(), ...TABLED]), loose = new Set(sources.flatMap(({ code }) => [...code.matchAll(literal)].map((l) => unescape(l[1]))))
    expect(Object.keys(EN).filter((k) => !used.has(k) && !loose.has(k))).toEqual([])
  })
  it('as duas versões têm as mesmas lacunas e teclas', () => {
    const parts = (s: string) => (s.match(/\{\w+\}|\[\[[\w-]+\]\]|\(\(\w+\)\)/g) ?? []).sort()
    for (const [pt, en] of Object.entries(EN)) expect([pt, parts(en)]).toEqual([pt, parts(pt)])
  })
  it('nenhum texto com acento fica fora da tradução', () => {
    const known = new Set([...wrapped().keys(), ...TABLED])
    // Amostras de letras, nomes de idioma, avisos só para o console e palavras aceitas nos diagramas.
    const fine = /^(Ação ãõçé|Aãg|Português|Fonte (da interface|de título) indisponível; usando Barlow\.|formato não aceito)$/
    const left = sources.filter(({ file }) => !/dsl\.ts$|templates\.ts$|ttf\.ts$|model\.ts$|Access\.tsx$|vision\.ts$/.test(file)).flatMap(({ file, code }) =>
      [...code.matchAll(literal)].map((l) => unescape(l[1])).concat([...code.matchAll(/>([^<>{}'\n]*[À-ú][^<>{}'\n]*)</g)].map((m) => m[1].trim())).filter((s) => /[À-ú]/.test(s) && !known.has(s) && !fine.test(s)).map((s) => `${file}: ${s}`))
    expect(left).toEqual([])
  })
})

it('troca valores e respeita o idioma', () => {
  expect(tr('Mover para {nome}', { nome: '$& {n}' })).toBe('Mover para $& {n}')
  setLang('en')
  expect([tr('Mover para {nome}', { nome: 'Rede' }), tr('texto sem tradução')]).toEqual(['Move to Rede', 'texto sem tradução'])
  expect(['pt', 'pt-BR', 'pt_PT', 'en-US', 'es', undefined].map(langFor)).toEqual(['pt', 'pt', 'pt', 'en', 'en', 'en'])
})
it('tabelas acompanham a troca na hora', async () => {
  const { SHAPES } = await import('../src/core/shapes'), { act } = await import('../src/actions')
  const now = () => [SHAPES.database.nome, act.desfazer.nome]
  expect(now()).toEqual(['Banco de dados', 'Desfazer'])
  setLang('en')
  expect(now()).toEqual(['Database', 'Undo'])
  expect(act['forma-database'].nome).toBe('Database')
  setLang('pt')
  expect(act['forma-database'].nome).toBe('Banco de dados')
})
it('diagramas por texto aceitam os dois idiomas em qualquer interface', async () => {
  const { example, parse } = await import('../src/core/dsl')
  const shape = () => { const p = parse(example()); return [p.flow, p.errors, [...p.nodes.values()].map((n) => n.kind), p.edges.length, p.groups[0].items.length] }
  const pt = shape()
  setLang('en')
  expect(shape()).toEqual(pt)
  expect(parse('direction: down\nA (queue) -> B (fila)').nodes.get('a')?.kind).toBe('queue')
})
