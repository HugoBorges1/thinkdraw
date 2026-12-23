import type { Api } from '../electron/api'

declare global { interface Window { prancheta: Api } }
export const bridge = window.prancheta
