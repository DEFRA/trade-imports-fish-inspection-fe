const actionLabels = new Set([
  'add-note',
  'issue-decision',
  'request-information',
  'referred-to-mmo',
  'refer-to-enforcement',
  'document-under-assessment',
  'physical-inspection',
  'appeal-review'
])

const actionsRequiringNotes = new Set([
  'add-note',
  'issue-decision',
  'request-information',
  'referred-to-mmo',
  'refer-to-enforcement',
  'physical-inspection',
  'appeal-review'
])

const isDeclarationConfirmed = (value) =>
  Array.isArray(value) ? value.includes('confirmed') : value === 'confirmed'

const asString = (value) => (typeof value === 'string' ? value : '')

export function readConsignmentActionPayload(payload = {}) {
  const action = actionLabels.has(asString(payload['inspection-action']))
    ? asString(payload['inspection-action'])
    : ''
  return {
    action,
    notes: asString(payload['inspection-action-notes']).trim(),
    outcome:
      action === 'issue-decision'
        ? asString(payload['documentary-check-outcome'])
        : '',
    decisionConfirmed: isDeclarationConfirmed(
      payload['inspection-decision-declaration']
    ),
    informationConfirmed: isDeclarationConfirmed(
      payload['inspection-information-declaration']
    ),
    enforcementConfirmed: isDeclarationConfirmed(
      payload['inspection-enforcement-declaration']
    )
  }
}

/**
 * Returns the validation errors for a submitted consignment action.
 * Mirrors the rules in the IUU prototype (part2 v4) inspection action POST handler.
 */
export function validateConsignmentAction(actionData) {
  const { action, notes, outcome } = actionData
  if (!action) {
    return [
      { name: 'inspection-action', text: 'Select what you would like to do' }
    ]
  }

  const errors = []
  if (actionsRequiringNotes.has(action) && !notes) {
    errors.push({
      name: 'inspection-action-notes',
      text: 'Enter notes about this action'
    })
  }
  if (action === 'refer-to-enforcement' && !actionData.enforcementConfirmed) {
    errors.push({
      name: 'inspection-enforcement-declaration',
      text: 'Confirm that this only changes the category and does not start enforcement action'
    })
  }
  if (action === 'request-information' && !actionData.informationConfirmed) {
    errors.push({
      name: 'inspection-information-declaration',
      text: 'Confirm that the importer will be notified and can see your notes'
    })
  }
  if (action === 'issue-decision') {
    if (!actionData.decisionConfirmed) {
      errors.push({
        name: 'inspection-decision-declaration',
        text: 'Confirm that you are recording the outcome and sharing the decision with the importer'
      })
    }
    if (!outcome) {
      errors.push({
        name: 'documentary-check-outcome',
        text: 'Select the documentary check outcome'
      })
    }
  }
  return errors
}
