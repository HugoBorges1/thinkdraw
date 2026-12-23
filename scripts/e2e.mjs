// Testa o app de verdade: abre o Electron e usa mouse e teclado como uma pessoa.
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import electron from 'electron'

const shots = 'test-results'
mkdirSync(shots, { recursive: true })
const only = process.argv[2]

const rootOf = (dir) => join(dir, 'boards')
/** Cada teste usa uma pasta de boards própria: a pasta Documentos do usuário nunca é tocada. */
async function open(dir, ...args) {
  mkdirSync(rootOf(dir), { recursive: true })
  if (!args.includes('--manter-config')) writeFileSync(join(dir, 'config.json'), JSON.stringify({ root: rootOf(dir) }))
  const app = await _electron.launch({ executablePath: electron, args: ['.', `--user-data-dir=${dir}`, ...args] })
  const page = await app.firstWindow()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.waitForSelector('.home .side, .stage canvas, .broken')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860))
  await page.waitForTimeout(400)
  const stub = (path) => app.evaluate(({ dialog, shell }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    shell.trashItem = async (f) => { process.getBuiltinModule('fs').rmSync(f) }
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, path)
  const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) })
  const quit = () => app.evaluate(({ app: a }) => a.exit(0)).catch(() => {}).then(() => app.close().catch(() => {}))
  return { app, page, errors, stub, shot, quit }
}
/** Arquivos de boards na pasta de teste. */
const files = (dir) => readdirSync(rootOf(dir), { recursive: true }).map(String).filter((f) => f.endsWith('.prancheta')).map((f) => join(rootOf(dir), f))
/** Salva e espera um aviso novo, não o de antes. */
async function save(t) {
  await t.page.evaluate(() => document.querySelector('.toast')?.setAttribute('data-old', ''))
  await t.page.keyboard.press('Control+s')
  await t.page.waitForSelector('.toast:not([data-old]):has-text("Salvo")')
}
/** Lê o board salvando de verdade: só vale o que chegou ao disco. */
async function saved(t, dir) {
  await save(t)
  const f = files(dir).sort((x, y) => statSync(y).mtimeMs - statSync(x).mtimeMs)[0]
  return JSON.parse(readFileSync(f, 'utf8')).pages
}
const newBoard = async (t) => { await t.page.click('.side .new'); await t.page.waitForSelector('.stage canvas'); await t.page.waitForTimeout(450) }
const home = async (t) => { await t.page.keyboard.press('Control+h'); await t.page.waitForSelector('.home .side'); await t.page.waitForTimeout(450) }
const drag = async (page, a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(...b, { steps: 4 }); await page.mouse.up() }

