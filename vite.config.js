import { defineConfig } from 'vite';

// The home page, the film at /singularity/, and the private family page at /family/.
export default defineConfig({
  build: { rollupOptions: { input: { main: 'index.html', film: 'singularity/index.html', family: 'family/index.html' } } },
});
