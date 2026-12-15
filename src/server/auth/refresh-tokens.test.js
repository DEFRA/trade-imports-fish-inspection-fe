import Wreck from '@hapi/wreck'
import { refreshTokens } from './refresh-tokens.js'
import { getOidcConfig } from './get-oidc-config.js'

vi.mock('@hapi/wreck')
vi.mock('./get-oidc-config.js')

describe('#refreshTokens', () => {
  beforeEach(() => {
    getOidcConfig.mockResolvedValue({ token_endpoint: 'https://idp/token' })
  })

  test('posts a refresh_token grant and returns the payload', async () => {
    const payload = { access_token: 'a', refresh_token: 'r' }
    Wreck.post.mockResolvedValue({ payload })

    await expect(refreshTokens('old-refresh')).resolves.toBe(payload)

    const [url, options] = Wreck.post.mock.calls[0]
    expect(url).toMatch(/^https:\/\/idp\/token\?/)
    expect(url).toContain('grant_type=refresh_token')
    expect(url).toContain('refresh_token=old-refresh')
    expect(options.headers['Content-Type']).toBe(
      'application/x-www-form-urlencoded'
    )
  })

  test('propagates failures', async () => {
    Wreck.post.mockRejectedValue(new Error('boom'))
    await expect(refreshTokens('x')).rejects.toThrow('boom')
  })
})
