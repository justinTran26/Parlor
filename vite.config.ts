import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api/ws': { target: 'http://localhost:8787', ws: true },
    },
  },
  build: { outDir: 'dist' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // The simulations play thousands of games in one test; give them room on a slow machine.
    testTimeout: 30_000,
  },
})
