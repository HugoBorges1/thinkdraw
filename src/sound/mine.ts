import { create } from 'zustand'
import { tr } from '../i18n'

/** Sons trazidos pelo usuário. Ficam no banco local do app, fora da pasta de boards. */
export interface MySound { id: string; name: string; data: ArrayBuffer }
export const useMine = create<{ list: MySound[] }>(() => ({ list: [] }))

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('sons', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('sons', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(new Error(tr('Não foi possível abrir seus sons.')))
})
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try { return await new Promise<T>((ok, no) => { const r = fn(db.transaction('sons', mode).objectStore('sons')); r.onsuccess = () => ok(r.result); r.onerror = () => no(new Error(tr('Não foi possível guardar este som.'))) }) } finally { db.close() }
}
export const readMine = async () => useMine.setState({ list: (await run<MySound[]>('readonly', (s) => s.getAll())).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) })

export async function addMine(file: File): Promise<MySound> {
  if (file.size > 3e6) throw new Error(tr('{nome} é grande demais. Use sons de até 3 MB.', { nome: file.name }))
  const data = await file.arrayBuffer()
  // Confere se é áudio de verdade antes de guardar.
  try { if (!(await new OfflineAudioContext(1, 1, 48000).decodeAudioData(data.slice(0))).length) throw new Error() } catch { throw new Error(tr('Não foi possível ler {nome}. Use WAV, MP3, OGG ou M4A.', { nome: file.name })) }
  const s: MySound = { id: crypto.randomUUID().slice(0, 12), name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || tr('Meu som'), data }
  await run('readwrite', (st) => st.put(s))
  await readMine()
  return s
}
export async function removeMine(id: string) { await run('readwrite', (s) => s.delete(id)); await readMine() }
