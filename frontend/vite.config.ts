import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// „npm run dev:lan” pornește pe https în rețeaua locală: telefonul are voie la cameră și microfon doar pe https.
export default defineConfig(({command, mode}) => ({
  plugins: [react(), ...(mode === 'lan' ? [basicSsl({name: 'liberi-laolalta'})] : [])],
  base: command === 'build' ? '/liberi-laolalta/' : '/',
  server: {port: 5173, strictPort: true, proxy: {'/api': {target: 'http://127.0.0.1:8000', ws: true}}},
  build: {target: 'es2022', sourcemap: false}
}));
