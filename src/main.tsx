import { createRoot } from 'react-dom/client'
import { loadPrefs } from './actions'
import { bridge } from './bridge'
import { startup, watchChanges } from './boards'
import { loadFonts, watchFonts } from './fonts'
import { isDirty, useApp } from './state/store'
import { App } from './ui/App'
import './styles.css'

const report = () => {
  const s = useApp.getState()
  document.documentElement.dataset.theme = s.theme
  bridge.status({ title: s.view === 'home' ? 'Meus boards' : s.doc.name, dirty: s.view === 'board' && isDirty(s), auto: s.doc.library, theme: s.theme })
}

loadPrefs()
report()
useApp.subscribe((s, p) => { if (s.theme !== p.theme || s.doc !== p.doc || s.view !== p.view || isDirty(s) !== isDirty(p)) report() })
await loadFonts()
createRoot(document.getElementById('app')!).render(<App />)
await startup()
watchChanges()
watchFonts()
