// Testa o app de verdade: abre o Electron e usa mouse e teclado como uma pessoa.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import electron from 'electron'

const shots = 'test-results'
mkdirSync(shots, { recursive: true })
const only = process.argv[2]

async function open(dir, ...args) {
  const app = await _electron.launch({ executablePath: electron, args: ['.', `--user-data-dir=${dir}`, ...args] })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.waitForSelector('.stage canvas')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860))
  await page.waitForTimeout(400)
  const stub = (path) => app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, path)
  const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) })
  const quit = () => app.evaluate(({ app: a }) => a.exit(0)).catch(() => {}).then(() => app.close().catch(() => {}))
  return { app, page, errors, stub, shot, quit }
}
/** Lê o desenho salvando de verdade. */
async function saved(t, file) {
  await t.stub(file)
  await t.page.keyboard.press('Control+s')
  await t.page.waitForSelector('.toast:has-text("Salvo")')
  return JSON.parse(readFileSync(file, 'utf8')).pages
}
const drag = async (page, a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(...b, { steps: 4 }); await page.mouse.up() }

const flows = {
  async desenhar(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
    await t.shot('inicio')
    await k.press('r'); await drag(page, [420, 200], [580, 290])
    await k.press('Enter'); await k.type('API de pedidos'); await k.press('Escape')
    await k.press('b'); await drag(page, [860, 380], [980, 490])
    await k.press('Enter'); await k.type('Banco'); await k.press('Escape')
    await k.press('a'); await drag(page, [500, 245], [920, 430])
    await k.press('Enter'); await k.type('SQL'); await k.press('Enter')
    await k.press('p'); await drag(page, [420, 560], [640, 620]); await k.press('v')
    await page.mouse.dblclick(700, 640); await k.type('ação, coração, ões, É'); await k.press('Escape')
    await k.press('Escape')
    let [{ elements: e }] = await saved(t, join(dir, 'a.prancheta'))
    assert.deepEqual(e.map((x) => x.type), ['shape', 'shape', 'link', 'draw', 'text'])
    assert.equal(e[0].text, 'API de pedidos'); assert.equal(e[2].text, 'SQL')
    assert.equal(e[2].a.id, e[0].id); assert.equal(e[2].b.id, e[1].id)
    const x0 = e[1].x
    await t.shot('desenho')
    // mover, desfazer, refazer
    await page.mouse.click(920, 460); await drag(page, [920, 460], [1000, 560])
    await t.shot('selecao')
    ;[{ elements: e }] = await saved(t, join(dir, 'a.prancheta'))
    assert.ok(e[1].x > x0 + 50, 'moveu')
    await k.press('Control+z'); [{ elements: e }] = await saved(t, join(dir, 'a.prancheta')); assert.equal(e[1].x, x0)
    await k.press('Control+y'); [{ elements: e }] = await saved(t, join(dir, 'a.prancheta')); assert.ok(e[1].x > x0 + 50)
    // copiar e colar pela área de transferência do sistema
    await k.press('Control+a'); await k.press('Control+c'); await page.waitForTimeout(200); await k.press('Control+v'); await page.waitForTimeout(300)
    ;[{ elements: e }] = await saved(t, join(dir, 'a.prancheta'))
    assert.equal(e.length, 10, 'colou'); assert.equal(e[7].a.id, e[5].id, 'refez as ligações')
    await k.press('Delete'); [{ elements: e }] = await saved(t, join(dir, 'a.prancheta')); assert.equal(e.length, 5)
    // conexão rápida: clicar na bolinha à direita da forma
    await page.mouse.click(440, 215)
    const box = e[0]; void box
    await page.mouse.click(604, 245); await k.type('Novo'); await k.press('Escape')
    ;[{ elements: e }] = await saved(t, join(dir, 'a.prancheta'))
    assert.equal(e.length, 7, 'criou forma e seta'); assert.ok(e.some((x) => x.text === 'Novo'))
    // borracha
    await k.press('e'); await drag(page, [500, 540], [540, 640]); await k.press('v')
    ;[{ elements: e }] = await saved(t, join(dir, 'a.prancheta')); assert.ok(!e.some((x) => x.type === 'draw'), 'apagou')
    // texto vazio não deixa sobras no histórico
    await page.mouse.dblclick(420, 700); await k.press('Escape')
    ;[{ elements: e }] = await saved(t, join(dir, 'a.prancheta')); assert.equal(e.length, 6)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async arquitetura(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
    await page.click('.templates button:nth-child(1)'); await page.waitForTimeout(300)
    await t.shot('arquitetura')
    for (const ext of ['png', 'svg', 'pdf']) {
      const f = join(dir, `saida.${ext}`)
      await t.stub(f)
      await t.app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} })
      await k.press('Control+e'); await page.click(`.export button:text-is("${ext.toUpperCase()}")`)
      if (ext === 'png') await t.shot('exportar')
      await page.click('.export .primary'); await page.waitForSelector('dialog', { state: 'detached' })
      assert.ok(statSync(f).size > 5000, ext)
      const head = readFileSync(f).subarray(0, 5).toString('latin1')
      assert.equal(head, { png: '\x89PNG\r', svg: '<svg ', pdf: '%PDF-' }[ext])
      if (ext !== 'svg') { const { copyFileSync } = await import('node:fs'); copyFileSync(f, join(shots, `saida.${ext}`)) }
    }
    await k.press('Shift+D'); await page.waitForTimeout(250); await t.shot('planta'); await k.press('Shift+D')
    await k.press('Control+a'); await page.click('.finish button:nth-child(1)'); await k.press('Escape'); await page.waitForTimeout(200); await t.shot('rascunho')
    await page.click('[aria-label="Nova página"]'); await k.press('Control+m'); await page.waitForTimeout(400); await t.shot('texto')
    await page.click('.from-text .primary'); await page.waitForTimeout(300); await t.shot('texto-inserido')
    await k.press('Control+k'); await k.type('gateway'); await page.waitForTimeout(150); await t.shot('busca'); await k.press('Enter'); await page.waitForTimeout(200)
    assert.equal(await page.getAttribute('[role=tab]:nth-child(1)', 'aria-selected'), 'true', 'a busca leva à outra página')
    const pages = await saved(t, join(dir, 'b.prancheta')); assert.equal(pages.length, 2)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async modelos(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
    for (const [i, name] of [[2, 'fluxo'], [3, 'dados'], [4, 'ideias']]) {
      await page.click(`.templates button:nth-child(${i})`); await page.waitForTimeout(250); await t.shot(name)
      await k.press('Control+a'); await k.press('Delete'); await page.waitForSelector('.templates')
    }
    await k.press('F1'); await page.waitForTimeout(150); await t.shot('atalhos'); await k.press('Escape')
    await page.click('.brand'); await page.waitForTimeout(150); await t.shot('menu'); await k.press('Escape')
    await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(860, 560)); await page.waitForTimeout(300); await t.shot('pequena')
    // todas as formas de uma vez
    await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860)); await page.waitForTimeout(300)
    const n = await page.locator('.shapes button').count(); assert.equal(n, 30)
    for (let i = 0; i < n - 1; i++) {
      await page.locator('.shapes button').nth(i).click()
      await page.mouse.click(400 + (i % 6) * 125 + 0, 130 + Math.floor(i / 6) * 150)
    }
    await k.press('Control+a'); await page.click('.inspector button[title="Verde"] >> nth=1'); await k.press('Escape'); await page.waitForTimeout(200); await t.shot('formas')
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async recuperar(dir) {
    let t = await open(dir)
    await t.page.keyboard.press('o'); await drag(t.page, [500, 300], [640, 400])
    await t.page.waitForTimeout(1600)
    await t.quit() // encerra sem salvar, como numa queda
    assert.ok(existsSync(join(dir, 'recuperacao.json')))
    t = await open(dir)
    await t.page.waitForSelector('.toast:has-text("Recuperamos")')
    const file = join(dir, 'c.prancheta'), [{ elements }] = await saved(t, file)
    assert.equal(elements.length, 1)
    await t.page.waitForTimeout(300); assert.ok(!existsSync(join(dir, 'recuperacao.json')), 'salvar limpa a recuperação')
    // fechar com mudanças pergunta antes; "Salvar" grava e fecha
    await t.page.keyboard.press('r'); await drag(t.page, [500, 500], [640, 600])
    await t.app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    const closed = t.app.waitForEvent('close')
    await t.app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 50) })
    await closed
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pages[0].elements.length, 2)
    // abrir pelo Explorer
    t = await open(dir, file); await t.page.waitForTimeout(300)
    assert.equal(await t.page.textContent('.docname'), 'c')
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async desempenho(dir) {
    const t = await open(dir), { page } = t
    const { writeFileSync } = await import('node:fs'), file = join(dir, 'grande.prancheta')
    const base = { angle: 0, stroke: 'tinta', fill: 'azul', fillStyle: 'solid', width: 2, dash: 'solid', finish: 'caneta', opacity: 1, font: 'mao', fontSize: 16, align: 'center', textColor: 'tinta', seed: 5 }
    const els = []
    for (let i = 0; i < 1000; i++) els.push({ ...base, id: `s${i}`, type: 'shape', kind: ['rounded', 'database', 'hexagon'][i % 3], x: (i % 40) * 240, y: Math.floor(i / 40) * 170, w: 150, h: 90, text: `Serviço ${i}` })
    for (let i = 0; i < 999; i++) els.push({ ...base, id: `l${i}`, type: 'link', a: { x: 0, y: 0, id: `s${i}` }, b: { x: 0, y: 0, id: `s${i % 40 === 39 || i % 7 === 0 ? Math.min(999, i + 40) : i + 1}` }, via: [], route: 'ortho', headA: 'none', headB: 'arrow', text: '' })
    writeFileSync(file, JSON.stringify({ app: 'prancheta', version: 1, pages: [{ name: 'Grande', elements: els }] }))
    await t.stub(file); await page.keyboard.press('Control+o'); await page.waitForTimeout(1500); await t.shot('grande')
    const measure = async (fn) => {
      await page.evaluate(() => { window.__f = []; let p = performance.now(); const go = (n) => { window.__f.push(n - p); p = n; window.__r = requestAnimationFrame(go) }; window.__r = requestAnimationFrame(go) })
      await fn()
      const f = (await page.evaluate(() => { cancelAnimationFrame(window.__r); return window.__f.slice(2) })).sort((a, b) => a - b)
      return `${f.length} quadros, mediana ${f[f.length >> 1].toFixed(0)} ms, p95 ${f[Math.floor(f.length * 0.95)].toFixed(0)} ms`
    }
    const wiggle = async () => { for (let i = 0; i < 40; i++) await page.mouse.move(700 + i * 4, 420 + (i % 9) * 3) }
    await page.mouse.move(700, 420); await page.keyboard.down('Space'); await page.mouse.down()
    console.log('  mover a tela (2000 elementos à vista):', await measure(wiggle)); await page.mouse.up(); await page.keyboard.up('Space')
    await page.keyboard.press('Control+0'); await page.waitForTimeout(300)
    const at = await page.evaluate(() => null); void at
    await page.keyboard.press('Control+a'); await page.mouse.move(700, 420); await page.mouse.down()
    console.log('  arrastar tudo em 100%:', await measure(wiggle)); await page.mouse.up()
    assert.deepEqual(t.errors, []); await t.quit()
  },
}

const names = only ? [only] : Object.keys(flows).filter((n) => n !== 'desempenho')
const results = await Promise.all(names.map(async (name) => {
  const dir = mkdtempSync(join(tmpdir(), 'prancheta-'))
  try { await Promise.race([flows[name](dir), new Promise((_, no) => setTimeout(() => no(new Error('demorou demais')), 60000).unref())]); console.log('ok   ', name); return true }
  catch (e) { console.log('FALHA', name, '\n', e.stack?.split('\n').slice(0, 12).join('\n')); return false }
  finally { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* o Windows ainda segura a pasta */ } }
}))
process.exit(results.every(Boolean) ? 0 : 1)
