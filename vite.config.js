import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  esbuild: { jsx: 'automatic' },
  ...(command === 'serve' ? {
    plugins: [react()],
    server: {
      host: process.env.CPD_DEV_HOST || '127.0.0.1',
      port: Number(process.env.CPD_DEV_PORT || 5173),
      strictPort: true,
      proxy: {
        '/api': {
          target: process.env.CPD_DEV_API || 'http://127.0.0.1:3000',
          changeOrigin: false,
        },
      },
    },
  } : {}),
}));
