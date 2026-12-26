import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))
// Pages links to the same canonical origin as the transactional emails.
const { vars } = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8'))
export default defineConfig({
  define: {
    'import.meta.env.VITE_BOOKING_ORIGIN': JSON.stringify(vars.API_ORIGIN || vars.PUBLIC_ORIGIN || '')
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        de: resolve(root, 'de/index.html'),
        bodhypnosisFr: resolve(root, 'bodhypnosis-fribourg/index.html'),
        massageFr: resolve(root, 'massage-therapeutique-fribourg/index.html'),
        energieFr: resolve(root, 'soins-energetiques-fribourg/index.html'),
        bodhypnosisDe: resolve(root, 'de/bodhypnosis-freiburg/index.html'),
        massageDe: resolve(root, 'de/therapeutische-massage-freiburg/index.html'),
        energieDe: resolve(root, 'de/energiearbeit-freiburg/index.html')
      }
    }
  },
  server: {
    proxy: { '/api': { target:'http://127.0.0.1:8788', changeOrigin:true } },
    fs: { deny: ['.env', '.env.*', '*.pem', '**/.git/**', '**/.wrangler/**', '**/.dev.vars*'] }
  }
})
