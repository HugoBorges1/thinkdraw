// Confere o executável empacotado: abre um desenho, desenha e verifica as travas de segurança.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const windows = process.platform === 'win32', titan = readdirSync('src/assets/titan-stele').some((f) => f.endsWith('.otf'))
// Aceita outro caminho, para conferir também o que foi instalado ou extraído.
const exe = resolve(process.argv[2] ?? (windows ? 'release/win-unpacked/ThinkDraw.exe' : 'release/linux-unpacked/thinkdraw')), dir = mkdtempSync(join(tmpdir(), 'prancheta-')), port = 9400 + Math.floor(Math.random() * 500)
const file = join(dir, 'Olá mundo.prancheta')
writeFileSync(file, JSON.stringify({ app: 'prancheta', version: 1, pages: [{ name: 'Página 1', elements: [{ type: 'shape', kind: 'cloud', x: 300, y: 200, w: 200, h: 120, text: 'Nuvem' }] }] }))
// Pasta de boards própria: a pasta Documentos do usuário nunca é tocada.
const boards = join(dir, 'boards')
for (const d of ['n', 'd']) { mkdirSync(join(dir, d), { recursive: true }); writeFileSync(join(dir, d, 'config.json'), JSON.stringify({ root: boards })) }
const asNode = (() => { try { return execFileSync(exe, ['-e', 'console.log("NODE")', `--user-data-dir=${join(dir, 'n')}`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 4000 }).toString() } catch { return '' } })()
assert.ok(!asNode.includes('NODE'), 'o executável não pode servir de Node')

const app = spawn(exe, [`--user-data-dir=${join(dir, 'd')}`, `--remote-debugging-port=${port}`, '--mute-audio', '--lang=pt-BR', file], { stdio: 'ignore', detached: !windows, env: { ...process.env, LANGUAGE: 'pt_BR' } })
let browser
try {
  for (let i = 0; i < 40 && !browser; i++) { await new Promise((r) => setTimeout(r, 250)); browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null) }
  assert.ok(browser, 'o app não abriu')
  const page = browser.contexts()[0].pages()[0]
  await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500)
  assert.equal(await page.textContent('.docname'), 'Olá mundo')
  assert.equal(await page.evaluate(() => typeof window.require + typeof window.process), 'undefinedundefined')
  await page.keyboard.press('r'); await page.mouse.move(500, 500); await page.mouse.down(); await page.mouse.move(640, 600, { steps: 4 }); await page.mouse.up()
  await page.screenshot({ path: 'test-results/empacotado.png' })
  await page.waitForSelector('.state:has-text("não salvo")', { timeout: 4000 })
  assert.ok(await page.evaluate(() => [...document.fonts].some((f) => f.family === 'Bitsumishi' && f.status === 'loaded')), 'fonte de título')
  if (titan) assert.ok(await page.evaluate(() => [...document.fonts].some((f) => f.family === 'Interface' && f.status === 'loaded')), 'fonte da interface')
  mkdirSync('test-results', { recursive: true })
  assert.ok(await page.evaluate(async () => (await queryLocalFonts()).length) > (windows ? 20 : 0), 'fontes do computador')
  // guardar nos boards, voltar à home e achar a miniatura
  await page.click('.docname'); await page.click('.menu button:has-text("Guardar nos meus boards")'); await page.waitForSelector('.toast:has-text("Guardado")')
  assert.deepEqual(readdirSync(boards).filter((f) => f.endsWith('.thinkdraw')), ['Olá mundo.thinkdraw'])
  await page.keyboard.press('Control+h'); await page.waitForSelector('.card img'); await page.waitForTimeout(700)
  assert.ok(await page.evaluate(() => document.querySelector('.card img').naturalWidth) > 0, 'miniatura')
  await page.screenshot({ path: 'test-results/empacotado.png' })
  console.log('ok    empacotado')
} finally {
  await browser?.close().catch(() => {})
  try { if (windows) execFileSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore' }); else process.kill(-app.pid, 'SIGKILL') } catch { /* já fechou */ }
  await new Promise((r) => setTimeout(r, 500))
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } catch { /* pasta temporária */ }
}
