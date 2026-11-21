import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The web app is served by the server of Octo from its root, as static files.
export default defineConfig({
  root: 'src',
  publicDir: '../public',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
})
