import { getSignOutUrl } from './get-sign-out-url.js'
import { getOidcConfig } from './get-oidc-config.js'
import { config } from '#/config/config.js'

vi.mock('./get-oidc-config.js')

describe('#getSignOutUrl', () => {
  test('builds the end session url with hint, redirect and state', async () => {
    getOidcConfig.mockResolvedValue({
      end_session_endpoint: 'https://idp/logout'
    })
    const request = { yar: { set: vi.fn() } }

    const url = await getSignOutUrl(request, 'id-token')
    const state = request.yar.set.mock.calls[0][1]

    expect(request.yar.set).toHaveBeenCalledWith('state', state)
    expect(url).toBe(
      encodeURI(
        `https://idp/logout?post_logout_redirect_uri=${config.get('defraId.signOutRedirectUrl')}&id_token_hint=id-token&state=${state}`
      )
    )
  })

  test('omits id_token_hint when there is no id token', async () => {
    getOidcConfig.mockResolvedValue({
      end_session_endpoint: 'https://idp/logout'
    })
    const request = { yar: { set: vi.fn() } }

    const url = await getSignOutUrl(request, undefined)

    expect(url).not.toContain('id_token_hint')
    expect(url).toContain('post_logout_redirect_uri=')
    expect(url).toContain('state=')
  })
})
