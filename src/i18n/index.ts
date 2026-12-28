import { EN } from './en'

/**
 * Idiomas da interface. O texto em português é a própria chave: o código continua legível,
 * e o que faltar traduzir aparece em português em vez de sumir. Um teste confere que não falta nada.
 */
export type Lang = 'pt' | 'en'
let lang: Lang = 'pt'
export const setLang = (l: Lang) => { lang = l }
export const getLang = () => lang
export const locale = () => (lang === 'pt' ? 'pt-BR' : 'en')
/** Idioma da interface para um código como `pt-BR` ou `en-US`. Quem não lê português recebe inglês. */
export const langFor = (code: string | undefined): Lang => (/^pt(?![a-z])/i.test(code ?? '') ? 'pt' : 'en')

/** Traduz na hora de mostrar. `{nome}` no texto recebe o valor de mesmo nome. */
export function tr(text: string, values?: Record<string, string | number>): string {
  const s = lang === 'en' && Object.hasOwn(EN, text) ? EN[text] : text
  return values ? s.replace(/\{(\w+)\}/g, (all, k: string) => (Object.hasOwn(values, k) ? String(values[k]) : all)) : s
}
/** Marca um texto guardado numa constante, que só será traduzido com `tr` quando aparecer. */
export const mark = (text: string) => text
/** Para conteúdos inteiros que mudam com o idioma, como os exemplos. */
export const choose = <T>(by: Record<Lang, T>): T => by[lang]
/** Números com casas decimais escritos à mão. */
export const decimal = (s: string) => (lang === 'pt' ? s.replace('.', ',') : s.replace(',', '.'))

/** Textos de tabelas do app, para o teste conferir a tradução. */
export const TABLED = new Set<string>()
/** Faz os campos dados devolverem sempre o texto no idioma em uso, sem mudar quem os lê. */
export function localized<T extends object>(list: Iterable<T>, ...fields: (keyof T)[]) {
  for (const o of list) for (const f of fields) {
    // Quem já pega o nome de outra tabela acompanha o idioma por ela.
    const raw = Object.getOwnPropertyDescriptor(o, f)?.value as unknown
    if (typeof raw !== 'string') continue
    TABLED.add(raw)
    Object.defineProperty(o, f, { get: () => tr(raw), enumerable: true, configurable: true })
  }
}
