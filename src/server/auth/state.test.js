import { createState, validateState } from './state.js'

const createRequest = () => {
  const store = {}
  return {
    yar: {
      set: vi.fn((k, v) => (store[k] = v)),
      get: vi.fn((k) => store[k]),
      clear: vi.fn((k) => delete store[k])
    }
  }
}

describe('#state', () => {
  test('createState stores a base64 state in the session', () => {
    const request = createRequest()
    const state = createState(request)

    expect(request.yar.set).toHaveBeenCalledWith('state', state)
    expect(JSON.parse(Buffer.from(state, 'base64').toString())).toHaveProperty(
      'id'
    )
  })

  test('validateState passes for a matching state and clears it', () => {
    const request = createRequest()
    const state = createState(request)

    expect(() => validateState(request, state)).not.toThrow()
    expect(request.yar.clear).toHaveBeenCalledWith('state')
  })

  test('validateState throws for a mismatched state', () => {
    const request = createRequest()
    createState(request)

    expect(() => validateState(request, 'tampered')).toThrow(
      'Invalid state, possible CSRF attack'
    )
  })

  test.each([
    ['both missing', undefined, undefined],
    ['stored state missing', undefined, 'abc'],
    ['submitted state missing', 'abc', undefined],
    ['empty strings', '', '']
  ])('validateState throws when %s', (_name, stored, submitted) => {
    const request = createRequest()
    if (stored !== undefined) request.yar.set('state', stored)

    expect(() => validateState(request, submitted)).toThrow(
      'Invalid state, possible CSRF attack'
    )
  })

  test('validateState rejects a replayed state', () => {
    const request = createRequest()
    const state = createState(request)

    validateState(request, state)
    expect(() => validateState(request, state)).toThrow(
      'Invalid state, possible CSRF attack'
    )
  })
})
