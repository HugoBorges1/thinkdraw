import { useEffect, useState } from 'react'
import { calm, prefs } from '../state/prefs'

const GLASS = 'M25.2 46.5C25.2 40.5 14.5 36.5 14.5 24.5A17.500 17.500 0 0 1 49.5 24.5C49.500 36.5 38.800 40.5 38.8 46.5Z'

/** Marca do app: a lâmpada com um lápis no lugar do filamento. */
export const Mark = () => (
  <svg width="24" height="24" viewBox="3 3 58 58" fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
    <path d={GLASS} strokeWidth="3.6" /><path d="M27.400 45V25.500L32 14.500L36.600 25.500V45Z" fill="currentColor" stroke="none" /><path d="M28.200 27H35.800" stroke="var(--opaco)" strokeWidth="1.6" strokeLinecap="butt" /><path d="M25.500 50.800H38.500M28.500 56.800H35.500" strokeWidth="3.8" />
  </svg>
)

/**
 * Abertura: a lâmpada se desenha e acende junto com o último acorde da música.
 * Não segura ninguém: a home já está pronta por baixo, e qualquer clique ou tecla encerra a cena.
 */
let seen = false
export function Splash() {
  const [stage, setStage] = useState<'show' | 'leave' | 'gone'>(!seen && prefs().splash && !calm() ? 'show' : 'gone')
  useEffect(() => {
    // Uma vez por sessão: trocar o idioma remonta a janela e não é abrir o app.
    seen = true
    if (stage === 'gone') return
    if (stage === 'leave') { const t = setTimeout(() => setStage('gone'), 320); return () => clearTimeout(t) }
    const t = setTimeout(() => setStage('leave'), 2150), skip = () => setStage('gone')
    addEventListener('pointerdown', skip, true); addEventListener('keydown', skip, true)
    return () => { clearTimeout(t); removeEventListener('pointerdown', skip, true); removeEventListener('keydown', skip, true) }
  }, [stage])
  if (stage === 'gone') return null
  return (
    <div className={`splash ${stage}`} aria-hidden>
      <svg width="148" height="148" viewBox="0 0 64 64" fill="none" strokeLinejoin="round" strokeLinecap="round">
        <defs><radialGradient id="luz"><stop stopColor="var(--luz)" stopOpacity="0.9" /><stop offset="1" stopColor="var(--luz)" stopOpacity="0" /></radialGradient></defs>
        <circle className="s-glow" cx="32" cy="25" r="30" fill="url(#luz)" />
        <path className="s-glass" pathLength="1" d={GLASS} stroke="currentColor" strokeWidth="2.4" />
        <g className="s-pencil"><path d="M27.2 46V26L32 15L36.8 26V46Z" fill="currentColor" /><path d="M30.500 28V45M33.500 28V45" stroke="var(--opaco)" strokeWidth="0.8" /></g>
        <g className="s-base" fill="currentColor"><rect x="24.300" y="47.500" width="15.400" height="2.800" rx="1.4" /><rect x="24.300" y="51.500" width="15.400" height="2.800" rx="1.4" /><rect x="27.500" y="55.500" width="9" height="3" rx="1.5" /></g>
      </svg>
      <p>ThinkDraw</p>
    </div>
  )
}
