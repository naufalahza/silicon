import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { resolve } from 'path'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        $lib: resolve('src/renderer/src/lib')
      }
    },
    plugins: [svelte()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/katex/')) return 'vendor-katex'
            if (id.includes('node_modules/highlight.js/')) return 'vendor-hljs'
            if (id.includes('node_modules/markdown-it/')) return 'vendor-markdown'
            if (id.includes('node_modules/@xyflow/')) return 'vendor-xyflow'
          }
        }
      }
    }
  }
})
