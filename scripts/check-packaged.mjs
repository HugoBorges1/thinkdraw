// Confere o executável empacotado: abre um desenho, desenha e verifica as travas de segurança.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const exe = resolve('release/win-unpacked/Prancheta.exe'), dir = mkdtempSync(join(tmpdir(), 'prancheta-')), port = 9400 + Math.floor(Math.random() * 500)
const file = join(dir, 'Olá mundo.prancheta')
writeFileSync(file, JSON.stringify({ app: 'prancheta', version: 1, pages: [{ name: 'Página 1', elements: [{ type: 'shape', kind: 'cloud', x: 300, y: 200, w: 200, h: 120, text: 'Nuvem' }] }] }))
const asNode = (() => { try { return execFileSync(exe, ['-e', 'console.log("NODE")', `--user-data-dir=${join(dir, 'n')}`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 4000 }).toString() } catch { return '' } })()
assert.ok(!asNode.includes('NODE'), 'o executável não pode servir de Node')

const app = spawn(exe, [`--user-data-dir=${join(dir, 'd')}`, `--remote-debugging-port=${port}`, file], { stdio: 'ignore' })
let browser
try {
  for (let i = 0; i < 40 && !browser; i++) { await new Promise((r) => setTimeout(r, 250)); browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null) }
  assert.ok(browser, 'o app não abriu')
  const page = browser.contexts()[0].pages()[0]
  await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500)
  assert.equal(await page.textContent('.docname'), 'Olá mundo')
  assert.equal(await page.evaluate(() => typeof window.require + typeof window.process), 'undefinedundefined')
  await page.keyboard.press('r'); await page.mouse.move(500, 500); await page.mouse.down(); await page.mouse.move(640, 600, { steps: 4 }); await page.mouse.up()
  assert.equal(await page.textContent('.docname'), 'Olá mundo (não salvo)')
  await page.screenshot({ path: 'test-results/empacotado.png' })
  console.log('ok    empacotado')
} finally {
  await browser?.close().catch(() => {})
  try { execFileSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore' }) } catch { /* já fechou */ }
  await new Promise((r) => setTimeout(r, 500))
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } catch { /* pasta temporária */ }
}
