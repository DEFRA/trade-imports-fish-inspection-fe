import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

test('reads the fish backend URL from TRADE_IMPORTS_FISH_BACKEND_URL', async () => {
  vi.stubEnv('FISH_API_URL', 'http://legacy-backend.test:8085')
  vi.stubEnv('TRADE_IMPORTS_FISH_BACKEND_URL', 'http://fish-backend.test:8085')
  vi.resetModules()

  const { config } = await import('./config.js')

  expect(config.get('fishApiUrl')).toBe('http://fish-backend.test:8085')
})
