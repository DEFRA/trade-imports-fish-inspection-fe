// Role claims are `<relationshipId>:<role>:<status>`, where status 3 means the
// role is complete (active)
const ROLE_STATUS_COMPLETE = '3'

function buildProfile(payload) {
  return {
    ...payload,
    crn: payload.contactId,
    name: `${payload.firstName} ${payload.lastName}`,
    organisationId: payload.currentRelationshipId,
    organisationName: getActiveOrganisationName(payload),
    scope: [...getActiveRolesForOrganisation(payload)]
  }
}

// Relationship claims are `<relationshipId>:<sbi>:<organisationName>:...`
function getActiveOrganisationName({
  currentRelationshipId,
  relationships = []
}) {
  const match = relationships
    .map((relationship) => relationship.split(':'))
    .find(([relationshipId]) => relationshipId === currentRelationshipId)

  return match?.[2] ?? null
}

function getActiveRolesForOrganisation({ currentRelationshipId, roles = [] }) {
  return roles
    .map((role) => role.split(':'))
    .filter(
      ([relationshipId, , status]) =>
        relationshipId === currentRelationshipId &&
        status === ROLE_STATUS_COMPLETE
    )
    .map(([, role]) => role)
}

export { buildProfile }
