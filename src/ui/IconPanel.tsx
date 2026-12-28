import { Globe, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { IconHit, IconPage, LibItem } from '../../electron/api'
import { attempt, loadIcons, message } from '../boards'
import { bridge } from '../bridge'
import { paint } from '../core/palette'
import { iconUri } from '../core/svg'
import { plain } from '../core/text'
import { deleteIcon, groupIcon, importFiles, importWeb, needsCredit, place, renameIcon, webUrl } from '../icons'
import { act } from '../actions'
import { useApp } from '../state/store'
import type { MenuState } from './parts'
import { rich } from './rich'
import { tr } from '../i18n'

export const ICON_DRAG = 'application/x-prancheta-icone', WEB_DRAG = 'application/x-prancheta-web'

export function IconPanel({ openMenu }: { openMenu: (m: MenuState) => void }) {
  const [web, setWeb] = useState(false), [q, setQ] = useState('')
  return (
    <>
      <div className="choice lib-mode" role="group" aria-label={tr('Onde buscar')}>
        <button type="button" aria-pressed={!web} onClick={() => setWeb(false)}>{tr('Meus')}</button>
        <button type="button" aria-pressed={web} onClick={() => setWeb(true)}>{tr('Web')}</button>
      </div>
      <label className="find"><Search size={15} /><input type="search" autoFocus={web} key={String(web)} placeholder={web ? tr('Em inglês: database, cloud') : tr('Buscar nos meus ícones')} aria-label={tr('Buscar ícone')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {web ? <Web q={q} /> : <Mine q={q} toWeb={() => setWeb(true)} openMenu={openMenu} />}
    </>
  )
}

function Mine({ q, toWeb, openMenu }: { q: string; toWeb: () => void; openMenu: (m: MenuState) => void }) {
  const loaded = useApp((s) => s.icons), icons = loaded ?? [], theme = useApp((s) => s.theme), some = useApp((s) => s.selection.length > 0), file = useRef<HTMLInputElement>(null)
  const found = icons.filter((i) => plain(`${i.name} ${i.group}`).includes(plain(q.trim()))), groups = [...new Set(found.map((i) => i.group))].sort((a, b) => (a ? (b ? a.localeCompare(b, 'pt-BR') : 1) : -1))
  const menu = (e: React.MouseEvent, i: LibItem) => {
    e.preventDefault()
    openMenu({ x: e.clientX, y: e.clientY, items: [], extra: [{ nome: tr('Usar no desenho'), run: () => place(i) }, null, { nome: tr('Renomear…'), run: () => renameIcon(i) }, { nome: tr('Mudar de grupo…'), run: () => groupIcon(i) }, null, { nome: tr('Tirar da biblioteca'), run: () => deleteIcon(i) }] })
  }
  return (
    <>
      <div className="lib-list" onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation() } }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void importFiles([...e.dataTransfer.files]) } }}>
        {groups.map((g) => (
          <section key={g}>{(g || groups.length > 1) && <h2>{g || tr('Sem grupo')}</h2>}<div className="icons">
            {found.filter((i) => i.group === g).map((i) => (
              <button key={i.id} type="button" draggable title={i.credit ? `${i.name}\n${i.credit.set} (${i.credit.license})` : i.name} aria-label={i.name} onClick={() => place(i)} onContextMenu={(e) => menu(e, i)} onDragStart={(e) => { e.dataTransfer.setData(ICON_DRAG, i.id); e.dataTransfer.effectAllowed = 'copy' }}>
                <img src={iconUri(i.src, paint('tinta', theme))} alt="" draggable={false} />
              </button>
            ))}
          </div></section>
        ))}
        {!loaded && <p className="hint">{tr('Não foi possível ler sua biblioteca de ícones.')} <button type="button" className="link" onClick={() => void attempt(loadIcons)}>{tr('Tentar de novo')}</button></p>}
        {loaded && !found.length && (icons.length ? <p className="hint">{tr('Nenhum ícone com esse nome.')} <button type="button" className="link" onClick={toWeb}>{tr('Buscar na web')}</button></p>
          : <p className="hint">{rich(tr('Sua biblioteca está vazia. Arraste arquivos SVG ou PNG para cá, ((web)) ou guarde um pedaço do seu desenho.'), { web: <button type="button" className="link" onClick={toWeb}>{tr('busque na web')}</button> })}</p>)}
      </div>
      <div className="lib-foot">
        <input ref={file} type="file" hidden multiple accept=".svg,.png,.jpg,.jpeg,.webp,.gif" onChange={(e) => { void importFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
        <button type="button" className="soft" onClick={() => file.current!.click()}>{tr('Importar')}</button>
        <button type="button" className="soft" disabled={!some} title={tr('Guarda os elementos selecionados para usar de novo')} onClick={act['guardar-selecao'].run}>{tr('Guardar seleção')}</button>
      </div>
    </>
  )
}

