import { aboutController } from './controller.js'

describe('#aboutController', () => {
  test('renders the about view', () => {
    const h = { view: vi.fn() }

    aboutController.handler({}, h)

    expect(h.view).toHaveBeenCalledWith('about/index', {
      pageTitle: 'About',
      heading: 'About',
      breadcrumbs: [{ text: 'Home', href: '/' }, { text: 'About' }]
    })
  })
})
