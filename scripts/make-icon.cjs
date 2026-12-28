// Gera build/icon.ico e build/icon.png a partir do desenho abaixo. Uso: npm run icon
// Uma lâmpada com um lápis dentro: a ponta é o filamento; o anel de metal e a borracha são a rosca.
const { app, BrowserWindow } = require('electron')
const { writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')

const defs = `<defs>
<linearGradient id="f" x1="0" y1="0" x2="0.4" y2="1"><stop stop-color="#474c5b"/><stop offset="1" stop-color="#17191f"/></linearGradient>
<radialGradient id="g" cx="0.5" cy="0.5" r="0.5"><stop stop-color="#fff6ea" stop-opacity="0.5"/><stop offset="0.55" stop-color="#dfe0f0" stop-opacity="0.16"/><stop offset="1" stop-color="#dfe0f0" stop-opacity="0"/></radialGradient>
<linearGradient id="v" x1="0.1" y1="0" x2="0.9" y2="1"><stop stop-color="#f7e9ec"/><stop offset="0.45" stop-color="#dfe3f1"/><stop offset="1" stop-color="#cfe3dd"/></linearGradient>
<linearGradient id="m" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8d92a1"/><stop offset="0.35" stop-color="#e9eaf0"/><stop offset="1" stop-color="#7d8291"/></linearGradient></defs>`
const glass = 'M25.200 46.500C25.200 40.500 14.500 36.500 14.500 24.500A17.500 17.500 0 0 1 49.500 24.500C49.500 36.500 38.800 40.500 38.800 46.500Z'
/** Em tamanhos pequenos, menos detalhes e traços mais grossos: a silhueta é que importa. */
const svg = (small) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke-linejoin="round" stroke-linecap="round">${defs}
<rect width="64" height="64" rx="14" fill="url(#f)"/>
${small ? '' : '<circle cx="32" cy="25" r="30" fill="url(#g)"/>'}
<path d="${glass}" fill="#eef0f8" fill-opacity="${small ? 0.16 : 0.14}" stroke="url(#v)" stroke-width="${small ? 4.4 : 3}"/>
<path d="M27.200 46V26L32 15L36.800 26V46Z" fill="url(#v)"/>
${small ? '' : '<path d="M30.100 19.400L32 15L33.900 19.400C32.700 20.300 31.300 20.300 30.100 19.400Z" fill="#23262e" stroke="#23262e" stroke-width="0.6"/>'}
${small ? '' : '<path d="M27.200 26C28.400 27.500 29.700 27.500 30.500 26C31.400 27.500 32.600 27.500 33.500 26C34.300 27.500 35.600 27.500 36.800 26" stroke="#8b90a0" stroke-width="0.9"/><path d="M30.500 27.500V45M33.500 27.500V45" stroke="#a9aebd" stroke-width="0.8"/><path d="M20.200 25.500C20.200 19.700 23.600 15.300 28 13.700" stroke="#fff" stroke-opacity="0.75" stroke-width="1.6"/>'}
<rect x="24.300" y="46.500" width="15.400" height="7.600" rx="1.600" fill="url(#m)"/>
<path d="M24.600 ${small ? '50.300H39.400' : '49H39.400M24.600 51.600H39.400'}" stroke="#4b505e" stroke-width="${small ? 1.4 : 0.9}"/>
<path d="M27 54.100H37V55.500A3.500 3.500 0 0 1 33.500 59H30.500A3.500 3.500 0 0 1 27 55.500Z" fill="#cf9aa6"/></svg>`
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false })
  await w.loadURL('data:text/html,<meta charset=utf-8>')
  const pngs = await w.webContents.executeJavaScript(`(async () => {
    const load = async (s) => { const i = new Image(); i.src = 'data:image/svg+xml;base64,' + btoa(s); await i.decode(); return i }
    const big = await load(${JSON.stringify(svg(false))}), small = await load(${JSON.stringify(svg(true))})
    return ${JSON.stringify([...sizes, 512])}.map((s) => { const c = document.createElement('canvas'); c.width = c.height = s; c.getContext('2d').drawImage(s <= 32 ? small : big, 0, 0, s, s); return c.toDataURL('image/png').split(',')[1] })
  })()`)
  const bufs = pngs.map((p) => Buffer.from(p, 'base64')), dir = join(__dirname, '../build')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'icon.png'), bufs.pop())
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
  let at = head.length
  sizes.forEach((s, i) => {
    const o = 6 + 16 * i
    head[o] = head[o + 1] = s % 256
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(bufs[i].length, o + 8); head.writeUInt32LE(at, o + 12)
    at += bufs[i].length
  })
  writeFileSync(join(dir, 'icon.ico'), Buffer.concat([head, ...bufs]))
  app.quit()
})
