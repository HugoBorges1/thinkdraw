import { createRoot } from 'react-dom/client'
import { loadPrefs } from './actions'
import { bridge } from './bridge'
import { startup, watchChanges } from './boards'
import { loadFonts, watchFonts } from './fonts'
import { isDirty, useApp } from './state/store'
import { playOpening, prepareOpening } from './sound/engine'
import { listenSounds } from './sound/listen'
import { readMine } from './sound/mine'
import { prefs, usePrefs } from './state/prefs'
import { getLang, locale, tr } from './i18n'
import { App } from './ui/App'
import './styles.css'

const report = () => {
  const s = useApp.getState()
  document.documentElement.dataset.theme = s.theme
  document.documentElement.lang = locale()
  bridge.status({ title: s.view === 'home' ? tr('Meus boards') : s.doc.name, dirty: s.view === 'board' && isDirty(s), auto: s.doc.library, theme: s.theme, zoom: prefs().zoom, lang: getLang() })
}

loadPrefs()
report()
listenSounds()
usePrefs.subscribe((p, o) => { if (p.zoom !== o.zoom || p.lang !== o.lang) report() })
useApp.subscribe((s, p) => { if (s.theme !== p.theme || s.doc !== p.doc || s.view !== p.view || isDirty(s) !== isDirty(p)) report() })
await loadFonts()
const { on, opening } = prefs().sound, music = on && opening !== 'nenhuma' ? opening : null
if (music) prepareOpening(music)
createRoot(document.getElementById('app')!).render(<App />)
// Junto com a cena de abertura: a lâmpada acende no último acorde.
if (music) requestAnimationFrame(() => playOpening(music))
void readMine().catch(() => {})
await startup()
watchChanges()
watchFonts()
