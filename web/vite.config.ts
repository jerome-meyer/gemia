import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleProxyRequest } from './proxyHandler.mjs';

function gemioProxyPlugin(): Plugin {
  return {
    name: 'gemio-cors-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', (req, res) => {
        void handleProxyRequest(req, res);
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), gemioProxyPlugin()],
  server: {
    port: 4173,
    host: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
