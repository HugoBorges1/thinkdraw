import { useEffect, useLayoutEffect, useRef } from 'react'
import { TABLE_PAD } from '../core/display'
import { fit } from '../core/model'
import { fontInfo, paint } from '../core/palette'
import { isBox, labelBelow, LABEL_WIDTH, Scene } from '../core/scene'
import { shapeGeo } from '../core/shapes'
import { layoutText } from '../core/text'
import type { El } from '../core/types'
import { beginGesture, cameraOf, cancelGesture, change, elementsOf, endGesture, get, remove, set, useApp } from '../state/store'
import { tr } from '../i18n'

type Editable = Exclude<Extract<El, { text: string }>, { type: 'board' }>

export function Editor() {
  const id = useApp((s) => s.editing)
  const el = useApp((s) => elementsOf(s).find((e) => e.id === s.editing))
  return id && el && 'text' in el && el.type !== 'board' ? <Field key={id} el={el} /> : null
}

function Field({ el }: { el: Editable }) {
  const cam = useApp(cameraOf), theme = useApp((s) => s.theme)
  const ref = useRef<HTMLTextAreaElement>(null), first = useRef(el.text), done = useRef(false)

  const finish = () => {
    if (done.current) return
    done.current = true
    const now = elementsOf(get()).find((e) => e.id === el.id)
    if (now?.type === 'text' && !now.text.trim()) {
      if (first.current) { remove([el.id]); endGesture() } else cancelGesture()
    } else endGesture()
    if (get().editing === el.id) set({ editing: null })
  }

  useLayoutEffect(() => {
    beginGesture()
    const t = ref.current!
    t.focus({ preventScroll: true })
    t.select()
  }, [])
  useEffect(() => () => { if (!done.current) { done.current = true; endGesture() } }, [])

  const write = (text: string) => change((l) => l.map((e) => (e.id === el.id ? fit({ ...e, text } as El) : e)))

  const bold = el.type === 'shape' && el.kind === 'boundary'
  const font = fontInfo(el.font), line = el.fontSize * font.line
  let x: number, y: number, w: number, h: number, align = el.align as string, angle = 0, ox = 0, oy = 0
  if (!isBox(el)) {
    const g = Scene.of(elementsOf(get())).link(el), l = layoutText(el.text || ' ', el.font, el.fontSize, LABEL_WIDTH)
    w = LABEL_WIDTH; h = l.height; x = g.mid.x - w / 2; y = g.mid.y - h / 2; align = 'center'
  } else if (el.type !== 'text') {
    const low = labelBelow(el), table = el.type === 'shape' && el.kind === 'table'
    const b = table ? { x: TABLE_PAD, y: 6, w: el.w - 2 * TABLE_PAD, h: el.h - 12 } : low ?? shapeGeo((el as Extract<El, { type: 'shape' }>).kind, el.w, el.h).text
    const top = table || bold || !!low
    h = top && !table ? layoutText(el.text || ' ', el.font, el.fontSize, b.w, bold).height : table ? b.h : layoutText(el.text || ' ', el.font, el.fontSize, b.w).height
    w = b.w; x = el.x + b.x; y = el.y + (top ? b.y : b.y + (b.h - h) / 2); angle = el.angle
    if (table || bold) align = 'left'
    else if (low) align = 'center'
    ox = el.x + el.w / 2 - x; oy = el.y + el.h / 2 - y
  } else {
    x = el.x; y = el.y; h = el.h; w = el.auto ? el.w + el.fontSize * 2 : el.w; angle = el.angle; ox = el.w / 2; oy = el.h / 2
    if (el.auto && align !== 'left') x -= align === 'center' ? el.fontSize : el.fontSize * 2
  }
  return (
    <textarea
      ref={ref} className="editor" value={el.text} aria-label={tr('Texto')} spellCheck={false} wrap={el.type === 'text' && el.auto ? 'off' : 'soft'}
      placeholder={el.type === 'text' ? tr('Escreva…') : ''}
      onChange={(e) => write(e.target.value)} onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || (el.type === 'link' && !e.shiftKey)))) { e.preventDefault(); finish() }
      }}
      style={{
        left: (x - cam.x) * cam.z, top: (y - cam.y) * cam.z, width: Math.max(w, 60), height: Math.max(h, line) + 2,
        transform: `scale(${cam.z})${angle ? ` translate(${ox}px,${oy}px) rotate(${angle}rad) translate(${-ox}px,${-oy}px)` : ''}`,
        fontFamily: font.css, fontSize: el.fontSize, lineHeight: `${line}px`, fontWeight: bold ? 700 : el.font === 'texto' ? 500 : 400,
        textAlign: align as 'left', color: paint(el.textColor, theme),
      }}
    />
  )
}
