import Wreck from '@hapi/wreck'
import { getOidcConfig } from './get-oidc-config.js'
import { config } from '#/config/config.js'

vi.unmock('#/server/auth/get-oidc-config.js')
vi.mock('@hapi/wreck')

describe('#getOidcConfig', () => {
  test('fetches the well-known configuration with a timeout', async () => {
    const payload = { token_endpoint: 'https://idp/token' }
    Wreck.get.mockResolvedValue({ payload })

    await expect(getOidcConfig()).resolves.toBe(payload)
    expect(Wreck.get).toHaveBeenCalledWith(config.get('defraId.wellKnownUrl'), {
      json: true,
      timeout: 5000
    })
  })

  test('propagates network failures and timeouts', async () => {
    Wreck.get.mockRejectedValue(new Error('Client request timeout'))

    await expect(getOidcConfig()).rejects.toThrow('Client request timeout')
  })
})
