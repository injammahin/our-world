import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:single` -> one self-contained HTML file (font inlined)
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  // its own port, so it never collides with other projects on 5173
  // host: phones on the same Wi-Fi can open it too; /live is the multiplayer server (npm run live)
  server: { port: 5199, strictPort: true, open: '/', host: true, proxy: { '/live': { target: 'ws://localhost:5200', ws: true } } },
  build: { assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096 },
}))
