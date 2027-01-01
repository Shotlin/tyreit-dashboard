import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import vercel from './vercel.json' with { type: 'json' }

export default defineConfig(({ command, mode }) => {
  const api = loadEnv(mode, process.cwd()).VITE_API_URL
  // Without an address the build falls back to sample data with its account list: never publish that by accident.
  if (command === 'build' && process.env.VERCEL && !api) throw new Error('Set VITE_API_URL to the backend address in the Vercel project.')
  // `npm run preview` sends the same headers as the host, plus the local backend, so the security policy can be tried here.
  const headers = Object.fromEntries(vercel.headers[0].headers.map(h => [h.key, h.value.replace(/(connect-src|img-src)([^;]*)/g, '$1$2 http://localhost:*')]))
  return { plugins: [react()], server: { port: 5200, strictPort: true }, preview: { headers } }
})
