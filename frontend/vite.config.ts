import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({command}) => ({
  plugins: [react()],
  base: command === 'build' ? '/liberi-laolalta/' : '/',
  server: {port: 5173, strictPort: true, proxy: {'/api': {target: 'http://127.0.0.1:8000', ws: true}}},
  build: {target: 'es2022', sourcemap: false}
}));
