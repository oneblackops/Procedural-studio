import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

/**
 * Browsers refuse to load ES modules and crossorigin assets from file://.
 * Emitting one classic deferred script lets dist/index.html be opened by
 * double-clicking it, with no server at all.
 */
function openFromDisk(): Plugin {
  return {
    name: 'open-from-disk',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(/<script type="module"/g, '<script defer').replace(/ crossorigin/g, ''),
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), openFromDisk()],
  build: {
    modulePreload: false,
    chunkSizeWarningLimit: 1500,
    rolldownOptions: { output: { format: 'iife' } },
  },
})
