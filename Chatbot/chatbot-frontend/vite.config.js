import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 4173
  },
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        widget: 'src/widget.js'
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'widget' ? 'widget.js' : 'assets/[name]-[hash].js')
      }
    }
  }
});
