// Gera build/icon.ico e build/icon.png a partir do desenho abaixo. Uso: npm run icon
const { app, BrowserWindow } = require('electron')
const { writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke-linejoin="round" stroke-linecap="round">
<rect width="64" height="64" rx="14" fill="#12735a"/>
<path d="M14 14V50H50Z" fill="#fbfcfa" stroke="#fbfcfa" stroke-width="4"/><path d="M22 34V42H30Z" fill="#12735a" stroke="#12735a" stroke-width="2"/>
<path d="M29 19C33 10 40 12 38.500 19C37 26 46 29 52 18" stroke="#ffb3c0" stroke-width="5"/></svg>`
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false })
  await w.loadURL('data:text/html,<meta charset=utf-8>')
  const pngs = await w.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(${JSON.stringify(svg)}); await img.decode()
    return ${JSON.stringify([...sizes, 512])}.map((s) => { const c = document.createElement('canvas'); c.width = c.height = s; c.getContext('2d').drawImage(img, 0, 0, s, s); return c.toDataURL('image/png').split(',')[1] })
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
