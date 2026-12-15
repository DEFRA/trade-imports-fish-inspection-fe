import { accountController } from './controller.js'

describe('#accountController', () => {
  test('renders the account view with user details only', () => {
    const h = { view: vi.fn().mockReturnValue('view') }
    const request = {
      auth: {
        credentials: {
          crn: '1',
          name: 'A User',
          organisationId: 'org',
          organisationName: 'Org',
          token: 'secret'
        }
      }
    }

    expect(accountController.handler(request, h)).toBe('view')
    expect(h.view).toHaveBeenCalledWith('account/index', {
      pageTitle: 'Account information',
      user: {
        crn: '1',
        name: 'A User',
        organisationId: 'org',
        organisationName: 'Org'
      }
    })
  })
})
