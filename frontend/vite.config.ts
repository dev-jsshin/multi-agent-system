import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// Frontend dev server runs on 5173.
// All requests under /api are proxied to the FastAPI backend on :8000
// (and the /api prefix is stripped). This keeps the browser on a single
// origin so EventSource semantics + cookies/CORS stay simple.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    // Bind to all interfaces so other machines on the LAN can reach the
    // dev server at http://<this-host-LAN-IP>:5173/. Default ('localhost')
    // only accepts loopback connections.
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
})
