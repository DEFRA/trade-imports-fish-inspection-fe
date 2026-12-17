import { getPortIdForOrganisation } from './organisation-port-ids.js'

describe('#getPortIdForOrganisation', () => {
  test.each([
    ['7c9e6679-7425-40de-944b-e07fc1f90ae7', 'GRIMSBY'],
    ['b3f1a2d4-5e68-4c1b-9a37-2d8e4f6a1c05', 'DOVER']
  ])('maps organisation %s to %s', (organisationId, portId) => {
    expect(getPortIdForOrganisation(organisationId)).toBe(portId)
  })

  test.each(['unknown-org', '', undefined, null])(
    'returns undefined for %j without throwing',
    (organisationId) => {
      expect(getPortIdForOrganisation(organisationId)).toBeUndefined()
    }
  )

  test('does not resolve inherited object properties', () => {
    expect(getPortIdForOrganisation('constructor')).toBeUndefined()
    expect(getPortIdForOrganisation('toString')).toBeUndefined()
  })
})
