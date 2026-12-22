import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:single` -> one self-contained HTML file (font inlined)
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  // its own port, so it never collides with other projects on 5173
  server: { port: 5199, strictPort: true, open: '/' },
  build: { assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096 },
}))
