import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from './api'

const call = (name: string) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args)
const names = ['startup', 'open', 'openRecent', 'recents', 'save', 'exportFile', 'exportPdf', 'reveal', 'confirmDiscard', 'copy', 'copyPng', 'paste', 'draft',
  'library', 'boardRead', 'boardSave', 'boardRename', 'boardMove', 'boardDuplicate', 'boardTrash', 'folderCreate', 'folderRename', 'folderRemove', 'metaSave', 'thumbSave', 'thumbs', 'chooseRoot', 'openRoot',
  'fonts', 'fontAdd', 'fontRemove', 'icons', 'iconsSave', 'iconSearch', 'iconFetch'] as const
const api = {
  ...Object.fromEntries(names.map((n) => [n, call(n)])),
  status: (s: unknown) => ipcRenderer.send('status', s),
  closeNow: () => ipcRenderer.send('closeNow'),
  onOpenFile: (fn: (f: unknown) => void) => { ipcRenderer.on('openFile', (_, f) => fn(f)) },
  onSaveAndClose: (fn: () => void) => { ipcRenderer.on('saveAndClose', () => fn()) },
} as unknown as Api

contextBridge.exposeInMainWorld('prancheta', api)
