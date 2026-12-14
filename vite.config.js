import { defineConfig } from 'vite';

// Two pages: the home page, and the film at /singularity/.
export default defineConfig({
  build: { rollupOptions: { input: { main: 'index.html', film: 'singularity/index.html' } } },
});
