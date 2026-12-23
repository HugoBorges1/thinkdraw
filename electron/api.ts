/** Contrato entre a interface e o processo principal. */
export interface OpenedFile { path: string; name: string; text: string }
export interface ClipData { elements?: string; image?: string; text?: string }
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
  status(s: { title: string; dirty: boolean; theme: 'papel' | 'planta' }): void
  closeNow(): void
  onOpenFile(fn: (f: OpenedFile) => void): void
  onSaveAndClose(fn: () => void): void
}
