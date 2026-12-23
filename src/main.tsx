import { createRoot } from 'react-dom/client'
import { loadPrefs } from './actions'
import { bridge } from './bridge'
import { docName, startup, watchDraft } from './files'
import { loadFonts } from './fonts'
import { isDirty, useApp } from './state/store'
import { App } from './ui/App'
import './styles.css'

const report = () => {
  const s = useApp.getState()
  document.documentElement.dataset.theme = s.theme
  bridge.status({ title: docName(s.path), dirty: isDirty(s), theme: s.theme })
}

loadPrefs()
report()
useApp.subscribe((s, p) => { if (s.theme !== p.theme || s.path !== p.path || isDirty(s) !== isDirty(p)) report() })
await loadFonts()
createRoot(document.getElementById('app')!).render(<App />)
await startup()
watchDraft((fn) => useApp.subscribe(fn))
