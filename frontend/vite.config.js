import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { seoBuildPlugin } from './scripts/vite-seo-plugin.mjs';

// Build stamp injected as a global so the Navbar can render the deployed
// version at a glance — handy for telling whether a fresh build actually
// reached the browser through CDN / Coolify / Render caches.
const BUILD_STAMP = new Date().toISOString().replace(/\.\d+Z$/, "Z");

export default defineConfig({
  define: {
    __TASKFLOW_BUILD__: JSON.stringify(BUILD_STAMP),
  },
  plugins: [react(), tailwindcss(), seoBuildPlugin()],
  resolve: {
    alias: {
      // Used by the imported marketing pages (`@/src/lib/utils`, etc.) so they
      // resolve into `<frontend>/src/...` without needing to be rewritten.
      '@': path.resolve(__dirname, '.'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    css: false,
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'], // e2e/ is Playwright, not Vitest
  },
  build: {
    rollupOptions: {
      output: {
        // Split stable vendor code into its own files so it is cached across deploys and fetched in parallel.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor-react';
          if (id.includes('@supabase')) return 'vendor-supabase';
          if (/node_modules\/(motion|framer-motion|motion-dom|motion-utils)\//.test(id)) return 'vendor-motion';
          return undefined;
        },
      },
    },
  },
  server: {
    historyApiFallback: true,
  },
  preview: {
    historyApiFallback: true,
  },
  base: '/',
});
