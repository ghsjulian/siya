import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Electron loads the production build from file://, so assets must use relative paths.
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5000,
    strictPort: true
  }
})
