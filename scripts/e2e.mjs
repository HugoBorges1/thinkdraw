// Testa o app de verdade: abre o Electron e usa mouse e teclado como uma pessoa.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron } from 'playwright-core'
import electron from 'electron'

const shots = 'test-results'
mkdirSync(shots, { recursive: true })
/** Sem nomes, roda todos. */
const only = process.argv.slice(2)
/** Quantas vezes mais paciência ter: máquinas remotas sem placa de vídeo são bem mais lentas. */
const SLOW = Number(process.env.E2E_SLOW ?? 1)
const windows = process.platform === 'win32'
/** A fonte da interface não vai para o repositório: quem não a tem vê Barlow, e está certo assim. */
const titan = readdirSync('src/assets/titan-stele').some((f) => f.endsWith('.otf'))
/** Uma fonte instalada, com negrito, para testar as fontes do computador. */
const SYSTEM = windows ? { family: 'Georgia', ps: 'Georgia', bold: 'Georgia-Bold' } : { family: 'DejaVu Sans', ps: 'DejaVuSans', bold: 'DejaVuSans-Bold' }

const rootOf = (dir) => join(dir, 'boards')
/** Apps abertos por roteiro. Um que falhe no meio não pode deixar o dele para trás. */
const opened = new Map()
function closeAll(dir) {
  for (const { pid, exitCode } of opened.get(dir) ?? []) if (exitCode === null) try { if (windows) execFileSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' }); else process.kill(pid, 'SIGKILL') } catch { /* já fechou */ }
}
/** Cada teste usa uma pasta de boards própria: a pasta Documentos do usuário nunca é tocada. */
async function open(dir, ...args) {
  mkdirSync(rootOf(dir), { recursive: true })
  if (!args.includes('--manter-config')) writeFileSync(join(dir, 'config.json'), JSON.stringify({ root: rootOf(dir) }))
  // Os roteiros leem a interface em português, seja qual for o idioma do computador. No Linux, quem manda é a variável de ambiente.
  const lang = args.find((a) => a.startsWith('--lang='))?.slice(7) ?? 'pt-BR'
  const app = await _electron.launch({ executablePath: electron, args: ['.', `--user-data-dir=${dir}`, '--mute-audio', `--lang=${lang}`, ...args.filter((a) => !a.startsWith('--lang='))], env: { ...process.env, LANGUAGE: lang.replace('-', '_') } })
  opened.set(dir, [...(opened.get(dir) ?? []), app.process()])
  const page = await app.firstWindow()
  page.setDefaultTimeout(7000 * SLOW)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.waitForSelector('.home .side, .stage canvas, .broken')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860))
  // A área de transferência é uma só no Windows: roteiros em paralelo se atropelariam e apagariam o que o usuário copiou.
  // Cada um usa uma de mentira; só quem pede a de verdade mexe nela, e devolve o que havia.
  if (args.includes('--area-real')) await app.evaluate(async ({ clipboard }) => {
    // Lê tudo já: depois de outra cópia, os itens antigos ficam vazios.
    globalThis.__antes = []
    for (const item of await clipboard.read().catch(() => [])) { const o = {}; for (const type of item.types) try { o[type] = await item.getType(type) } catch { /* formato que não dá para guardar */ } if (Object.keys(o).length) globalThis.__antes.push(o) }
  })
  else await app.evaluate(({ clipboard }) => { let kept = []; clipboard.write = async (items) => { kept = items }; clipboard.read = async () => kept })
  // O README promete que nada sai do computador: qualquer pedido à rede fica anotado e é conferido ao fechar.
  await app.evaluate(({ session }) => { globalThis.__rede = []; session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, go) => { globalThis.__rede.push(d.url); go({}) }) })
  // Qualquer tecla encerra a cena de abertura.
  if (!args.includes('--com-abertura')) await page.keyboard.press('Shift')
  await page.waitForTimeout(400)
  const stub = (path) => app.evaluate(({ dialog, shell }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    shell.trashItem = async (f) => { process.getBuiltinModule('fs').rmSync(f) }
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, path)
  const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) })
  const quit = async () => {
    const asked = await app.evaluate(() => globalThis.__rede), fine = args.includes('--busca-na-web') ? /^https:\/\/api2?\.iconify\.design\// : /^$/
    assert.deepEqual(asked.filter((u) => !fine.test(u)), [], 'pedidos à rede'); if (args.includes('--busca-na-web')) assert.ok(asked.length, 'a vigia da rede funciona')
    if (args.includes('--area-real')) await app.evaluate(async ({ clipboard, ClipboardItem }) => { if (globalThis.__antes.length) await clipboard.write(globalThis.__antes.map((o) => new ClipboardItem(o))); else clipboard.clear() }).catch((e) => console.log('      (área de transferência não devolvida:', e.message, ')')); await leave()
  }
  const leave = () => app.evaluate(({ app: a }) => a.exit(0)).catch(() => {}).then(() => app.close().catch(() => {}))
  return { app, page, errors, stub, shot, quit }
}
/** Arquivos de boards na pasta de teste. */
const files = (dir) => readdirSync(rootOf(dir), { recursive: true }).map(String).filter((f) => /\.(thinkdraw|prancheta)$/.test(f)).map((f) => join(rootOf(dir), f))
/** Salva e espera um aviso novo, não o de antes. */
async function save(t) {
  await t.page.evaluate(() => document.querySelector('.toast')?.setAttribute('data-old', ''))
  await t.page.keyboard.press('Control+s')
  await t.page.waitForSelector('.toast:not([data-old]):not(.leaving):has-text("Salvo")')
}
/** Lê o board salvando de verdade: só vale o que chegou ao disco. */
async function saved(t, dir) {
  await save(t)
  const f = files(dir).sort((x, y) => statSync(y).mtimeMs - statSync(x).mtimeMs)[0]
  return JSON.parse(readFileSync(f, 'utf8')).pages
}
/** Board novo pela janela: em branco com Enter, ou pelo modelo de número `n`. */
const newBoard = async (t, n = 0) => {
  await t.page.click('.side .new'); await t.page.waitForSelector('.new-board')
  if (n) await t.page.click(`.new-board .templates button:nth-child(${n + 1})`)
  else await t.page.keyboard.press('Enter')
  await t.page.waitForSelector('.stage canvas'); await t.page.waitForTimeout(450)
}
const home = async (t) => { await t.page.keyboard.press('Control+h'); await t.page.waitForSelector('.home .side'); await t.page.waitForTimeout(450) }
const drag = async (page, a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(...b, { steps: 4 }); await page.mouse.up() }

