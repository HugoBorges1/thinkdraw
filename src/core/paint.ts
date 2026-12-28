import { primsOf, type Prim } from './display'
import { intersects } from './geometry'
import { paint, PAPER, type Theme } from './palette'
import { Scene } from './scene'
import { iconUri, visualBounds } from './svg'
import { cssFont } from './text'
import type { El, Rect } from './types'
import { tr } from '../i18n'

const paths = new WeakMap<Prim, Path2D>()
const images = new Map<string, HTMLImageElement>()
let onImage = () => {}
/** Avisado quando uma imagem termina de carregar e a tela precisa ser refeita. */
export const setImageListener = (fn: () => void) => { onImage = fn }

function image(src: string): HTMLImageElement {
  let img = images.get(src)
  if (!img) {
    // Trocar de cor gera um endereço novo: as imagens mais antigas saem para a memória não crescer sem fim.
    if (images.size > 600) images.delete(images.keys().next().value!)
    img = new Image()
    img.onload = () => onImage()
    img.src = src
    images.set(src, img)
  }
  return img
}

function drawPrim(ctx: CanvasRenderingContext2D, p: Prim, theme: Theme) {
  if (p.k === 'image') {
    const img = image(p.src.replace('{tema}', theme))
    if (img.complete && img.naturalWidth) ctx.drawImage(img, p.x ?? 0, p.y ?? 0, p.w, p.h)
    return
  }
  if (p.k === 'icon') {
    const img = image(iconUri(p.src, paint(p.color, theme)))
    if (img.complete && img.naturalWidth) ctx.drawImage(img, 0, 0, p.w, p.h)
    return
  }
  if (p.k === 'text') {
    ctx.font = cssFont(p.font, p.size, p.bold)
    ctx.fillStyle = paint(p.color, theme)
    ctx.textAlign = p.align
    for (const l of p.lines) ctx.fillText(l.t, l.x, l.y)
    return
  }
  let path = paths.get(p)
  if (!path) paths.set(p, (path = new Path2D(p.d)))
  if (p.hole) {
    ctx.save()
    const c = new Path2D(), r = p.hole
    c.rect(-1e6, -1e6, 2e6, 2e6)
    c.rect(r.x, r.y, r.w, r.h)
    ctx.clip(c, 'evenodd')
  }
  if (p.inside) { ctx.save(); ctx.clip(new Path2D(p.inside)) }
  if (p.fill) { ctx.fillStyle = paint(p.fill, theme); ctx.fill(path) }
  if (p.stroke) {
    ctx.strokeStyle = paint(p.stroke, theme)
    ctx.lineWidth = p.width
    ctx.setLineDash(p.dash ?? [])
    ctx.stroke(path)
  }
  if (p.inside) ctx.restore()
  if (p.hole) ctx.restore()
}

export function drawElement(ctx: CanvasRenderingContext2D, e: El, scene: Scene, theme: Theme, alpha = 1, scale = 1) {
  ctx.save()
  ctx.globalAlpha = e.opacity * alpha
  if (e.type !== 'link') {
    ctx.translate(e.x, e.y)
    if (e.angle) { ctx.translate(e.w / 2, e.h / 2); ctx.rotate(e.angle); ctx.translate(-e.w / 2, -e.h / 2) }
    if (scale !== 1) { ctx.translate(e.w / 2, e.h / 2); ctx.scale(scale, scale); ctx.translate(-e.w / 2, -e.h / 2) }
  }
  for (const p of primsOf(e, scene)) drawPrim(ctx, p, theme)
  ctx.restore()
}

export function drawScene(ctx: CanvasRenderingContext2D, elements: readonly El[], theme: Theme, view?: Rect, fade?: Set<string>, skip?: string | null, pose?: (e: El) => { alpha: number; scale: number } | null) {
  const scene = Scene.of(elements)
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const e of elements) {
    if (e.off || e.id === skip) continue
    if (view && !intersects(scene.visual(e), view)) continue
    const p = pose?.(e)
    drawElement(ctx, e, scene, theme, (fade?.has(e.id) ? 0.2 : 1) * (p?.alpha ?? 1), p?.scale)
  }
}

async function imagesReady(elements: readonly El[], theme: Theme) {
  const scene = Scene.of(elements)
  await Promise.all(elements.flatMap((e) => primsOf(e, scene)).map((p) => {
    const src = p.k === 'image' ? p.src.replace('{tema}', theme) : p.k === 'icon' ? iconUri(p.src, paint(p.color, theme)) : null
    return src && image(src).decode().catch(() => {})
  }))
}

export async function toPng(elements: readonly El[], opt: { scale: number; theme: Theme; background: boolean; margin?: number }): Promise<Blob> {
  await imagesReady(elements, opt.theme)
  const b = visualBounds(elements, opt.margin ?? 24)
  const scale = Math.min(opt.scale, 16000 / Math.max(b.w, b.h, 1), Math.sqrt(2e8 / Math.max(1, b.w * b.h)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(b.w * scale))
  canvas.height = Math.max(1, Math.ceil(b.h * scale))
  const ctx = canvas.getContext('2d')!
  if (opt.background) { ctx.fillStyle = PAPER[opt.theme]; ctx.fillRect(0, 0, canvas.width, canvas.height) }
  ctx.scale(scale, scale)
  ctx.translate(-b.x, -b.y)
  drawScene(ctx, elements, opt.theme)
  return new Promise((ok, no) => canvas.toBlob((r) => (r ? ok(r) : no(new Error(tr('Não foi possível gerar a imagem.')))), 'image/png'))
}

const THUMB = { w: 480, h: 300 }
/** Miniatura de um board, com fundo transparente. */
export async function toThumb(elements: readonly El[], theme: Theme): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = THUMB.w
  canvas.height = THUMB.h
  if (elements.length) {
    await imagesReady(elements, theme)
    const b = visualBounds(elements), k = Math.min(1.1, (THUMB.w - 32) / Math.max(1, b.w), (THUMB.h - 32) / Math.max(1, b.h)), ctx = canvas.getContext('2d')!
    ctx.translate(THUMB.w / 2, THUMB.h / 2)
    ctx.scale(k, k)
    ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2)
    drawScene(ctx, elements, theme)
  }
  return new Promise((ok, no) => canvas.toBlob((r) => (r ? ok(r) : no(new Error(tr('Não foi possível gerar a miniatura.')))), 'image/png'))
}
