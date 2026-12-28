import { isOpening, isSound, RECIPES, type OpeningId, type SoundId } from './synth'
import { localized, tr } from '../i18n'

/** Cada interação que pode ter som. */
export const EVENTS = {
  botao: { nome: 'Botões', grupo: 'Cliques' },
  opcao: { nome: 'Abas e opções', grupo: 'Cliques' },
  ligar: { nome: 'Ligar algo', grupo: 'Cliques' },
  desligar: { nome: 'Desligar algo', grupo: 'Cliques' },
  menu: { nome: 'Abrir menu', grupo: 'Cliques' },
  digitar: { nome: 'Digitar', grupo: 'Cliques' },
  ferramenta: { nome: 'Trocar de ferramenta', grupo: 'No quadro' },
  selecionar: { nome: 'Selecionar', grupo: 'No quadro' },
  criar: { nome: 'Criar forma', grupo: 'No quadro' },
  conectar: { nome: 'Ligar com seta', grupo: 'No quadro' },
  encaixe: { nome: 'Alinhar com outra forma', grupo: 'No quadro' },
  soltar: { nome: 'Soltar depois de mover', grupo: 'No quadro' },
  riscar: { nome: 'Desenho livre', grupo: 'No quadro' },
  apagar: { nome: 'Apagar', grupo: 'No quadro' },
  desfazer: { nome: 'Desfazer', grupo: 'No quadro' },
  refazer: { nome: 'Refazer', grupo: 'No quadro' },
  abrir: { nome: 'Abrir board', grupo: 'Telas e avisos' },
  voltar: { nome: 'Voltar aos boards', grupo: 'Telas e avisos' },
  janela: { nome: 'Abrir janela', grupo: 'Telas e avisos' },
  fechar: { nome: 'Fechar janela', grupo: 'Telas e avisos' },
  salvar: { nome: 'Salvar', grupo: 'Telas e avisos' },
  exportar: { nome: 'Exportar', grupo: 'Telas e avisos' },
  aviso: { nome: 'Aviso', grupo: 'Telas e avisos' },
  erro: { nome: 'Erro', grupo: 'Telas e avisos' },
} as const
export type EventId = keyof typeof EVENTS
localized(Object.values(EVENTS) as { nome: string }[], 'nome')
export const EVENT_IDS = Object.keys(EVENTS) as EventId[]

/** Som escolhido: um dos nossos, `meu:` e o id de um arquivo trazido pelo usuário, ou nenhum. */
export type Choice = SoundId | `meu:${string}` | 'nenhum'
export interface Tuning {
  sound: Choice
  /** 0 a 1,5. */
  volume: number
  /** Velocidade de reprodução: 0,5 (grave) a 2 (agudo). */
  pitch: number
  /** Reforço ou corte de agudos, em dB. */
  bright: number
  /** Duração da ressonância: 0,3 (seco) a 2 (longo). */
  tail: number
}
export type KitId = 'crocante' | 'mecanico' | 'macio' | 'escritorio'
export interface SoundPrefs { on: boolean; volume: number; opening: OpeningId | 'nenhuma'; openingVolume: number; /** Nulo depois de mexer num som à mão. */ kit: KitId | null; events: Record<EventId, Tuning> }