const flows = {
  async desenhar(dir) {
    const t = await open(dir, '--area-real'), { page } = t, k = page.keyboard
    await newBoard(t); await t.shot('vazio')
    await k.press('r'); await drag(page, [420, 200], [580, 290])
    await k.press('Enter'); await k.type('API de pedidos'); await k.press('Escape')
    await k.press('b'); await drag(page, [860, 380], [980, 490])
    await k.press('Enter'); await k.type('Banco'); await k.press('Escape')
    await k.press('a'); await drag(page, [500, 245], [920, 430])
    await k.press('Enter'); await k.type('SQL'); await k.press('Enter')
    await k.press('p'); await drag(page, [420, 560], [640, 620]); await k.press('v')
    await page.mouse.dblclick(700, 640); await k.type('ação, coração, ões, É'); await k.press('Escape')
    await k.press('Escape')
    let [{ elements: e }] = await saved(t, dir)
    assert.deepEqual(e.map((x) => x.type), ['shape', 'shape', 'link', 'draw', 'text'])
    assert.equal(e[0].text, 'API de pedidos'); assert.equal(e[2].text, 'SQL')
    assert.equal(e[2].a.id, e[0].id); assert.equal(e[2].b.id, e[1].id)
    const x0 = e[1].x
    await t.shot('desenho')
    // mover, desfazer, refazer
    await page.mouse.click(920, 460); await drag(page, [920, 460], [1000, 560])
    await t.shot('selecao')
    ;[{ elements: e }] = await saved(t, dir)
    assert.ok(e[1].x > x0 + 50, 'moveu')
    await k.press('Control+z'); [{ elements: e }] = await saved(t, dir); assert.equal(e[1].x, x0)
    await k.press('Control+y'); [{ elements: e }] = await saved(t, dir); assert.ok(e[1].x > x0 + 50)
    // copiar e colar pela área de transferência do sistema
    await k.press('Control+a'); await k.press('Control+c'); await page.waitForTimeout(200); await k.press('Control+v'); await page.waitForTimeout(300)
    ;[{ elements: e }] = await saved(t, dir)
    assert.equal(e.length, 10, 'colou'); assert.equal(e[7].a.id, e[5].id, 'refez as ligações')
    await k.press('Delete'); [{ elements: e }] = await saved(t, dir); assert.equal(e.length, 5)
    // conexão rápida: clicar na bolinha à direita da forma
    await page.mouse.click(440, 215)
    await page.mouse.click(604, 245); await k.type('Novo'); await k.press('Escape')
    ;[{ elements: e }] = await saved(t, dir)
    assert.equal(e.length, 7, 'criou forma e seta'); assert.ok(e.some((x) => x.text === 'Novo'))
    // o segundo botão, junto do +, abre a caixinha para escolher a forma
    const n0 = e.length; await k.press('Escape'); await page.mouse.click(440, 215); await page.mouse.move(604, 245); await page.waitForTimeout(80); await t.shot('mais')
    await page.mouse.move(629, 245, { steps: 4 }); await page.mouse.down(); await page.mouse.up(); await page.waitForSelector('.shape-picker'); await page.waitForTimeout(200); await t.shot('escolher-forma')
    await page.click('.shape-picker [aria-label="Banco de dados"]'); await k.type('Réplica'); await k.press('Escape')
    ;[{ elements: e }] = await saved(t, dir); assert.equal(e.length, n0 + 2); const born = e.at(-1), tie = e.at(-2)
    assert.deepEqual([born.kind, born.text, born.stroke, born.finish], ['database', 'Réplica', e[0].stroke, e[0].finish]); assert.deepEqual([tie.a.id, tie.b.id], [e[0].id, born.id])
    // um Ctrl+Z desfaz o texto e outro desfaz forma e seta juntas; Esc fecha sem criar nada; o botão direito no + também abre
    await k.press('Control+z'); await k.press('Control+z'); [{ elements: e }] = await saved(t, dir); assert.equal(e.length, n0)
    await k.press('Escape'); await page.mouse.click(440, 215); await page.mouse.click(604, 245, { button: 'right' }); await page.waitForSelector('.shape-picker .again'); await k.press('Escape'); assert.equal(await page.locator('.shape-picker:not(.leaving)').count(), 0)
    await page.mouse.click(604, 245, { button: 'right' }); await page.waitForSelector('.shape-picker:not(.leaving) .again'); await k.press('Enter'); await k.press('Escape'); [{ elements: e }] = await saved(t, dir); assert.equal(e.length, n0 + 2); assert.equal(e.at(-1).kind, e[0].kind, 'Enter repete a atual'); await k.press('Control+z')
    // borracha
    await k.press('e'); await drag(page, [500, 540], [540, 640]); await k.press('v')
    ;[{ elements: e }] = await saved(t, dir); assert.ok(!e.some((x) => x.type === 'draw'), 'apagou')
    // texto vazio não deixa sobras no histórico
    await page.mouse.dblclick(420, 700); await k.press('Escape')
    ;[{ elements: e }] = await saved(t, dir); assert.equal(e.length, 6)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async arquitetura(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
    await newBoard(t, 1); await page.waitForTimeout(300)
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
      if (ext !== 'svg') { copyFileSync(f, join(shots, `saida.${ext}`)) }
    }
    await k.press('Shift+D'); await page.waitForTimeout(250); await t.shot('noite'); await k.press('Shift+D')
    await k.press('Control+a'); await page.click('.finish button:nth-child(1)'); await k.press('Escape'); await page.waitForTimeout(200); await t.shot('rascunho')
    await page.click('[aria-label="Nova página"]'); await k.press('Control+m'); await page.waitForTimeout(400); await t.shot('texto')
    await page.click('.from-text .primary'); await page.waitForTimeout(300); await t.shot('texto-inserido')
    await k.press('Control+k'); await k.type('gateway'); await page.waitForTimeout(150); await t.shot('busca'); await k.press('Enter'); await page.waitForTimeout(200)
    assert.equal(await page.getAttribute('[role=tab]:nth-child(1)', 'aria-selected'), 'true', 'a busca leva à outra página')
    const pages = await saved(t, dir); assert.equal(pages.length, 2)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async modelos(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
    await t.shot('inicio'); await page.click('.side .new'); await page.waitForSelector('.new-board'); await page.waitForTimeout(250); await t.shot('novo'); await k.press('Escape')
    for (const [i, name] of [[2, 'fluxo'], [3, 'dados'], [4, 'ideias']]) { await newBoard(t, i); await t.shot(name); await home(t) }
    // em branco é em branco: nada na tela além da folha, e o board já existe no disco
    await newBoard(t); assert.equal(files(dir).length, 4); assert.equal(await page.locator('.stage .templates').count(), 0)
    await page.click('.docname'); await page.click('.menu button:has-text("Inserir modelo")'); await page.click('.new-board .templates button:nth-child(1)'); await page.waitForTimeout(300); assert.ok((await saved(t, dir))[0].elements.length > 10)
    await k.press('Control+a'); await k.press('Delete')
    await k.press('F1'); await page.waitForSelector('.help'); await page.waitForTimeout(200); await t.shot('ajuda'); await page.click('.help [role=tab]:has-text("Símbolos")'); await page.waitForTimeout(200); await t.shot('simbolos'); await k.press('Escape'); await page.waitForTimeout(150)
    await page.click('.docname'); await page.waitForTimeout(150); await t.shot('menu'); await k.press('Escape')
    await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(860, 560)); await page.waitForTimeout(300); await t.shot('pequena')
    // todas as formas de uma vez
    await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860)); await page.waitForTimeout(300)
    const n = await page.locator('.shapes button').count(); assert.equal(n, 30)
    for (let i = 0; i < n - 1; i++) {
      await page.locator('.shapes button').nth(i).click()
      await page.mouse.click(400 + (i % 6) * 125 + 0, 130 + Math.floor(i / 6) * 150)
    }
    await k.press('Control+a'); await page.click('.inspector button[title="Musgo"] >> nth=1'); await k.press('Escape'); await page.waitForTimeout(200); await t.shot('formas')
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async avulsos(dir) {
    const file = join(dir, 'c.prancheta')
    writeFileSync(file, JSON.stringify({ app: 'prancheta', version: 1, pages: [{ name: 'Página 1', elements: [] }] }))
    let t = await open(dir, file)
    await t.page.waitForSelector('.stage canvas'); await t.page.waitForTimeout(400)
    await t.page.keyboard.press('o'); await drag(t.page, [500, 300], [640, 400])
    await t.page.waitForTimeout(1300)
    await t.quit() // encerra sem salvar, como numa queda
    assert.ok(existsSync(join(dir, 'recuperacao.json')))
    t = await open(dir)
    await t.page.waitForSelector('.toast:has-text("Recuperamos")')
    await save(t)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pages[0].elements.length, 1, 'salva no arquivo original')
    await t.page.waitForTimeout(300); assert.ok(!existsSync(join(dir, 'recuperacao.json')), 'salvar limpa a recuperação')
    // fechar com mudanças pergunta antes; "Salvar" grava e fecha
    await t.page.keyboard.press('r'); await drag(t.page, [500, 500], [640, 600])
    await t.app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    const closed = t.app.waitForEvent('close')
    await t.app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 50) })
    await closed
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pages[0].elements.length, 2)
    assert.equal(files(dir).length, 0, 'arquivo avulso não vira board sozinho')
    // trazer para os boards deixa o original como está
    t = await open(dir, file); await t.page.waitForSelector('.docname:has-text("c")'); await t.page.waitForTimeout(400)
    await t.page.click('.docname'); await t.page.click('.menu button:has-text("Guardar nos meus boards")'); await t.page.waitForSelector('.toast:has-text("Guardado")')
    assert.equal(files(dir).length, 1); assert.ok(existsSync(file))
    // um board aberto pelo Explorer entra como board, não como arquivo avulso
    await t.quit(); t = await open(dir, files(dir)[0]); await t.page.waitForSelector('.docname'); await t.page.waitForTimeout(300)
    assert.equal(await t.page.locator('.state').count(), 0)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async boards(dir) {
    let t = await open(dir)
    let { page } = t, k = page.keyboard
    const naming = async (name) => { await page.click('.docname'); await page.click('.menu button:has-text("Renomear")'); await page.fill('.ask input', name); await page.click('.ask .primary'); await page.waitForSelector(`.docname:has-text("${name}")`) }
    await t.stub('')
    await newBoard(t, 1); await naming('Visão geral')
    await home(t); assert.deepEqual(files(dir).map((f) => f.split(/[\\/]/).pop()), ['Visão geral.thinkdraw'])
    await newBoard(t, 3); await page.waitForTimeout(1200) // salva sozinho
    assert.equal(files(dir).length, 2, 'salvou sem Ctrl+S'); await naming('Banco de dados')
    await home(t); await newBoard(t, 4); await naming('Ideias')
    // portal
    await k.press('Shift+B'); await page.fill('.pick input', 'banco'); await t.shot('escolher-board'); await k.press('Enter'); await page.waitForTimeout(400)
    await page.click('.ties-box .soft'); await page.waitForSelector('.popover:has-text("Banco de dados")', { timeout: 4000 }); await t.shot('portal'); await k.press('Escape')
    const at = await page.evaluate(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
    await k.press('Escape'); await page.mouse.dblclick(at[0], at[1]); await page.waitForSelector('.docname:has-text("Banco de dados")'); await page.waitForTimeout(450)
    assert.equal(await page.textContent('.trail .step'), 'Ideias', 'guarda o caminho'); await t.shot('caminho')
    await page.click('.ties-box .soft'); assert.match(await page.textContent('.popover'), /Chegam aqui.*Ideias/); await k.press('Escape')
    await page.click('.trail .step'); await page.waitForSelector('.docname:has-text("Ideias")'); assert.equal(await page.locator('.trail .step').count(), 0)
    // favorito, coleção e busca por texto
    await home(t); await page.waitForTimeout(500); await t.shot('home')
    await page.hover('.card:has-text("Ideias")'); await page.click('.card:has-text("Ideias") .fav')
    await page.click('[aria-label="Nova coleção"]'); await page.fill('.ask input', 'Projeto X'); await page.click('.ask .primary'); await page.waitForSelector('.shelf h1:has-text("Projeto X")')
    await page.click('.side button:has-text("Todos")'); await page.click('.card:has-text("Banco de dados")', { button: 'right' }); await page.click('.menu button:has-text("Mover para Projeto X")'); await page.waitForTimeout(400)
    assert.ok(existsSync(join(rootOf(dir), 'Projeto X', 'Banco de dados.thinkdraw')))
    await page.fill('.shelf .find input', 'gateway'); await page.waitForTimeout(150); assert.equal(await page.locator('.card').count(), 1); await page.fill('.shelf .find input', '')
    // mapa: conectar arrastando
    await page.click('.side button:has-text("Mapa")'); await page.waitForTimeout(400)
    const tie = await page.locator('.node:has-text("Visão geral") .tie').boundingBox(), goal = await page.locator('.node:has-text("Ideias")').boundingBox()
    await drag(page, [tie.x + 12, tie.y + 12], [goal.x + 60, goal.y + 60]); await page.waitForSelector('.edge-label')
    await page.click('.edge-label'); await page.click('.menu button:has-text("Dar um nome")'); await page.fill('.ask input', 'nasceu daqui'); await page.click('.ask .primary'); await page.waitForTimeout(300); await t.shot('mapa')
    const meta = JSON.parse(readFileSync(join(rootOf(dir), 'biblioteca.json'), 'utf8')); assert.equal(meta.relations[0].text, 'nasceu daqui'); assert.equal(meta.favorites.length, 1)
    // renomear não quebra a conexão; apagar limpa
    await page.click('.side button:has-text("Todos")'); await page.click('.card:has-text("Banco de dados")', { button: 'right' }); await page.click('.menu button:has-text("Renomear")'); await page.fill('.ask input', 'Dados'); await page.click('.ask .primary'); await page.waitForSelector('.card:has-text("Dados")')
    await page.click('.card:has-text("Ideias") .open'); await page.waitForTimeout(600); await t.shot('portal-renomeado')
    await page.click('.ties-box .soft'); assert.match(await page.textContent('.popover'), /Dados.*Visão geral/); await k.press('Escape')
    await k.press('Shift+D'); await page.waitForTimeout(300); await home(t); await t.shot('home-noite'); await k.press('Shift+D')
    await page.click('.card:has-text("Dados")', { button: 'right' }); await page.click('.menu button:has-text("Lixeira")'); await page.waitForSelector('.toast:has-text("Lixeira")'); assert.equal(files(dir).length, 2)
    assert.deepEqual(t.errors, []); await t.quit()
    // tudo continua lá ao abrir de novo
    t = await open(dir); ({ page } = t); assert.equal(await page.locator('.card').count(), 2); assert.equal(await page.locator('.fav[aria-pressed=true]').count(), 1)
    await t.quit()
  },
  /** Pressa: nada se perde ao fechar, trocar de board ou desfazer na hora errada. */
  async pressa(dir) {
    let t = await open(dir), { page } = t, k = page.keyboard
    const read = (name) => JSON.parse(readFileSync(files(dir).find((f) => f.endsWith(`${name}.thinkdraw`)), 'utf8')).pages[0].elements
    await newBoard(t); await k.press('r'); await drag(page, [500, 300], [640, 400]); await k.press('Enter'); await k.type('meio da frase')
    await k.press('Escape'); await page.mouse.dblclick(560, 600); await k.type('digitando')
    // sai pelo clique, com o campo de texto ainda aberto
    await page.click('.titlebar .back'); await page.waitForSelector('.card'); await page.waitForTimeout(400)
    assert.deepEqual(read('Sem título').map((e) => e.text), ['meio da frase', 'digitando'])
    // outro board: desfazer não alcança o anterior
    await newBoard(t); await k.press('Control+z'); await k.press('o'); await drag(page, [500, 300], [600, 380]); await k.press('Control+z'); await k.press('Control+z'); await k.press('Control+y')
    await home(t); assert.equal(files(dir).length, 2); assert.equal(read('Sem título').length, 2, 'o primeiro board ficou como estava'); assert.equal(read('Sem título 2').length, 1)
    // desenhar enquanto a animação de abertura ainda corre
    await page.click('.card .open >> nth=0'); await page.waitForSelector('.stage canvas'); await k.press('d'); await drag(page, [420, 600], [520, 690]); await page.waitForFunction(() => !document.querySelector('.rail .icon-btn[aria-label="Desfazer"]').disabled, null, { timeout: 2000 })
    await k.press('Control+z'); await home(t)
    // copiar num board e colar em outro
    await page.click('.card .open >> nth=1'); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500); await k.press('Control+a'); await k.press('Control+c'); await page.waitForTimeout(250)
    await home(t); await page.locator('.card', { hasText: 'Sem título 2' }).locator('.open').click(); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500); await k.press('Control+v'); await page.waitForTimeout(300)
    // fecha a janela logo depois de mudar, sem esperar o salvamento automático
    const closed = t.app.waitForEvent('close')
    await k.press('r'); await drag(page, [900, 600], [1000, 680])
    await t.app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 0) }); await closed
    assert.equal(read('Sem título 2').length, 4, 'fechar salva o que faltava')
    // a pasta recusa gravações: avisa, guarda uma cópia e tenta de novo
    t = await open(dir); ({ page } = t); k = page.keyboard
    await page.click('.card .open >> nth=0'); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500)
    await t.app.evaluate(() => { const fs = process.getBuiltinModule('fs/promises'); globalThis.__w = fs.writeFile; fs.writeFile = async (p, ...a) => { if (String(p).includes('.thinkdraw.')) throw Object.assign(new Error('cheio'), { code: 'ENOSPC', syscall: 'write' }); return globalThis.__w(p, ...a) } })
    await k.press('o'); await drag(page, [420, 560], [520, 640])
    const refused = await page.waitForSelector('.toast.bad:has-text("disco está cheio")', { timeout: 4000 }).then(() => true, () => false)
    await t.app.evaluate(() => { process.getBuiltinModule('fs/promises').writeFile = globalThis.__w })
    if (refused) assert.ok(existsSync(join(dir, 'recuperacao.json')), 'cópia de recuperação')
    else console.log('      (não deu para simular disco cheio)')
    await save(t); await page.waitForTimeout(300); assert.ok(!existsSync(join(dir, 'recuperacao.json')))
    assert.deepEqual(t.errors, []); await t.quit()
  },
  /** Identidade dos arquivos, pasta fora do ar e biblioteca que não abre. */
  async falhas(dir) {
    let t = await open(dir), { page } = t, k = page.keyboard
    const idOf = (f) => JSON.parse(readFileSync(f, 'utf8')).id
    await newBoard(t); await k.press('r'); await drag(page, [500, 300], [640, 400]); await page.waitForTimeout(1000)
    const file = files(dir)[0], id = idOf(file)
    // Ctrl+O num arquivo da pasta de boards: continua sendo o mesmo board
    await home(t); await t.stub(file); await k.press('Control+o'); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(300); assert.equal(await page.locator('.state').count(), 0, 'abre como board')
    await k.press('o'); await drag(page, [700, 300], [800, 380]); await page.waitForTimeout(1000); assert.equal(idOf(file), id, 'mantém o id'); assert.equal(files(dir).length, 1)
    // cópia numa pasta de nome parecido é outro arquivo, e não o board atual
    const twin = join(dir, 'boards-backup'); mkdirSync(twin); copyFileSync(file, join(twin, 'Sem título.thinkdraw'))
    await t.stub(join(twin, 'Sem título.thinkdraw')); await k.press('Control+o'); await page.waitForSelector('.state:has-text("arquivo avulso")'); await home(t)
    // recortar uma área leva o conteúdo junto
    await newBoard(t); await k.press('f'); await drag(page, [400, 200], [800, 600]); await k.press('r'); await drag(page, [500, 300], [600, 400]); await k.press('Escape')
    await page.mouse.click(400, 400); await k.press('Control+x'); await page.waitForTimeout(300); await k.press('Control+v'); await page.waitForTimeout(300)
    assert.equal((await saved(t, dir))[0].elements.length, 2, 'recortar e colar não duplica')
    // a biblioteca de ícones não abriu: guardar um item não pode apagar os outros
    writeFileSync(join(dir, 'x.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M0 0h9v9z"/></svg>'); writeFileSync(join(dir, 'y.svg'), readFileSync(join(dir, 'x.svg')))
    await k.press('Escape'); await k.press('i'); await page.setInputFiles('.lib-foot input[type=file]', join(dir, 'x.svg')); await page.waitForSelector('.icons button'); await page.waitForTimeout(200); await home(t)
    await t.stub(rootOf(dir)); await t.app.evaluate(() => { const fs = process.getBuiltinModule('fs/promises'); globalThis.__r = fs.readFile; fs.readFile = async (p, ...a) => { if (String(p).endsWith('icones.json')) throw Object.assign(new Error('preso'), { code: 'EBUSY', syscall: 'open' }); return globalThis.__r(p, ...a) } })
    await page.click('.titlebar [aria-label="Configurações"]'); await page.click('#aj-boards'); await page.click('.set button:has-text("Usar outra")'); await page.waitForSelector('.toast.bad'); await k.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' }); await page.click('.card .open >> nth=0'); await page.waitForSelector('.lib-list:has-text("Não foi possível ler")')
    await t.app.evaluate(() => { process.getBuiltinModule('fs/promises').readFile = globalThis.__r })
    await page.setInputFiles('.lib-foot input[type=file]', join(dir, 'y.svg')); await page.waitForFunction(() => document.querySelectorAll('.icons button').length === 2); await page.waitForTimeout(200)
    assert.equal(JSON.parse(readFileSync(join(rootOf(dir), 'icones.json'), 'utf8')).length, 2, 'nenhum ícone perdido')
    await t.quit()
    // pasta em unidade desconectada: explica e deixa trocar
    t = await open(dir); await t.quit(); writeFileSync(join(dir, 'config.json'), JSON.stringify({ root: windows ? 'Q:\\\\nao-existe\\\\boards' : '/proc/nao-existe/boards' }))
    t = await open(dir, '--manter-config'); ({ page } = t); await page.waitForSelector('.broken:has-text("Usar outra pasta")'); await t.shot('sem-pasta')
    await t.stub(rootOf(dir)); await page.click('.broken button:has-text("Usar outra pasta")'); await page.waitForSelector('.card'); await t.quit()
  },
  async camadas(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard, row = (n) => page.locator('.layer', { hasText: n }), read = async () => (await saved(t, dir))[0]
    await newBoard(t); await k.press('r'); await drag(page, [420, 200], [620, 320]); await k.press('c'); await page.waitForSelector('.layers')
    await page.click('.lib-foot button:has-text("Nova camada")'); await k.press('Escape'); await k.press('o'); await drag(page, [540, 260], [740, 400])
    let p = await read(); assert.deepEqual(p.layers.map((l) => l.name), ['Camada 1', 'Camada 2']); assert.deepEqual(p.elements.map((e) => e.layer), p.layers.map((l) => l.id), 'desenha na camada em uso')
    // renomear, com atalhos de desenho sem interferir
    await row('Camada 2').locator('.name').dblclick(); await k.press('Control+a'); await k.type('Rede'); await k.press('Enter'); await page.waitForSelector('.layer:has-text("Rede")'); await t.shot('camadas')
    // conector entre camadas some junto com a forma oculta e não entra na exportação
    await k.press('a'); await drag(page, [440, 220], [700, 340]); await k.press('Escape'); await k.press('Escape')
    await row('Camada 1').locator('[aria-label^="Ocultar"]').click(); await page.waitForTimeout(150); await t.shot('camada-oculta')
    const svg = join(dir, 'c.svg'); await t.stub(svg); await t.app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} }); await k.press('Control+e'); await page.click('.export button:text-is("SVG")'); await page.click('.export .primary'); await page.waitForSelector('dialog', { state: 'detached' })
    assert.equal((readFileSync(svg, 'utf8').match(/<g /g) ?? []).length, 1, 'só a elipse aparece')
    await page.mouse.click(440, 220); assert.equal(await page.locator('.inspector').count(), 0, 'oculto não é clicável')
    await row('Camada 1').locator('[aria-label^="Mostrar Camada"]').click()
    // bloquear: não seleciona, não apaga; desenhar numa camada bloqueada passa para outra
    await row('Rede').locator('[aria-label^="Bloquear"]').click(); await page.mouse.click(720, 380); assert.equal(await page.locator('.inspector').count(), 0)
    await k.press('Control+a'); await k.press('Delete'); p = await read(); assert.deepEqual(p.elements.map((e) => e.kind ?? e.type), ['ellipse', 'link'], 'só a camada livre foi apagada'); await k.press('Control+z')
    await row('Rede').locator('.name').click(); await k.press('n'); await drag(page, [900, 200], [980, 280]); await page.waitForSelector('.toast:has-text("Desenhando em Camada 1")')
    await row('Rede').locator('[aria-label^="Desbloquear"]').click()
    // ordem: levar a de baixo para cima muda quem cobre quem, e desfaz
    await row('Camada 1').locator('.name').click({ button: 'right' }); await page.click('.menu button:has-text("Subir")'); p = await read(); assert.deepEqual(p.layers.map((l) => l.name), ['Rede', 'Camada 1']); assert.equal(p.elements.at(-1).kind, 'note')
    await k.press('Control+z'); p = await read(); assert.deepEqual(p.layers.map((l) => l.name), ['Camada 1', 'Rede'])
    // arrastar um objeto para outra camada
    await page.waitForSelector('.object:has-text("Nota adesiva")')
    await page.locator('.object', { hasText: 'Nota adesiva' }).dragTo(row('Rede')); p = await read(); assert.equal(p.elements.find((e) => e.kind === 'note').layer, p.layers[1].id, 'mudou de camada')
    await page.locator('.object', { hasText: 'Retângulo' }).locator('.name').click(); assert.equal(await page.locator('.inspector').count(), 1, 'seleciona pela lista')
    // apagar a camada leva os elementos; desfazer traz tudo
    const n = p.elements.length; await row('Rede').locator('.name').click({ button: 'right' }); await page.click('.menu button:has-text("Apagar camada")'); p = await read(); assert.equal(p.layers.length, 1); assert.equal(p.elements.length, 1)
    await k.press('Control+z'); p = await read(); assert.equal(p.elements.length, n); assert.equal(p.layers.length, 2)
    // tudo bloqueado: avisa em vez de perder o traço
    for (const l of ['Camada 1', 'Rede']) await row(l).locator('[aria-label^="Bloquear"]').first().click()
    await k.press('p'); await drag(page, [900, 500], [980, 560]); await page.waitForSelector('.toast.bad:has-text("Todas as camadas")'); assert.equal((await read()).elements.length, n)
    // o estado volta igual ao reabrir
    await home(t); await page.click('.card .open'); await page.waitForSelector('.layers'); assert.equal(await page.locator('.layer [aria-label^="Desbloquear"]').count(), 2)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async fontes(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
    const wide = (id, s = 'Largura') => page.evaluate(([f, x]) => { const c = document.createElement('canvas').getContext('2d'); c.font = `40px ${f}`; return c.measureText(x).width }, [id, s])
    assert.equal(await page.evaluate(() => [...document.fonts].some((f) => f.family === 'Interface' && f.status === 'loaded')), titan, 'fonte da interface')
    await newBoard(t); await k.press('r'); await drag(page, [420, 200], [720, 320]); await k.press('Enter'); await k.type('Ação em Georgia'); await k.press('Escape')
    await page.click('.font-more'); await page.waitForSelector('.font-list h2:has-text("Deste computador")'); assert.ok(await page.locator('.family').count() > 4, 'fontes do computador na lista'); await page.waitForTimeout(300); await t.shot('fontes')
    assert.equal(await page.locator('.family:has-text("Titan Stele")').count(), await page.evaluate(async () => +(await queryLocalFonts()).some((f) => f.family === 'Titan Stele')), 'a fonte da interface não é oferecida para desenhos')
    await page.fill('.fonts .find input', SYSTEM.family.toLowerCase()); await page.locator('.family button', { has: page.locator(`span:text-is("${SYSTEM.family}")`) }).click(); await page.waitForTimeout(400)
    let e = (await saved(t, dir))[0].elements[0]; assert.equal(e.font, `f:${SYSTEM.ps}`)
    assert.ok(Math.abs(await wide(`"f:${SYSTEM.ps}"`) - await wide(`"${SYSTEM.family}"`)) < 0.1, 'mede com a fonte certa')
    await page.click('.faces button:text-is("Bold")'); await page.waitForTimeout(300); assert.equal((await saved(t, dir))[0].elements[0].font, `f:${SYSTEM.bold}`); await t.shot('fonte-aplicada')
    // PDF com fonte do computador: embutida nos dados e, para as que não permitem, só pelo nome
    await t.stub(join(dir, 'g.pdf')); await t.app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} }); await k.press('Escape'); await k.press('Control+a'); await k.press('Control+e'); await page.click('.export button:text-is("PDF")'); await page.click('.export .primary'); await page.waitForSelector('dialog', { state: 'detached' })
    await t.stub(join(dir, 'l.pdf')); await page.evaluate((ps) => window.prancheta.exportPdf('l', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 60"><style>@font-face{font-family:"f:${ps}";src:local("${ps}")}</style><text x="10" y="40" font-size="30" font-family="&quot;f:${ps}&quot;">Ação local</text></svg>`, 300, 60), SYSTEM.bold)
    for (const f of ['g', 'l']) assert.match(readFileSync(join(dir, `${f}.pdf`), 'latin1'), new RegExp(`FontName\\s*/[A-Z]{6}\\+${SYSTEM.bold}`), `${f}: fonte no PDF`)
    if (!(await page.locator('.panel.fonts').count())) await page.click('.font-more')
    // trazer um arquivo de fonte sem instalar (uma fonte livre, com outro nome interno)
    const { createRequire } = await import('node:module'), free = createRequire(import.meta.url).resolve('@fontsource/barlow/files/barlow-latin-700-normal.woff2')
    copyFileSync(free, join(dir, 'Minha Fonte.woff2')); writeFileSync(join(dir, 'falsa.ttf'), 'nada')
    await page.fill('.fonts .find input', ''); await page.setInputFiles('.fonts input[type=file]', [join(dir, 'Minha Fonte.woff2')]); await page.waitForSelector('.toast:has-text("adicionada")'); await page.waitForTimeout(300)
    e = (await saved(t, dir))[0].elements[0]; assert.equal(e.font, 'f:Minha Fonte'); assert.ok(existsSync(join(rootOf(dir), '.fontes', 'Minha Fonte.woff2')))
    await page.setInputFiles('.fonts input[type=file]', [join(dir, 'falsa.ttf')]); await page.waitForSelector('.toast.bad:has-text("falsa.ttf")'); assert.equal(readdirSync(join(rootOf(dir), '.fontes')).length, 1)
    // SVG e PDF levam a fonte junto
    for (const ext of ['svg', 'pdf']) {
      const f = join(dir, `f.${ext}`); await t.stub(f); await t.app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} }); await k.press('Escape'); await k.press('Control+a'); await k.press('Control+e'); await page.click(`.export button:text-is("${ext.toUpperCase()}")`); await page.click('.export .primary'); await page.waitForSelector('dialog', { state: 'detached' })
      if (ext === 'svg') assert.match(readFileSync(f, 'utf8'), /@font-face\{font-family:"f:Minha Fonte";src:url\(data:/); else copyFileSync(f, join(shots, 'fontes.pdf'))
    }
    // board com uma fonte que não existe aqui: avisa e não troca a escolha
    const board = files(dir)[0], doc = JSON.parse(readFileSync(board, 'utf8')); await home(t); doc.pages[0].elements[0].font = 'f:NaoExiste-Regular'; writeFileSync(board, JSON.stringify(doc))
    await t.quit()
    const u = await open(dir); await u.page.click('.card .open'); await u.page.waitForSelector('.stage canvas'); await u.page.waitForTimeout(700); await u.page.keyboard.press('Control+a'); await u.page.waitForSelector('.inspector:has-text("não está neste computador")')
    assert.equal((await saved(u, dir))[0].elements[0].font, 'f:NaoExiste-Regular'); assert.deepEqual(u.errors.filter((x) => !/404|Failed to load/.test(x)), []); await u.quit()
  },
  async ajustes(dir) {
    let t = await open(dir), { page } = t, k = page.keyboard
    const root = () => page.evaluate(() => ({ ...document.documentElement.dataset }))
    await page.evaluate(() => { window.__sons = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__sons.push({ ms: Math.round(this.buffer.duration * 1000), rate: this.playbackRate.value }); return start.apply(this, a) } })
    const count = async (fn) => { const a = await page.evaluate(() => window.__sons.length); await fn(); await page.waitForTimeout(160); return (await page.evaluate(() => window.__sons.length)) - a }
    // configurações: aparência
    await k.press('Control+,'); await page.waitForSelector('.set'); await page.waitForTimeout(250); await t.shot('ajustes')
    await page.click('.set button:text-is("Noite")'); await page.waitForTimeout(550); assert.equal((await root()).theme, 'noite')
    await page.click('.set button:text-is("Reduzidas")'); await page.click('[aria-label="Transparência"]'); let d = await root(); assert.ok('calmo' in d && 'solido' in d)
    await page.click('.set button:text-is("Completas")'); await page.click('.set button:text-is("Pérola")'); await page.click('[aria-label="Transparência"]'); await page.waitForTimeout(500); d = await root(); assert.ok(!('calmo' in d) && !('solido' in d) && d.theme === 'perola')
    // sons
    await page.click('#aj-sons'); await page.waitForTimeout(250); await t.shot('ajustes-sons')
    assert.equal(await count(() => page.click('[aria-label="Ouvir Botões"]')), 1, 'ouvir toca uma vez só')
    await page.selectOption('[aria-label="Som de Botões"]', 'espaco'); await page.waitForTimeout(100); assert.ok((await page.evaluate(() => window.__sons.at(-1).ms)) > 170, 'trocou o som')
    await page.click('[aria-label="Ajustar Botões"]'); await page.locator('.tuning input').nth(1).focus(); for (let i = 0; i < 4; i++) await k.press('ArrowRight'); await page.waitForTimeout(100); assert.ok(Math.abs(await page.evaluate(() => window.__sons.at(-1).rate) - 2 ** (2 / 12)) < 0.03, 'ajustou o tom'); await t.shot('ajustes-som')
    // trazer um som próprio e usar direto numa interação
    const wav = Buffer.alloc(44 + 9600); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 9600, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(48000, 24); wav.writeUInt32LE(96000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(9600, 40); for (let i = 0; i < 4800; i++) wav.writeInt16LE(Math.round(Math.sin(i / 8) * 9000), 44 + i * 2)
    writeFileSync(join(dir, 'plim.wav'), wav); writeFileSync(join(dir, 'falso.mp3'), 'nada')
    await page.setInputFiles('.set-body input[type=file]', [join(dir, 'plim.wav'), join(dir, 'falso.mp3')]); await page.waitForSelector('.toast.bad:has-text("falso")'); await page.waitForSelector('[aria-label="Ouvir plim"]')
    const own = await page.locator('[aria-label="Som de Salvar"] option', { hasText: 'plim' }).getAttribute('value'); await page.selectOption('[aria-label="Som de Salvar"]', own); await page.waitForTimeout(150); assert.equal(await page.evaluate(() => window.__sons.at(-1).ms), 100)
    await page.click('.kits button:has-text("Macio")'); assert.equal(await page.inputValue('[aria-label="Som de Salvar"]'), 'sobe'); await page.selectOption('[aria-label="Som de Salvar"]', own); await k.press('Escape'); await page.waitForTimeout(200)
    // no quadro, as ações soam; com o som desligado, nada
    await newBoard(t); assert.ok(await count(async () => { await k.press('r'); await drag(page, [500, 300], [640, 400]) }) >= 2, 'ferramenta e forma soam')
    assert.ok(await count(async () => { await k.press('Enter'); await k.type('abc', { delay: 45 }); await k.press('Escape') }) >= 3, 'digitar soa')
    assert.ok(await count(() => k.press('Control+z')) >= 1); await k.press('Control+y')
    await k.press('Shift+M'); assert.equal(await count(async () => { await k.press('o'); await drag(page, [700, 300], [800, 400]); await k.press('Control+z'); await page.click('.rail .icon-btn >> nth=0') }), 0, 'desligado é silêncio')
    // a barra ficou limpa: malha e encaixe só nas configurações e no teclado
    assert.equal(await page.locator('.bottombar [aria-label="Malha"], .titlebar [aria-label*="noite"]').count(), 0)
    await k.press('Control+,'); await page.click('#aj-quadro'); await page.click('.set button:text-is("Aproxima")'); await page.click('.set button:text-is("Rascunho")'); await page.waitForTimeout(250); await t.shot('ajustes-quadro'); await k.press('Escape'); await page.waitForTimeout(200)
    const zoom = await page.textContent('.zoom'); await page.mouse.move(700, 500); await page.mouse.wheel(0, -240); await page.waitForTimeout(150); assert.notEqual(await page.textContent('.zoom'), zoom, 'a rodinha aproxima')
    assert.deepEqual(t.errors, []); await t.quit()
    // tudo volta igual ao reabrir, com a cena de abertura
    t = await open(dir, '--com-abertura'); ({ page } = t); await page.waitForTimeout(500); await t.shot('abertura'); assert.equal(await page.locator('.splash').count(), 1); await page.waitForSelector('.splash', { state: 'detached' })
    const p = await page.evaluate(() => JSON.parse(localStorage.getItem('prancheta.ajustes'))); assert.deepEqual([p.sound.on, p.sound.events.salvar.sound, p.wheel, p.finish], [false, own, 'zoom', 'rascunho'])
    await page.click('.titlebar [aria-label="Configurações"]'); await page.click('#aj-sobre'); await page.waitForTimeout(200); await t.shot('ajustes-sobre'); await page.click('.set button:text-is("Restaurar")'); assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('prancheta.ajustes')))).wheel, 'mover')
    assert.deepEqual(t.errors, []); await t.quit()
  },
  /** Quem vem da Prancheta encontra tudo no lugar. */
  async heranca(dir) {
    mkdirSync(rootOf(dir), { recursive: true }); const old = join(rootOf(dir), 'Da versão antiga.prancheta')
    writeFileSync(old, JSON.stringify({ app: 'prancheta', version: 2, id: 'antigo-01', pages: [{ name: 'Página 1', elements: [{ type: 'shape', kind: 'rect', x: 0, y: 0, w: 160, h: 80, text: 'Oi' }] }] }))
    const t = await open(dir), { page } = t, k = page.keyboard
    await page.click('.card:has-text("Da versão antiga") .open'); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(400); await k.press('o'); await drag(page, [700, 500], [800, 580]); await saved(t, dir)
    assert.deepEqual(files(dir), [old], 'continua no mesmo arquivo'); assert.equal(JSON.parse(readFileSync(old, 'utf8')).pages[0].elements.length, 2)
    await t.quit(); const u = await open(dir, windows ? old : pathToFileURL(old).href); await u.page.waitForSelector('.docname:has-text("Da versão antiga")'); assert.equal(await u.page.locator('.state').count(), 0, 'abre como board pelo gerenciador de arquivos'); assert.deepEqual(u.errors, []); await u.quit()
  },
  /** Faz o tutorial do começo ao fim, seguindo só o que o cartão pede. */
  async tutorial(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard, step = (n) => page.waitForSelector(`.coach small:text-is("${n} de 9")`, { timeout: 5000 })
    await page.waitForSelector('.invite'); await t.shot('convite'); await page.click('.invite .primary'); await step(1); await page.waitForTimeout(500); await t.shot('tutorial-1')
    await k.press('r'); await drag(page, [420, 260], [580, 340]); await step(2)
    await k.press('Enter'); await k.type('Site'); await k.press('Escape'); await step(3); await page.waitForTimeout(300); await t.shot('tutorial-3')
    await page.mouse.move(604, 300); await page.mouse.click(604, 300); await k.type('API'); await k.press('Escape'); await step(4)
    const ring = await page.locator('.spot').boundingBox(); await page.mouse.move(ring.x + 13, ring.y + 20); await page.waitForTimeout(60); await page.mouse.move(ring.x + 38, ring.y + 20, { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await page.click('.shape-picker [aria-label="Banco de dados"]'); await k.type('Dados'); await k.press('Escape'); await step(5)
    await page.click('.inspector .finish button:has-text("Rascunho")'); await step(6); await page.mouse.move(700, 600); await page.mouse.wheel(0, 200); await step(7); await k.press('Control+z'); await step(8)
    await k.press('Control+k'); await page.waitForSelector('.palette'); await k.press('Escape'); await step(9); await page.waitForTimeout(200); await t.shot('tutorial-9'); await page.click('.titlebar .back'); await page.waitForSelector('.coach.end'); await page.waitForTimeout(250); await t.shot('tutorial-fim')
    await page.click('.coach.end .primary'); assert.equal(await page.locator('.coach').count(), 0); assert.equal(await page.locator('.invite').count(), 0, 'o convite não volta'); assert.ok(files(dir)[0].endsWith('Treino.thinkdraw'))
    // sair no meio e voltar pelo cartão
    await page.click('.titlebar [aria-label="Ajuda"]'); await page.click('.menu button:has-text("Tutorial guiado")'); await step(1); await k.press('Control+h'); await page.waitForSelector('.coach:has-text("continua no board")'); await page.click('.coach .primary'); await step(1); await page.click('[aria-label="Encerrar o tutorial"]'); assert.equal(await page.locator('.coach').count(), 0)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async teclas(dir) {
    let t = await open(dir), { page } = t, k = page.keyboard
    const row = (id) => page.locator(`#tecla-${id}`)
    await newBoard(t)
    // dicas: nome, tecla e explicação, sem a dica do sistema junto
    await page.hover('.rail [data-sinal="link"]'); await page.waitForSelector('.tip:has-text("Conector")'); assert.match(await page.textContent('.tip'), /ConectorA.*Liga duas formas/); assert.equal(await page.getAttribute('.rail [data-sinal="link"]', 'title'), null); await t.shot('dica'); await page.mouse.move(700, 500); await page.waitForSelector('.tip', { state: 'detached' }); assert.equal(await page.getAttribute('.rail [data-sinal="link"]', 'title'), 'Conector')
    assert.match(await page.textContent('.hintbar'), /Clique para selecionar/); await k.press('r'); assert.match(await page.textContent('.hintbar'), /Arraste na folha/); await k.press('Escape')
    await k.press('?'); await page.waitForSelector('.keyboard'); await page.waitForTimeout(250); await t.shot('atalhos')
    // trocar: Retângulo passa de R para Q
    await row('forma-rect').locator('.cap button').first().click(); await k.press('q'); assert.match(await row('forma-rect').textContent(), /Q/)
    // tecla ocupada avisa de quem é; Esc desiste; confirmar tira de lá
    await row('texto').locator('.cap button').first().click(); await k.press('a'); await page.waitForSelector('.bindings [role=alert]:has-text("Conector")'); await t.shot('atalho-ocupado'); await k.press('Escape'); assert.match(await row('texto').textContent(), /T/); assert.ok(await page.locator('.set').count(), 'Esc cancela só a gravação')
    await row('texto').locator('.cap button').first().click(); await k.press('a'); await page.click('.bindings [role=alert] .link'); assert.match(await row('texto').textContent(), /A/); assert.match(await row('seta').textContent(), /Escolher/)
    await row('seta').locator('.add').first().click(); await k.press(' '); await page.waitForSelector('.bindings [role=alert]:has-text("Espaço move")'); await k.press('Control+Shift+J'); assert.match(await row('seta').textContent(), /Ctrl\+Shift\+J/); await k.press('Escape'); await page.waitForTimeout(150)
    // vale no quadro, nas dicas e nos menus
    await k.press('r'); await drag(page, [420, 200], [520, 280]); await k.press('q'); await drag(page, [560, 200], [660, 280]); await k.press('Escape'); const els = (await saved(t, dir))[0].elements; assert.equal(els.length, 1, 'R não desenha mais'); assert.equal(els[0].kind, 'rect')
    await k.press('Control+Shift+J'); assert.equal(await page.getAttribute('.rail [data-sinal="link"]', 'aria-pressed'), 'true'); assert.equal(await page.getAttribute('.rail [data-sinal="link"]', 'data-tecla'), 'Ctrl+Shift+J')
    await t.quit(); t = await open(dir); ({ page } = t); k = page.keyboard; await k.press('?'); await page.waitForSelector('.keyboard'); assert.match(await row('forma-rect').textContent(), /Q/, 'continua ao reabrir')
    await page.click('.set button:has-text("Voltar todos")'); assert.match(await row('forma-rect').textContent(), /R/); assert.match(await row('seta').textContent(), /A/)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async acesso(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard, body = () => page.evaluate(() => getComputedStyle(document.body).fontFamily)
    await newBoard(t, 1); await k.press('Control+,'); await page.click('#aj-acesso'); await page.waitForTimeout(300); await t.shot('acesso')
    for (const [name, family] of [['Atkinson Hyperlegible', 'Atkinson'], ['OpenDyslexic', 'OpenDyslexic'], windows ? ['Segoe UI', 'Segoe'] : ['Fonte do sistema', 'system-ui']]) { await page.click(`.faces-grid button:has-text("${name}")`); assert.match(await body(), new RegExp(family)) }
    await page.selectOption('[aria-label="Outra fonte do computador"]', SYSTEM.family); for (const f of [await body(), await page.evaluate(() => getComputedStyle(document.querySelector('.docname')).fontFamily)]) assert.ok(f.includes(SYSTEM.family))
    await page.click('.faces-grid button:has-text("Atkinson")')
    // daltonismo muda folha, painéis e exportação
    const hue = () => page.evaluate(() => getComputedStyle(document.querySelector('.tones span')).borderColor + getComputedStyle(document.querySelectorAll('.tones span')[6]).borderColor), before = await hue()
    await page.click('.faces-grid button:has-text("Deuteranopia")'); await page.waitForTimeout(150); assert.notEqual(await hue(), before); await t.shot('acesso-cores')
    await page.click('[aria-label="Contraste alto"]'); await page.click('[aria-label="Letras mais espaçadas"]'); await k.press('Escape'); await page.waitForTimeout(250); await k.press('Control+a'); await page.waitForTimeout(150); await t.shot('acesso-folha'); assert.equal(await page.getAttribute('.swatch[title="Névoa"]', 'data-ini'), 'Né')
    const svg = join(dir, 'd.svg'); await t.stub(svg); await t.app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} }); await k.press('Escape'); await k.press('Control+e'); await page.click('.export button:text-is("SVG")'); await page.click('.export .primary'); await page.waitForSelector('dialog', { state: 'detached' }); assert.doesNotMatch(readFileSync(svg, 'utf8'), /#dbe4ef/)
    // tamanho: nada some nem passa por baixo dos botões da janela, em toda escala
    for (const z of ['85%', '130%', '150%']) {
      await k.press('Control+,'); await page.click(`[aria-label="Tamanho da interface"] button:has-text("${z}")`); await page.waitForTimeout(350); if (z === '150%') await t.shot('acesso-150'); await k.press('Escape'); await page.waitForTimeout(250)
      const m = await page.evaluate(() => { const r = navigator.windowControlsOverlay.getTitlebarAreaRect(), b = [...document.querySelectorAll('.titlebar button')].map((x) => x.getBoundingClientRect()); return { over: Math.max(...b.map((x) => x.right)) - r.right, bar: r.height, hang: document.documentElement.scrollWidth - innerWidth } })
      assert.ok(m.over <= 0.5, `${z}: ${JSON.stringify(m)}`); assert.ok(Math.abs(m.bar - 43) < 2, `${z}: barra ${m.bar}`); assert.ok(m.hang <= 0)
      await k.press('o'); await drag(page, [500, 300], [560, 350]); await k.press('Control+z')
    }
    assert.deepEqual(t.errors, []); await t.quit()
  },
  async icones(dir) {
    const bad = `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="alert(1)"><style>@import url(http://x.test/a.css);.a{fill:#ff0000}</style><script>alert(2)</script><image href="http://x.test/p.png"/><foreignObject><b>oi</b></foreignObject><a xlink:href="javascript:alert(3)"><path class="a" d="M2 2h20v20H2z"/></a><path style="fill:url(http://x.test/#g)" d="M4 4h4v4z"/></svg>`
    writeFileSync(join(dir, 'meu-logo.svg'), bad); writeFileSync(join(dir, 'preto.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"><rect width="48" height="24"/></svg>'); writeFileSync(join(dir, 'quebrado.svg'), '<svg')
    const t = await open(dir, '--busca-na-web'), { page } = t, k = page.keyboard
    await newBoard(t); await k.press('i'); await t.shot('icones-vazio')
    await page.setInputFiles('.lib-foot input[type=file]', [join(dir, 'meu-logo.svg'), join(dir, 'preto.svg'), join(dir, 'quebrado.svg')]); await page.waitForSelector('.toast.bad:has-text("quebrado.svg")')
    await page.waitForTimeout(300)
    const lib = JSON.parse(readFileSync(join(rootOf(dir), 'icones.json'), 'utf8')), logo = lib.find((i) => i.name === 'meu logo'), black = lib.find((i) => i.name === 'preto')
    assert.equal(lib.length, 2); assert.doesNotMatch(logo.src, /script|onload|alert|x\.test|foreignObject|<image|<style|class=/i); assert.match(logo.src, /viewBox="0 0 24 24"/)
    assert.match(black.src, /currentColor/); assert.equal(black.w, 48)
    await page.click('.icons button[aria-label="preto"]'); await page.waitForTimeout(150); await k.press('Enter'); await k.type('Bloco'); await k.press('Escape')
    await page.click('.inspector [aria-label="Cor do ícone"] [title="Carmim"]'); await k.press('Escape')
    // um pedaço do desenho vira item da biblioteca
    await k.press('d'); await drag(page, [420, 600], [560, 700]); await page.click('.lib-foot button:has-text("Guardar seleção")'); await page.fill('.ask input', 'Minha decisão'); await page.click('.ask .primary'); await page.waitForSelector('.icons button[aria-label="Minha decisão"]')
    await page.click('.icons button[aria-label="Minha decisão"]')
    let [{ elements: e }] = await saved(t, dir)
    assert.deepEqual(e.map((x) => x.type), ['icon', 'shape', 'shape']); assert.equal(e[0].text, 'Bloco'); assert.equal(e[0].stroke, 'carmim')
    // busca na web (usa a internet)
    await page.click('.lib-mode button:nth-child(2)'); await page.fill('.library .find input', 'postgres'); await page.waitForSelector('.icons button', { timeout: 15000 }); await page.waitForTimeout(1200); await page.hover('.icons button:nth-child(2)'); await t.shot('icones-web')
    await page.click('.icons button:nth-child(1)'); await page.waitForSelector('.icons button[data-have=true]', { timeout: 15000 }); await page.waitForTimeout(400)
    ;[{ elements: e }] = await saved(t, dir); assert.equal(e.length, 4); assert.ok(e[3].credit.license); await page.click('.lib-mode button:nth-child(1)'); await page.waitForTimeout(200); await t.shot('icones')
    const svg = join(dir, 's.svg'); await t.stub(svg); await t.app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} }); await k.press('Escape'); await k.press('Control+e'); await page.click('.export button:text-is("SVG")'); await page.click('.export .primary'); await page.waitForSelector('dialog', { state: 'detached' })
    assert.match(readFileSync(svg, 'utf8'), /<image href="data:image\/svg/)
    assert.deepEqual(t.errors, []); await t.quit()
  },
  /** Percorre o app inteiro em inglês atrás de qualquer texto que tenha ficado em português. */
  async ingles(dir) {
    const { EN } = await import('../src/i18n/en.ts'), en = new Set(Object.values(EN)), pt = Object.keys(EN).filter((k) => k.length > 2 && !en.has(k)), back = [...en].filter((v) => v.length > 2 && !Object.hasOwn(EN, v))
    let t = await open(dir, '--lang=en-US'), { page } = t, k = page.keyboard
    const look = async (where, words = pt, accents = true) => {
      const left = await page.evaluate(([words, accents]) => {
        const known = new Set(words), plain = (s) => (s ?? '').replace(/\s+/g, ' ').trim(), out = []
        for (const el of document.querySelectorAll('body *')) {
          if (el.closest('.leaving, [lang="pt-BR"], script, style')) continue
          const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => plain(n.data)), attrs = ['title', 'aria-label', 'placeholder', 'alt', 'data-sobre', 'label'].map((a) => plain(el.getAttribute(a)))
          for (const s of [...own, ...attrs]) if (s.length > 1 && s !== 'Português' && (known.has(s) || (accents && /[ãõçáéíóúâêôà]/i.test(s)))) out.push(s)
        }
        return [...new Set(out)]
      }, [words, accents])
      assert.deepEqual(left, [], `no idioma errado: ${where}`)
    }
    const esc = async () => { await k.press('Escape'); await page.waitForTimeout(150) }
    assert.equal(await page.getAttribute('html', 'lang'), 'en', 'segue o idioma do sistema'); await look('início vazio')
    await page.click('.side .new'); await page.waitForSelector('.new-board'); await look('novo board'); await page.fill('.new-board input', 'System'); await page.click('.new-board .templates button:nth-child(2)'); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500); await look('board'); await t.shot('en-arquitetura')
    await k.press('Control+a'); await page.waitForSelector('.inspector'); await look('aparência'); await page.click('.font-more'); await page.waitForSelector('.font-list h2:has-text("On this computer")'); assert.ok(await page.locator('.font-list h2:text-is("From ThinkDraw")').count()); await page.click('.fonts [aria-label="Close fonts"]')
    await page.mouse.click(720, 640, { button: 'right' }); await page.waitForSelector('.menu'); await look('menu do quadro'); await esc()
    await k.press('c'); await page.waitForSelector('.layers'); await page.click('.lib-foot button'); await look('camadas'); assert.ok(await page.locator('.layer:has-text("Layer 2")').count()); await k.press('Control+z')
    await k.press('i'); await page.waitForSelector('.lib-mode'); await look('ícones'); await page.click('.lib-mode button:nth-child(2)'); await look('ícones da web'); await k.press('Escape'); await page.mouse.click(720, 700); await k.press('s')
    for (const [tool, key] of [['forma', 'r'], ['conector', 'a'], ['linha', 'l'], ['lápis', 'p'], ['texto', 't'], ['borracha', 'e'], ['mover', 'h']]) { await k.press(key); await page.waitForTimeout(60); await look(tool) }
    await k.press('v')
    for (const [name, key] of [['busca', 'Control+k'], ['por texto', 'Control+m'], ['exportar', 'Control+e'], ['portal', 'Shift+B']]) { await k.press(key); await page.waitForSelector('dialog'); await page.waitForTimeout(200); await look(name); await esc() }
    await k.press('F1'); for (const n of [1, 2, 3]) { await page.click(`.help [role=tab]:nth-child(${n})`); await page.waitForTimeout(80); await look(`ajuda ${n}`) }; await esc()
    await k.press('Control+,'); for (const tab of ['aparencia', 'acesso', 'quadro', 'sons', 'atalhos', 'boards', 'sobre']) { await page.click(`#aj-${tab}`); await page.waitForTimeout(150); await look(`configurações: ${tab}`); if (tab === 'atalhos') await t.shot('en-atalhos') }; await esc()
    // mais boards, para a tela inicial e o mapa
    for (const [n, name] of [[4, 'Database'], [5, 'Ideas']]) { await k.press('Control+h'); await page.waitForSelector('.side .new'); await page.waitForTimeout(450); await page.click('.side .new'); await page.waitForSelector('.new-board'); await page.fill('.new-board input', name); await page.click(`.new-board .templates button:nth-child(${n})`); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500) }
    await k.press('Shift+B'); await page.click('.pick-list button:has-text("Database")'); await page.waitForTimeout(900); await k.press('Escape'); await page.click('.ties-box .soft'); await look('conexões'); await esc()
    await k.press('Control+h'); await page.waitForSelector('.card'); await page.click('.invite .soft'); await page.click('.card:has-text("System")', { button: 'right' }); await look('menu do cartão'); await page.click('.menu button:has-text("Connect to")'); await page.click('.pick-list button:has-text("Ideas")'); await page.waitForTimeout(400); await look('início')
    await page.click('.side button:has-text("Map")'); await page.waitForTimeout(500); await page.click('.edge-label'); await look('mapa'); await page.click('.menu button:first-child'); await page.fill('.ask input', 'comes from'); await page.click('.ask .primary'); await page.waitForSelector('.toast', { state: 'detached' }); await page.waitForTimeout(300); await t.shot('en-mapa')
    await page.click('.side button:has-text("All")'); await page.click('.card:has-text("System") .fav'); await k.press('Shift+D'); await page.waitForTimeout(900); await t.shot('en-home'); await k.press('Shift+D'); await page.waitForTimeout(700)
    // as janelas do sistema também mudam
    const asked = await t.app.evaluate(async ({ dialog }) => { globalThis.__p = null; dialog.showOpenDialog = async (_w, o) => { globalThis.__p = o.filters?.[0].name; return { canceled: true, filePaths: [] } }; return true }); assert.ok(asked)
    await k.press('Control+o'); await page.waitForTimeout(200); assert.equal(await t.app.evaluate(() => globalThis.__p), 'ThinkDraw board')
    // trocar no meio do uso: na hora, com a janela aberta e o desenho no lugar
    await page.click('.card:has-text("System") .open'); await page.waitForSelector('.stage canvas'); await page.waitForTimeout(500); const pages = async () => JSON.stringify(JSON.parse(readFileSync(files(dir).find((f) => /System/.test(f)), 'utf8')).pages); await k.press('Control+s'); await page.waitForSelector('.toast:has-text("Saved")'); const before = await pages()
    await k.press('Control+,'); await page.click('#aj-aparencia'); await page.click('[aria-label="Language"] button:has-text("Português")'); await page.waitForSelector('dialog[aria-label="Configurações"]'); assert.equal(await page.locator('dialog:not(.leaving)').count(), 1); assert.equal(await page.textContent('.rail [data-sinal="link"] small'), 'Conector'); await page.waitForTimeout(300); await t.shot('idioma')
    // o caminho de volta também não pode deixar inglês para trás
    const other = back.filter((w) => !['System', 'Database', 'Ideas', 'English'].includes(w)); await look('de volta: aparência', other, false); await page.click('#aj-atalhos'); await page.waitForTimeout(150); await look('de volta: atalhos', other, false); await esc(); await k.press('Control+k'); await page.fill('.palette input', 'banco'); await page.waitForSelector('.palette li:has-text("Banco de dados")'); await look('de volta: busca', other, false); await esc()
    assert.equal(await page.getAttribute('html', 'lang'), 'pt-BR'); await save(t); assert.equal(await pages(), before, 'o desenho não muda'); assert.equal(await page.locator('.splash').count(), 0, 'a abertura não se repete')
    assert.deepEqual(t.errors, []); await t.quit()
    // a escolha vale mais que o idioma do computador, e o botão da tela inicial volta
    t = await open(dir, '--lang=en-US'); ({ page } = t); assert.match(await page.textContent('.side .new'), /Novo board/); await page.click('.titlebar .lang'); await page.waitForSelector('.side .new:has-text("New board")'); assert.deepEqual(t.errors, []); await t.quit()
  },
  async desempenho(dir) {
    const t = await open(dir), { page } = t
    const file = join(dir, 'grande.prancheta')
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
    await page.keyboard.press('Control+a'); await page.mouse.move(700, 420); await page.mouse.down()
    console.log('  arrastar tudo em 100%:', await measure(wiggle)); await page.mouse.up()
    assert.deepEqual(t.errors, []); await t.quit()
  },
}

const names = only.length ? only : Object.keys(flows).filter((n) => n !== 'desempenho')
/** Cada roteiro abre um app inteiro: roda junto só o que a máquina aguenta. */
const queue = [...names], results = []
const run = async (name) => {
  const dir = mkdtempSync(join(tmpdir(), 'prancheta-'))
  // Numa máquina remota, saber quem começou é o que mostra onde travou.
  if (process.env.CI) console.log('...   ', name)
  try { await Promise.race([flows[name](dir), new Promise((_, no) => setTimeout(() => no(new Error('demorou demais')), 60000 * SLOW).unref())]); console.log('ok   ', name); return true }
  catch (e) { console.log('FALHA', name, '\n', e.stack?.split('\n').slice(0, 12).join('\n')); return false }
  finally { closeAll(dir); try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* o sistema ainda segura a pasta */ } }
}
await Promise.all(Array.from({ length: Number(process.env.E2E_JOBS ?? Math.max(2, availableParallelism() - 1)) }, async () => { while (queue.length) results.push(await run(queue.shift())) }))
process.exit(results.every(Boolean) ? 0 : 1)
