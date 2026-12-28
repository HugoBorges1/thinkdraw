// Reúne os avisos de licença das bibliotecas que vão dentro do app.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const roots = JSON.parse(readFileSync('package.json', 'utf8')).bundled
const seen = new Map()
function visit(name, from) {
  const nested = join(from, 'node_modules', name), dir = existsSync(nested) ? nested : join('node_modules', name)
  if (seen.has(dir)) return
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f))
  seen.set(dir, `${p.name} ${p.version} (${p.license})\n\n${file ? readFileSync(join(dir, file), 'utf8').trim() : 'Texto da licença em ' + (p.homepage ?? p.name)}`)
  for (const d of Object.keys(p.dependencies ?? {})) visit(d, dir)
}
roots.forEach((r) => visit(r, '.'))
seen.set('bitsumishi', `Bitsumishi, fonte de Levi (2001)\nUso gratuito em projetos NÃO COMERCIAIS. Não faz parte da licença MIT do ThinkDraw.\n\n${readFileSync('src/assets/bitsumishi/readme.txt', 'latin1').trim()}`)
const titan = 'src/assets/titan-stele'
if (readdirSync(titan).some((f) => f.endsWith('.otf'))) seen.set('titan-stele', `Titan Stele, fonte da interface\nNão faz parte da licença MIT do ThinkDraw.\n\n${readFileSync(`${titan}/license.txt`, 'utf8').trim()}`)
else console.warn('AVISO: sem a Titan Stele, a interface vai sair em Barlow. Veja src/assets/titan-stele/LEIA-ME.md')
mkdirSync('dist', { recursive: true })
writeFileSync('dist/LICENCAS-DE-TERCEIROS.txt', `O ThinkDraw usa as bibliotecas e fontes abaixo.\n\n${[...seen.values()].join(`\n\n${'-'.repeat(70)}\n\n`)}\n`)
console.log(`${seen.size} licenças reunidas`)
