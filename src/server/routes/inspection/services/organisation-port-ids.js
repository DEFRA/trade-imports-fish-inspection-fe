const ORGANISATION_PORT_IDS = new Map([
  ['7c9e6679-7425-40de-944b-e07fc1f90ae7', 'GRIMSBY'],
  ['b3f1a2d4-5e68-4c1b-9a37-2d8e4f6a1c05', 'DOVER']
])

// This code will be removed when the backend is in place
const getPortIdForOrganisation = (organisationId) =>
  ORGANISATION_PORT_IDS.get(organisationId)

export { getPortIdForOrganisation }
