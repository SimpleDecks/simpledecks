import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: false,
        // No Vite 8 / http-proxy, `if (options.timeout)` ignora 0; usamos valor alto + setTimeout(0) no configure
        timeout: 600_000,
        proxyTimeout: 600_000,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            req.socket.setTimeout(0);
            req.socket.setNoDelay(true);
            proxyReq.setTimeout(0);
          });
        },
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    setupFiles: ['src/security/test-setup.ts'],
  },
});
