import { defineConfig } from 'vite'

// Build the deck as ONE classic (non-module) script, so dist/index.html also opens from disk (file://)
// by double-click: browsers refuse to load ES modules from file://, but classic scripts are fine.
// Slidev splits the code with manualChunks, which can't be combined with a single bundle: drop it after Slidev's config.
export default defineConfig({
  plugins: [{
    name: 'single-classic-bundle',
    enforce: 'post',
    apply: 'build',
    config(c) {
      const out = (c.build ??= {}).rollupOptions ??= {}
      const o: any = Array.isArray(out.output) ? out.output[0] : (out.output ??= {})
      delete o.manualChunks
      o.format = 'iife'
      o.codeSplitting = false
    },
    transformIndexHtml: {
      order: 'post',
      handler: html => html
        .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
        .replace(/<link rel="modulepreload"[^>]*>\s*/g, '')
        .replace(/<link rel="stylesheet" crossorigin href=/g, '<link rel="stylesheet" href='),
    },
  }],
})
