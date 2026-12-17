import Jwt from '@hapi/jwt'

const ROLE_STATUS_ACTIVE = '3'

export function buildProfile(token) {
  const { payload } = Jwt.token.decode(token).decoded
  const organisationId = payload.currentRelationshipId

  return {
    sessionId: payload.sessionId,
    crn: payload.contactId,
    name: `${payload.firstName} ${payload.lastName}`,
    organisationId,
    roles: getRolesForOrganisation(payload.roles, organisationId),
    organisationName: getOrganisationName(payload.relationships, organisationId)
  }
}

function getRolesForOrganisation(roles = [], organisationId) {
  return roles
    .map((entry) => entry.split(':'))
    .filter(
      ([relationshipId, , status]) =>
        relationshipId === organisationId && status === ROLE_STATUS_ACTIVE
    )
    .map(([, role]) => role)
}

function getOrganisationName(relationships = [], relationshipId) {
  const entry = relationships.find((item) => item.startsWith(`${relationshipId}:`))
  const [, , name] = entry?.split(':') ?? []

  return name
}
