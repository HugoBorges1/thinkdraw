/** Leitura do mínimo de um arquivo de fonte: nomes e se o autor permite embutir. */
export interface FontMeta { ps: string; family: string; style: string; embeddable: boolean }

export type FontKind = 'sfnt' | 'woff' | 'woff2' | 'collection' | null
export function fontKind(b: Uint8Array): FontKind {
  const tag = String.fromCharCode(...b.subarray(0, 4))
  return tag === 'OTTO' || tag === 'true' || tag === '\0\x01\0\0' ? 'sfnt' : tag === 'wOFF' ? 'woff' : tag === 'wOF2' ? 'woff2' : tag === 'ttcf' ? 'collection' : null
}

/** Nulo quando o arquivo está quebrado ou é compactado (WOFF), caso em que os nomes não são legíveis daqui. */
export function fontMeta(b: Uint8Array): FontMeta | null {
  if (fontKind(b) !== 'sfnt') return null
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), at: Record<string, number> = {}
    for (let i = 0; i < v.getUint16(4); i++) { const o = 12 + 16 * i; at[String.fromCharCode(...b.subarray(o, o + 4))] = v.getUint32(o + 8) }
    const names = new Map<number, { rank: number; text: string }>(), base = at.name, store = base + v.getUint16(base + 4)
    for (let i = 0; i < v.getUint16(base + 2); i++) {
      const o = base + 6 + 12 * i, platform = v.getUint16(o), lang = v.getUint16(o + 4), id = v.getUint16(o + 6), len = v.getUint16(o + 8), p = store + v.getUint16(o + 10)
      if (p + len > b.length || (platform !== 3 && platform !== 1)) continue
      let text = ''
      if (platform === 3) for (let k = 0; k + 1 < len; k += 2) text += String.fromCharCode(v.getUint16(p + k))
      else text = String.fromCharCode(...b.subarray(p, p + len))
      // Prefere o nome em inglês: é o mesmo em qualquer computador.
      const rank = platform === 3 ? (lang === 0x409 ? 3 : 2) : 1
      if (text.trim() && (names.get(id)?.rank ?? 0) < rank) names.set(id, { rank, text: text.trim() })
    }
    const get = (...ids: number[]) => ids.map((i) => names.get(i)?.text).find(Boolean) ?? ''
    const family = get(16, 1), style = get(17, 2) || 'Regular', ps = get(6) || `${family}-${style}`.replace(/\s+/g, '')
    if (!family) return null
    const type = at['OS/2'] ? v.getUint16(at['OS/2'] + 8) & 0xf : 0
    return { ps, family, style, embeddable: type === 0 || (type & 8) === 8 }
  } catch { return null }
}
