import { getSafeRedirect } from './get-safe-redirect.js'

describe('getSafeRedirect', () => {
  test('returns relative paths unchanged', () => {
    expect(getSafeRedirect('/inspections?x=1')).toBe('/inspections?x=1')
  })

  test.each(['https://evil.example.com', '//evil.example.com', '', null])(
    'falls back to / for %s',
    (value) => {
      expect(getSafeRedirect(value)).toBe('/')
    }
  )
})
