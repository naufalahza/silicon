import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { resolve } from 'path'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'dist/main'
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'dist/preload'
    }
  },
  renderer: {
    resolve: {
      alias: {
        $lib: resolve('src/renderer/src/lib')
      }
    },
    plugins: [svelte()],
    build: {
      outDir: 'dist/renderer',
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
