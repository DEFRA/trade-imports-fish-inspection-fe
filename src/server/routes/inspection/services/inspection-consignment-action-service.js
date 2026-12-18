const ISSUE_DECISION = 'issue-decision'
const REQUEST_INFORMATION = 'request-information'
const REFER_TO_ENFORCEMENT = 'refer-to-enforcement'

const REQUEST_MMO_ADVICE = 'request-mmo-advice'
const documentaryCheckOutcomes = new Set([
  'satisfactory',
  'satisfactory-following-intervention',
  'not-satisfactory'
])

const validActions = new Set([
  'add-note',
  ISSUE_DECISION,
  REQUEST_INFORMATION,
  REQUEST_MMO_ADVICE,
  REFER_TO_ENFORCEMENT,
  'document-under-assessment',
  'physical-inspection',
  'appeal-review',
  'archive-notification'
])

const actionsRequiringNotes = new Set([
  'add-note',
  ISSUE_DECISION,
  REQUEST_INFORMATION,
  REQUEST_MMO_ADVICE,
  REFER_TO_ENFORCEMENT,
  'physical-inspection',
  'appeal-review'
])

const isDeclarationConfirmed = (value) =>
  Array.isArray(value) ? value.includes('confirmed') : value === 'confirmed'

const asString = (value) => (typeof value === 'string' ? value : '')

export function readConsignmentActionPayload(payload = {}) {
  const action = validActions.has(asString(payload['inspection-action']))
    ? asString(payload['inspection-action'])
    : ''
  return {
    action,
    notes: asString(payload['inspection-action-notes']).trim(),
    outcome:
      action === ISSUE_DECISION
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

const validationRules = [
  {
    isInvalid: ({ action, outcome }) =>
      action === ISSUE_DECISION && !documentaryCheckOutcomes.has(outcome),
    error: {
      name: 'documentary-check-outcome',
      text: 'Select the documentary check outcome'
    }
  },
  {
    isInvalid: ({ action, notes }) =>
      actionsRequiringNotes.has(action) && !notes,
    error: {
      name: 'inspection-action-notes',
      text: 'Enter notes about this action'
    }
  },
  {
    isInvalid: ({ action, informationConfirmed }) =>
      action === REQUEST_INFORMATION && !informationConfirmed,
    error: {
      name: 'inspection-information-declaration',
      text: 'Confirm that the importer will be notified and can see your notes'
    }
  },
  {
    isInvalid: ({ action, outcome, decisionConfirmed }) =>
      action === ISSUE_DECISION &&
      documentaryCheckOutcomes.has(outcome) &&
      !decisionConfirmed,
    error: {
      name: 'inspection-decision-declaration',
      text: 'Confirm that you are recording the outcome and sharing the decision with the importer'
    }
  },
  {
    isInvalid: ({ action, enforcementConfirmed }) =>
      action === REFER_TO_ENFORCEMENT && !enforcementConfirmed,
    error: {
      name: 'inspection-enforcement-declaration',
      text: 'Confirm that this only changes the category and does not start enforcement action'
    }
  }
]

/**
 * Returns the validation errors for a submitted consignment action.
 * Mirrors the rules in the IUU prototype (part2 v4) inspection action POST handler.
 */
export function validateConsignmentAction(actionData) {
  if (!actionData.action) {
    return [
      { name: 'inspection-action', text: 'Select what you would like to do' }
    ]
  }

  return validationRules
    .filter(({ isInvalid }) => isInvalid(actionData))
    .map(({ error }) => error)
}
