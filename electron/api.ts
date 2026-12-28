/** Contrato entre a interface e o processo principal. */
export interface OpenedFile { path: string; name: string; text: string; /** Id, se o arquivo for da pasta de boards. */ board: string | null }
interface ClipData { elements?: string; image?: string; text?: string }

/** Resumo de um board guardado na pasta de boards. */
export interface BoardInfo {
  id: string
  name: string
  /** Nome do arquivo, com a extensão. */
  file: string
  /** Coleção: nome da subpasta, ou vazio na raiz. */
  folder: string
  created: number
  modified: number
  pages: number
  items: number
  /** Textos do desenho, para a busca. */
  text: string
  /** Ids dos boards citados por portais e atalhos dentro do desenho, sem repetir. */
  links: string[]
}
/** Conexão feita à mão entre dois boards, no mapa. */
export interface Relation { id: string; a: string; b: string; text: string }
export interface LibraryMeta { favorites: string[]; positions: Record<string, { x: number; y: number }>; relations: Relation[] }
export interface LibraryState { root: string; boards: BoardInfo[]; folders: string[]; meta: LibraryMeta }

/** De onde veio um ícone e o que a licença dele pede. */
export interface Credit { set: string; author: string; license: string; url: string }
/** Item da biblioteca pessoal: um ícone (SVG ou imagem) ou um desenho reutilizável. */
export interface LibItem {
  id: string
  name: string
  /** Grupo dado pelo usuário; vazio quando não tem. */
  group: string
  kind: 'icon' | 'drawing'
  /** Texto SVG (começa com `<svg`) ou `data:image/...;base64,`. Nos desenhos, é a miniatura. */
  src: string
  w: number
  h: number
  /** JSON dos elementos, só nos desenhos. */
  elements?: string
  credit?: Credit
}

/** Fonte que o usuário trouxe para o ThinkDraw. Fica junto dos boards, na pasta `.fontes`. */
export interface AddedFont { file: string; ps: string; family: string; style: string; embeddable: boolean }

export interface IconHit { id: string; name: string; credit: Credit; palette: boolean }
export interface IconPage { hits: IconHit[]; total: number; next: number | null }

export interface Api {
  startup(): Promise<{ draft: { path: string | null; text: string } | null; file: OpenedFile | null }>
  open(): Promise<OpenedFile | null>
  openRecent(path: string): Promise<OpenedFile>
  recents(): Promise<{ path: string; name: string }[]>
  save(path: string | null, name: string, text: string): Promise<{ path: string; name: string } | null>
  exportFile(name: string, ext: 'png' | 'svg', data: Uint8Array | string): Promise<string | null>
  exportPdf(name: string, svg: string, w: number, h: number): Promise<string | null>
  reveal(path: string): Promise<void>
  confirmDiscard(name: string): Promise<'save' | 'discard' | 'cancel'>
  copy(data: { elements: string; text: string }): Promise<void>
  copyPng(data: Uint8Array): Promise<void>
  paste(): Promise<ClipData>
  draft(data: { path: string | null; text: string } | null): Promise<void>

  library(): Promise<LibraryState>
  boardRead(id: string): Promise<{ info: BoardInfo; text: string }>
  /** Cria ou atualiza. O nome pode voltar diferente se já existir outro igual na coleção. */
  boardSave(b: { id: string; name: string; folder: string; text: string }): Promise<BoardInfo>
  boardRename(id: string, name: string): Promise<BoardInfo>
  boardMove(id: string, folder: string): Promise<BoardInfo>
  boardDuplicate(id: string): Promise<BoardInfo>
  boardTrash(id: string): Promise<void>
  folderCreate(name: string): Promise<string>
  folderRename(from: string, to: string): Promise<string>
  /** Os boards da coleção voltam para a raiz; a pasta só é apagada se ficar vazia. */
  folderRemove(name: string): Promise<void>
  metaSave(meta: LibraryMeta): Promise<void>
  thumbSave(id: string, theme: 'perola' | 'noite', png: Uint8Array): Promise<void>
  /** Quando cada miniatura foi gerada, por id. */
  thumbs(): Promise<Record<string, number>>
  chooseRoot(): Promise<LibraryState | null>
  openRoot(): Promise<void>

  fonts(): Promise<AddedFont[]>
  fontAdd(name: string, data: Uint8Array): Promise<AddedFont>
  fontRemove(file: string): Promise<void>

  icons(): Promise<LibItem[]>
  iconsSave(items: LibItem[]): Promise<void>
  iconSearch(query: string, start: number): Promise<IconPage>
  /** Texto SVG de um ícone da web, ainda não sanitizado. */
  iconFetch(id: string): Promise<string>

  status(s: { title: string; dirty: boolean; auto: boolean; theme: 'perola' | 'noite'; zoom: number; lang: 'pt' | 'en' }): void
  closeNow(): void
  onOpenFile(fn: (f: OpenedFile) => void): void
  onSaveAndClose(fn: () => void): void
}
