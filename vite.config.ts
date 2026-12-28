import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  root: '.',
  base: './',
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  build: { outDir: 'dist/web', emptyOutDir: true, chunkSizeWarningLimit: 1500, assetsInlineLimit: 0,
    // A licença da Titan Stele não deixa renomear o arquivo: ele sai com o nome original.
    rolldownOptions: { output: { assetFileNames: (a) => (a.names.some((n) => n.startsWith('TitanStele')) ? 'assets/[name][extname]' : 'assets/[name]-[hash][extname]') } } },
})
