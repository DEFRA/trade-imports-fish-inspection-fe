import { createActionFlashStore } from './action-flash.js'

const createSlowPolicy = () => {
  const entries = new Map()
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

  return {
    entries,
    set: async (key, value) => {
      await tick()
      entries.set(key, structuredClone(value))
    },
    get: async (key) => {
      await tick()
      return entries.get(key) ?? null
    },
    drop: async (key) => {
      await tick()
      entries.delete(key)
    }
  }
}

const createRequest = (sessionId = 'session-1', scope = 'scope-1') => ({
  yar: {
    id: sessionId,
    get: (name) =>
      name === 'inspection-action-flash-scope' ? scope : undefined
  }
})

describe('#createActionFlashStore', () => {
  let policy
  let store

  beforeEach(() => {
    policy = createSlowPolicy()
    store = createActionFlashStore({ cache: () => policy })
  })

  test('returns a saved record once and drops it', async () => {
    const request = createRequest()
    const record = { actionData: { action: 'add-note' }, errors: [] }

    const token = await store.saveErrors(request, 'REF-1', record)

    expect(await store.takeErrors(request, 'REF-1', token)).toEqual(record)
    expect(await store.takeErrors(request, 'REF-1', token)).toBeUndefined()
    expect(policy.entries.size).toBe(0)
  })

  test('gives a record to only one of several concurrent reads', async () => {
    const request = createRequest()
    const token = await store.saveSuccess(request, 'REF-1')

    const reads = await Promise.all([
      store.takeSuccess(request, 'REF-1', token),
      store.takeSuccess(request, 'REF-1', token),
      store.takeSuccess(request, 'REF-1', token)
    ])

    expect(reads.filter(Boolean)).toEqual(['REF-1'])
  })

  test('keeps records from overlapping saves independent', async () => {
    const request = createRequest()

    const [first, second] = await Promise.all([
      store.saveErrors(request, 'REF-1', { errors: ['first'] }),
      store.saveErrors(request, 'REF-1', { errors: ['second'] })
    ])

    expect(await store.takeErrors(request, 'REF-1', first)).toEqual({
      errors: ['first']
    })
    expect(await store.takeErrors(request, 'REF-1', second)).toEqual({
      errors: ['second']
    })
  })

  test.each([
    ['another consignment', createRequest(), 'REF-2'],
    ['another session', createRequest('session-2'), 'REF-1'],
    ['another sign-in', createRequest('session-1', 'scope-2'), 'REF-1']
  ])(
    'does not return a record to %s',
    async (_name, otherRequest, reference) => {
      const token = await store.saveSuccess(createRequest(), 'REF-1')

      expect(
        await store.takeSuccess(otherRequest, reference, token)
      ).toBeUndefined()
      expect(await store.takeSuccess(createRequest(), 'REF-1', token)).toBe(
        'REF-1'
      )
    }
  )

  test.each([undefined, '', 'not-a-token', ['a'], 'x'.repeat(500)])(
    'ignores the invalid token %j',
    async (token) => {
      expect(
        await store.takeSuccess(createRequest(), 'REF-1', token)
      ).toBeUndefined()
    }
  )
})
