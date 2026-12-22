import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Pages links to the same canonical origin as the transactional emails.
const { vars } = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8'))
export default defineConfig({
  define: {
    'import.meta.env.VITE_BOOKING_ORIGIN': JSON.stringify(vars.API_ORIGIN || vars.PUBLIC_ORIGIN || '')
  },
  server: {
    proxy: { '/api': { target:'http://127.0.0.1:8788', changeOrigin:true } },
    fs: { deny: ['.env', '.env.*', '*.pem', '**/.git/**', '**/.wrangler/**', '**/.dev.vars*'] }
  }
})