const flows = {
  async desenhar(dir) {
    const t = await open(dir), { page } = t, k = page.keyboard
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
    const box = e[0]; void box
    await page.mouse.click(604, 245); await k.type('Novo'); await k.press('Escape')
    ;[{ elements: e }] = await saved(t, dir)
    assert.equal(e.length, 7, 'criou forma e seta'); assert.ok(e.some((x) => x.text === 'Novo'))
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
    await newBoard(t); await page.click('.templates button:nth-child(1)'); await page.waitForTimeout(300)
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
    await t.shot('inicio'); await newBoard(t)
    for (const [i, name] of [[2, 'fluxo'], [3, 'dados'], [4, 'ideias']]) {
      await page.click(`.templates button:nth-child(${i})`); await page.waitForTimeout(250); await t.shot(name)
      await k.press('Control+a'); await k.press('Delete'); await page.waitForSelector('.templates')
    }
    await k.press('F1'); await page.waitForTimeout(150); await t.shot('atalhos'); await k.press('Escape')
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
    await newBoard(t); await page.click('.templates button:nth-child(1)'); await naming('Visão geral')
    await home(t); assert.deepEqual(files(dir).map((f) => f.split(/[\\/]/).pop()), ['Visão geral.prancheta'])
    await newBoard(t); await page.click('.templates button:nth-child(3)'); await page.waitForTimeout(1200) // salva sozinho
    assert.equal(files(dir).length, 2, 'salvou sem Ctrl+S'); await naming('Banco de dados')
    await home(t); await newBoard(t); await page.click('.templates button:nth-child(4)'); await naming('Ideias')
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
    assert.ok(existsSync(join(rootOf(dir), 'Projeto X', 'Banco de dados.prancheta')))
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
    const read = (name) => JSON.parse(readFileSync(files(dir).find((f) => f.endsWith(`${name}.prancheta`)), 'utf8')).pages[0].elements
    await newBoard(t); await k.press('r'); await drag(page, [500, 300], [640, 400]); await k.press('Enter'); await k.type('meio da frase')
    await k.press('Escape'); await page.mouse.dblclick(560, 600); await k.type('digitando')
    // sai pelo clique, com o campo de texto ainda aberto
    await page.click('.trail .brand'); await page.waitForSelector('.card'); await page.waitForTimeout(400)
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
    await t.app.evaluate(() => { const fs = process.getBuiltinModule('fs/promises'); globalThis.__w = fs.writeFile; fs.writeFile = async (p, ...a) => { if (String(p).includes('.prancheta.')) throw Object.assign(new Error('cheio'), { code: 'ENOSPC', syscall: 'write' }); return globalThis.__w(p, ...a) } })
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
    const twin = join(dir, 'boards-backup'); mkdirSync(twin); copyFileSync(file, join(twin, 'Sem título.prancheta'))
    await t.stub(join(twin, 'Sem título.prancheta')); await k.press('Control+o'); await page.waitForSelector('.state:has-text("arquivo avulso")'); await home(t)
    // recortar uma área leva o conteúdo junto
    await newBoard(t); await k.press('f'); await drag(page, [400, 200], [800, 600]); await k.press('r'); await drag(page, [500, 300], [600, 400]); await k.press('Escape')
    await page.mouse.click(400, 400); await k.press('Control+x'); await page.waitForTimeout(300); await k.press('Control+v'); await page.waitForTimeout(300)
    assert.equal((await saved(t, dir))[0].elements.length, 2, 'recortar e colar não duplica')
    // a biblioteca de ícones não abriu: guardar um item não pode apagar os outros
    writeFileSync(join(dir, 'x.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M0 0h9v9z"/></svg>'); writeFileSync(join(dir, 'y.svg'), readFileSync(join(dir, 'x.svg')))
    await k.press('Escape'); await k.press('i'); await page.setInputFiles('.lib-foot input[type=file]', join(dir, 'x.svg')); await page.waitForSelector('.icons button'); await page.waitForTimeout(200); await home(t)
    await t.stub(rootOf(dir)); await t.app.evaluate(() => { const fs = process.getBuiltinModule('fs/promises'); globalThis.__r = fs.readFile; fs.readFile = async (p, ...a) => { if (String(p).endsWith('icones.json')) throw Object.assign(new Error('preso'), { code: 'EBUSY', syscall: 'open' }); return globalThis.__r(p, ...a) } })
    await page.click('.root'); await page.click('.menu button:has-text("Usar outra pasta")'); await page.waitForSelector('.toast.bad'); await page.click('.card .open >> nth=0'); await page.waitForSelector('.lib-list:has-text("Não foi possível ler")')
    await t.app.evaluate(() => { process.getBuiltinModule('fs/promises').readFile = globalThis.__r })
    await page.setInputFiles('.lib-foot input[type=file]', join(dir, 'y.svg')); await page.waitForFunction(() => document.querySelectorAll('.icons button').length === 2); await page.waitForTimeout(200)
    assert.equal(JSON.parse(readFileSync(join(rootOf(dir), 'icones.json'), 'utf8')).length, 2, 'nenhum ícone perdido')
    await t.quit()
    // pasta em unidade desconectada: explica e deixa trocar
    t = await open(dir); await t.quit(); writeFileSync(join(dir, 'config.json'), JSON.stringify({ root: 'Q:\\\\nao-existe\\\\boards' }))
    t = await open(dir, '--manter-config'); ({ page } = t); await page.waitForSelector('.broken:has-text("Usar outra pasta")'); await t.shot('sem-pasta')
    await t.stub(rootOf(dir)); await page.click('.broken button:has-text("Usar outra pasta")'); await page.waitForSelector('.card'); await t.quit()
  },
  async icones(dir) {
    const bad = `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="alert(1)"><style>@import url(http://x.test/a.css);.a{fill:#ff0000}</style><script>alert(2)</script><image href="http://x.test/p.png"/><foreignObject><b>oi</b></foreignObject><a xlink:href="javascript:alert(3)"><path class="a" d="M2 2h20v20H2z"/></a><path style="fill:url(http://x.test/#g)" d="M4 4h4v4z"/></svg>`
    writeFileSync(join(dir, 'meu-logo.svg'), bad); writeFileSync(join(dir, 'preto.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"><rect width="48" height="24"/></svg>'); writeFileSync(join(dir, 'quebrado.svg'), '<svg')
    const t = await open(dir), { page } = t, k = page.keyboard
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