/** Última busca, para voltar ao painel sem consultar a rede de novo. */
let last: { q: string; page: IconPage } | null = null

function Web({ q }: { q: string }) {
  const query = q.trim(), theme = useApp((s) => s.theme), icons = useApp((s) => s.icons) ?? []
  const [page, setPage] = useState<IconPage | null>(last?.q === query ? last.page : null), [state, setState] = useState<'ok' | 'busca' | string>('ok'), [about, setAbout] = useState<IconHit | null>(null)
  const have = new Set(icons.map((i) => i.credit?.url))
  useEffect(() => {
    if (query.length < 2) { setPage(null); setState('ok'); return }
    if (last?.q === query) { setPage(last.page); setState('ok'); return }
    let on = true
    setState('busca')
    const t = setTimeout(async () => {
      try { const p = await bridge.iconSearch(query, 0); last = { q: query, page: p }; if (on) { setPage(p); setState('ok') } } catch (e) { if (on) setState(message(e)) }
    }, 450)
    return () => { on = false; clearTimeout(t) }
  }, [query])
  const more = async () => {
    if (!page?.next) return
    setState('busca')
    try {
      const n = await bridge.iconSearch(query, page.next), seen = new Set(page.hits.map((h) => h.id)), all = { ...n, hits: [...page.hits, ...n.hits.filter((h) => !seen.has(h.id))] }
      last = { q: query, page: all }
      setPage(all); setState('ok')
    } catch (e) { setState(message(e)) }
  }
  const use = async (h: IconHit) => { const i = await importWeb(h); if (i) place(i) }
  const ink = encodeURIComponent(paint('tinta', theme))
  return (
    <>
      <div className="lib-list" aria-busy={state === 'busca'}>
        {page && <div className="icons">
          {page.hits.map((h) => (
            <button key={h.id} type="button" draggable data-have={have.has(webUrl(h.id))} aria-label={`${h.name}, ${h.credit.set}`} onClick={() => void use(h)} onPointerEnter={() => setAbout(h)} onFocus={() => setAbout(h)} onDragStart={(e) => { e.dataTransfer.setData(WEB_DRAG, JSON.stringify(h)); e.dataTransfer.effectAllowed = 'copy' }}>
              <img src={`https://api.iconify.design/${h.id.replace(':', '/')}.svg${h.palette ? '' : `?color=${ink}`}`} alt="" loading="lazy" draggable={false} />
            </button>
          ))}
        </div>}
        {state === 'busca' && <p className="hint pulse">{tr('Buscando…')}</p>}
        {state !== 'ok' && state !== 'busca' && <p className="hint problem">{state}</p>}
        {state === 'ok' && page && !page.hits.length && <p className="hint">{tr('Nada encontrado para “{q}”. Tente a palavra em inglês.', { q: query })}</p>}
        {state === 'ok' && page?.next && <button type="button" className="soft wide" onClick={() => void more()}>{tr('Mostrar mais')}</button>}
        {query.length < 2 && <p className="hint">{tr('Mais de 600 mil ícones abertos. Um clique guarda na sua biblioteca e põe no desenho.')}</p>}
      </div>
      <div className="lib-foot about">
        {about ? <p><strong>{about.name}</strong>{tr('{conjunto}, de {autor}', { conjunto: about.credit.set, autor: about.credit.author })}. {about.credit.license}{needsCredit(about.credit.license) && <em> {tr('Pede crédito ao autor.')}</em>}</p>
          : <p><Globe size={13} /> {tr('A busca usa o serviço aberto Iconify. Só o que você digita aqui sai do computador.')}</p>}
      </div>
    </>
  )
}