type Row = [sound: SoundId | 'nenhum', volume?: number, pitch?: number, tail?: number]
/** Conjuntos prontos. O volume é menor no que se repete muito. */
export const KITS: Record<KitId, { nome: string; sobre: string; events: Record<EventId, Row> }> = {
  crocante: { nome: 'Crocante', sobre: 'Mouse e teclas nítidos', events: {
    botao: ['mouse', 0.75], opcao: ['mouseSeco', 0.7], ligar: ['interruptor', 0.7], desligar: ['interruptorVolta', 0.65], menu: ['caneta', 0.45, 1.15, 0.7], digitar: ['azul', 0.42],
    ferramenta: ['marrom', 0.7, 1.1], selecionar: ['mouseSeco', 0.4, 0.85], criar: ['encaixe', 0.85], conectar: ['trinco', 0.75], encaixe: ['roda', 0.4], soltar: ['creme', 0.5, 1.15], riscar: ['lapis', 0.28], apagar: ['borracha', 0.6],
    desfazer: ['catraca', 0.55, 0.85], refazer: ['catraca', 0.55, 1.15], abrir: ['papel', 0.6], voltar: ['papel', 0.5, 0.85], janela: ['caneta', 0.6], fechar: ['mouseMacio', 0.7], salvar: ['grampeador', 0.6], exportar: ['carimbo', 0.85], aviso: ['estalo', 0.5], erro: ['toctoc', 0.8] } },
  mecanico: { nome: 'Teclado mecânico', sobre: 'Cada gesto é uma tecla', events: {
    botao: ['azul', 0.7], opcao: ['marrom', 0.65], ligar: ['azul', 0.7, 1.12], desligar: ['azul', 0.6, 0.88], menu: ['marrom', 0.6, 0.9], digitar: ['azul', 0.5],
    ferramenta: ['vermelho', 0.75], selecionar: ['vermelho', 0.4, 1.2], criar: ['creme', 0.9], conectar: ['espaco', 0.75], encaixe: ['roda', 0.4], soltar: ['creme', 0.6], riscar: ['nenhum'], apagar: ['maquina', 0.55, 0.85],
    desfazer: ['marrom', 0.65, 0.85], refazer: ['marrom', 0.65, 1.15], abrir: ['espaco', 0.75], voltar: ['espaco', 0.65, 0.88], janela: ['azul', 0.65, 0.9], fechar: ['vermelho', 0.6], salvar: ['espaco', 0.8], exportar: ['maquina', 0.75], aviso: ['marrom', 0.6, 1.3], erro: ['toctoc', 0.8] } },
  macio: { nome: 'Macio', sobre: 'Baixinho e arredondado', events: {
    botao: ['mouseMacio', 0.6], opcao: ['mouseMacio', 0.5, 1.2], ligar: ['mouseMacio', 0.6, 1.25], desligar: ['mouseMacio', 0.6, 0.85], menu: ['mouseMacio', 0.45], digitar: ['vermelho', 0.28],
    ferramenta: ['mouseMacio', 0.55, 1.1], selecionar: ['nenhum'], criar: ['creme', 0.55], conectar: ['creme', 0.5, 1.25], encaixe: ['roda', 0.22, 0.8], soltar: ['mouseMacio', 0.45, 0.8], riscar: ['lapis', 0.16], apagar: ['borracha', 0.35],
    desfazer: ['mouseMacio', 0.55, 0.8], refazer: ['mouseMacio', 0.55, 1.15], abrir: ['papel', 0.32], voltar: ['papel', 0.28, 0.85], janela: ['estalo', 0.35, 0.8], fechar: ['mouseMacio', 0.45, 0.9], salvar: ['sobe', 0.35], exportar: ['sino', 0.35], aviso: ['estalo', 0.35], erro: ['desce', 0.45] } },
  escritorio: { nome: 'Escritório antigo', sobre: 'Máquina de escrever, carimbo e papel', events: {
    botao: ['caneta', 0.6], opcao: ['encaixe', 0.6], ligar: ['interruptor', 0.75], desligar: ['interruptorVolta', 0.7], menu: ['trinco', 0.5], digitar: ['maquina', 0.4],
    ferramenta: ['caneta', 0.6, 1.15], selecionar: ['roda', 0.4], criar: ['carimbo', 0.8], conectar: ['grampeador', 0.7], encaixe: ['roda', 0.4], soltar: ['mouseMacio', 0.6], riscar: ['lapis', 0.34], apagar: ['borracha', 0.7],
    desfazer: ['papel', 0.45, 1.2, 0.6], refazer: ['papel', 0.45, 1.35, 0.6], abrir: ['papel', 0.7], voltar: ['papel', 0.6, 0.85], janela: ['trinco', 0.65], fechar: ['trinco', 0.5, 0.85], salvar: ['carimbo', 0.85, 1.1], exportar: ['maquina', 0.75], aviso: ['sino', 0.4], erro: ['toctoc', 0.8] } },
}
localized(Object.values(KITS), 'nome', 'sobre')
export const kitEvents = (id: KitId) => Object.fromEntries(EVENT_IDS.map((e) => { const [sound, volume = 0.6, pitch = 1, tail = 1] = KITS[id].events[e]; return [e, { sound, volume, pitch, bright: 0, tail }] })) as Record<EventId, Tuning>

export const DEFAULT_SOUND: SoundPrefs = { on: true, volume: 0.6, opening: 'ideia', openingVolume: 0.7, kit: 'crocante', events: kitEvents('crocante') }

const range = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
const isChoice = (v: unknown): v is Choice => v === 'nenhum' || isSound(v) || (typeof v === 'string' && /^meu:[\w-]{4,64}$/.test(v))
export function readSound(raw: unknown): SoundPrefs {
  const v = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>, D = DEFAULT_SOUND, ev = (typeof v.events === 'object' && v.events ? v.events : {}) as Record<string, Partial<Tuning> | undefined>
  return {
    on: typeof v.on === 'boolean' ? v.on : D.on, volume: range(v.volume, 0, 1, D.volume), openingVolume: range(v.openingVolume, 0, 1, D.openingVolume),
    opening: v.opening === 'nenhuma' || isOpening(v.opening) ? v.opening : D.opening, kit: v.kit === null ? null : typeof v.kit === 'string' && Object.hasOwn(KITS, v.kit) ? (v.kit as KitId) : D.kit,
    events: Object.fromEntries(EVENT_IDS.map((id) => {
      const e = ev[id] ?? {}, d = D.events[id]
      return [id, { sound: isChoice(e.sound) ? e.sound : d.sound, volume: range(e.volume, 0, 1.5, d.volume), pitch: range(e.pitch, 0.5, 2, d.pitch), bright: range(e.bright, -18, 18, d.bright), tail: range(e.tail, 0.3, 2, d.tail) }]
    })) as Record<EventId, Tuning>,
  }
}
export const soundName = (c: Choice, mine: { id: string; name: string }[]) => (c === 'nenhum' ? tr('Nenhum') : c.startsWith('meu:') ? mine.find((m) => `meu:${m.id}` === c)?.name ?? tr('Som que não existe mais') : RECIPES[c as SoundId].nome)
