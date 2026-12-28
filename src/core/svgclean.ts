import DOMPurify from 'dompurify'
import { tr } from '../i18n'

const PAINT = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color']
const PRESENTATION = [...PAINT, 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-miterlimit', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity', 'fill-rule', 'clip-rule', 'clip-path', 'mask', 'filter', 'transform', 'display', 'visibility']
const LOCAL = /^\s*url\(\s*["']?#[^)"']+["']?\s*\)\s*/

export interface CleanSvg { svg: string; w: number; h: number; mono: boolean }

/**
 * Prepara um SVG de fora para a biblioteca: tira tudo que executa ou busca algo na rede,
 * acerta o tamanho e, se o ícone tiver uma cor só, faz com que ele aceite a cor do traço.
 */
export function cleanSvg(raw: string): CleanSvg {
  const bad = () => new Error(tr('Não foi possível ler este SVG.'))
  if (raw.length > 3e6) throw new Error(tr('Este SVG é grande demais. O limite é 3 MB.'))
  if (/<!ENTITY/i.test(raw)) throw bad()
  // Tirar os `on...` já no texto só evita avisos do navegador; quem garante a limpeza é o DOMPurify.
  const doc = new DOMParser().parseFromString(raw.replace(/<!DOCTYPE[^>[]*>/i, '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/^\uFEFF/, '').trim(), 'image/svg+xml')
  const src = doc.documentElement
  if (doc.querySelector('parsererror') || src.nodeName.toLowerCase() !== 'svg') throw bad()
  inlineStyles(doc)

  const box = DOMPurify.sanitize(src.outerHTML, {
    USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['style', 'image', 'feImage', 'a', 'title', 'desc', 'metadata'], ADD_TAGS: ['use'], RETURN_DOM: true, NAMESPACE: 'http://www.w3.org/1999/xhtml',
  }) as HTMLElement
  const svg = box.querySelector('svg')
  if (!svg || !svg.querySelector('path,rect,circle,ellipse,line,polyline,polygon,text,use')) throw new Error(tr('Este SVG não tem nenhum desenho.'))
  for (const el of [svg, ...svg.querySelectorAll('*')]) for (const a of [...el.attributes]) {
    const v = a.value
    if (/^(xlink:)?href$/i.test(a.name) ? !v.startsWith('#') : /url\(/i.test(v) && !LOCAL.test(v)) el.removeAttribute(a.name)
    else if (/^(class|on.*|data-.*|aria-.*|role|tabindex)$/i.test(a.name)) el.removeAttribute(a.name)
  }

  const view = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  const ok = view.length === 4 && view.every(Number.isFinite) && view[2] > 0 && view[3] > 0
  const w = ok ? view[2] : parseFloat(svg.getAttribute('width') ?? '') || 100, h = ok ? view[3] : parseFloat(svg.getAttribute('height') ?? '') || 100
  if (!ok) svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  // Um tamanho base razoável evita borrões em quem rasteriza pelo tamanho natural.
  const k = 256 / Math.max(w, h)
  svg.setAttribute('width', String(Math.round(w * k * 100) / 100))
  svg.setAttribute('height', String(Math.round(h * k * 100) / 100))
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  svg.removeAttribute('style')
  const mono = tint(svg)
  const text = new XMLSerializer().serializeToString(svg).replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '')
  if (!text.startsWith('<svg')) throw bad()
  return { svg: text, w, h, mono }
}

/** Passa regras de `<style>` e `style=""` para atributos: o ícone não carrega CSS próprio. */
function inlineStyles(doc: Document) {
  for (const s of doc.querySelectorAll('style')) {
    try {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync((s.textContent ?? '').replace(/@import[^;]*;?/gi, ''))
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSStyleRule)) continue
        for (const el of doc.querySelectorAll(rule.selectorText)) for (const p of PRESENTATION) { const v = rule.style.getPropertyValue(p); if (v) el.setAttribute(p, v) }
      }
    } catch { /* regra que o navegador não entende: o ícone segue sem ela */ }
    s.remove()
  }
  for (const el of doc.querySelectorAll('[style]')) {
    const css = document.createElement('i').style
    css.cssText = el.getAttribute('style') ?? ''
    for (const p of PRESENTATION) { const v = css.getPropertyValue(p); if (v) el.setAttribute(p, v) }
    el.removeAttribute('style')
  }
}

function tint(svg: Element): boolean {
  const all = [svg, ...svg.querySelectorAll('*')], used = new Set<string>()
  const skip = /^(none|transparent|currentcolor|inherit)$/i
  for (const el of all) for (const p of PAINT) { const v = el.getAttribute(p)?.trim(); if (v && !skip.test(v)) used.add(v.toLowerCase()) }
  const flat = !svg.querySelector('linearGradient,radialGradient,pattern,filter')
  const black = (c: string) => /^(#000|#000000|black|rgb\(0,\s*0,\s*0\))$/.test(c)
  // Preto implícito conta como cor: um desenho com áreas pretas e outra cor não é de uma cor só.
  const implicit = !svg.hasAttribute('fill') && [...svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,text')].some((e) => !e.closest('[fill]'))
  if (!flat || used.size > 1 || (used.size === 1 && implicit && !black([...used][0]))) return false
  for (const el of all) for (const p of PAINT) { const v = el.getAttribute(p)?.trim(); if (v && !skip.test(v)) el.setAttribute(p, 'currentColor') }
  if (!svg.hasAttribute('fill')) svg.setAttribute('fill', 'currentColor')
  return true
}
