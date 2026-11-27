import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// HashRouter + a relative base means the build works from any GitHub Pages
// sub-path (https://<user>.github.io/<repo>/) without extra configuration.
// Set VITE_BASE (e.g. "/qtcrew-hub/") to force an absolute base instead.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.VITE_BASE || './',
    plugins: [react()],
    server: { port: 5173, host: true },
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            supabase: ['@supabase/supabase-js'],
          },
        },
      },
    },
  };
});
