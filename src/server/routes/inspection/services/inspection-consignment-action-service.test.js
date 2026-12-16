import {
  readConsignmentActionPayload,
  validateConsignmentAction
} from './inspection-consignment-action-service.js'

describe('readConsignmentActionPayload', () => {
  test('reads a known action and trims its notes', () => {
    expect(
      readConsignmentActionPayload({
        'inspection-action': 'add-note',
        'inspection-action-notes': '  Checked  '
      })
    ).toEqual({
      action: 'add-note',
      notes: 'Checked',
      outcome: '',
      decisionConfirmed: false,
      informationConfirmed: false,
      enforcementConfirmed: false
    })
  })

  test('treats unknown actions and non-string values as empty', () => {
    expect(
      readConsignmentActionPayload({
        'inspection-action': 'delete-everything',
        'inspection-action-notes': ['not', 'a', 'string']
      })
    ).toMatchObject({ action: '', notes: '' })
  })

  test('defaults to an empty action when no payload is given', () => {
    expect(readConsignmentActionPayload()).toMatchObject({
      action: '',
      notes: ''
    })
  })

  test('only keeps the documentary check outcome for an issue decision', () => {
    const payload = {
      'documentary-check-outcome': 'satisfactory'
    }

    expect(
      readConsignmentActionPayload({
        ...payload,
        'inspection-action': 'issue-decision'
      }).outcome
    ).toBe('satisfactory')
    expect(
      readConsignmentActionPayload({
        ...payload,
        'inspection-action': 'add-note'
      }).outcome
    ).toBe('')
  })

  test.each([
    ['a single confirmation', 'confirmed', true],
    ['a list containing the confirmation', ['other', 'confirmed'], true],
    ['an unconfirmed value', 'no', false],
    ['a list without the confirmation', ['other'], false]
  ])('reads declarations from %s', (_label, value, expected) => {
    expect(
      readConsignmentActionPayload({
        'inspection-decision-declaration': value,
        'inspection-information-declaration': value,
        'inspection-enforcement-declaration': value
      })
    ).toMatchObject({
      decisionConfirmed: expected,
      informationConfirmed: expected,
      enforcementConfirmed: expected
    })
  })
})

describe('validateConsignmentAction', () => {
  test('requires an action to be selected', () => {
    expect(validateConsignmentAction({ action: '' })).toEqual([
      { name: 'inspection-action', text: 'Select what you would like to do' }
    ])
  })

  test('requires notes for actions that need them', () => {
    expect(
      validateConsignmentAction({ action: 'add-note', notes: '' })
    ).toEqual([
      {
        name: 'inspection-action-notes',
        text: 'Enter notes about this action'
      }
    ])
  })

  test('does not require notes for document-under-assessment', () => {
    expect(
      validateConsignmentAction({
        action: 'document-under-assessment',
        notes: ''
      })
    ).toEqual([])
  })

  test('accepts archive-notification without notes or declarations', () => {
    const actionData = readConsignmentActionPayload({
      'inspection-action': 'archive-notification'
    })

    expect(actionData.action).toBe('archive-notification')
    expect(validateConsignmentAction(actionData)).toEqual([])
  })

  test('requires the enforcement declaration for refer-to-enforcement', () => {
    const errors = validateConsignmentAction({
      action: 'refer-to-enforcement',
      notes: 'Referred',
      enforcementConfirmed: false
    })

    expect(errors).toEqual([
      {
        name: 'inspection-enforcement-declaration',
        text: 'Confirm that this only changes the category and does not start enforcement action'
      }
    ])
  })

  test('requires the information declaration for request-information', () => {
    const errors = validateConsignmentAction({
      action: 'request-information',
      notes: 'Please provide',
      informationConfirmed: false
    })

    expect(errors).toEqual([
      {
        name: 'inspection-information-declaration',
        text: 'Confirm that the importer will be notified and can see your notes'
      }
    ])
  })

  test('requires only the outcome for issue-decision when no outcome is selected', () => {
    const errors = validateConsignmentAction({
      action: 'issue-decision',
      notes: 'Decided',
      decisionConfirmed: false,
      outcome: ''
    })

    expect(errors.map(({ name }) => name)).toEqual([
      'documentary-check-outcome'
    ])
  })

  test('lists errors in the order their fields appear on the form', () => {
    const errors = validateConsignmentAction({
      action: 'issue-decision',
      notes: '',
      decisionConfirmed: false,
      outcome: ''
    })

    expect(errors.map(({ name }) => name)).toEqual([
      'documentary-check-outcome',
      'inspection-action-notes'
    ])
  })

  test('requires the decision declaration once an outcome is selected', () => {
    const errors = validateConsignmentAction({
      action: 'issue-decision',
      notes: 'Decided',
      decisionConfirmed: false,
      outcome: 'satisfactory'
    })

    expect(errors.map(({ name }) => name)).toEqual([
      'inspection-decision-declaration'
    ])
  })

  test.each(['   ', 'invalid-outcome', 'Satisfactory'])(
    'rejects the unsupported documentary check outcome %j for issue-decision',
    (outcome) => {
      const errors = validateConsignmentAction({
        action: 'issue-decision',
        notes: 'Decided',
        decisionConfirmed: true,
        outcome
      })

      expect(errors).toEqual([
        {
          name: 'documentary-check-outcome',
          text: 'Select the documentary check outcome'
        }
      ])
    }
  )

  test('accepts each documentary check outcome offered by the form', () => {
    for (const outcome of [
      'satisfactory',
      'satisfactory-following-intervention',
      'not-satisfactory'
    ]) {
      expect(
        validateConsignmentAction({
          action: 'issue-decision',
          notes: 'Decided',
          decisionConfirmed: true,
          outcome
        })
      ).toEqual([])
    }
  })

  test('accepts a complete issue-decision', () => {
    expect(
      validateConsignmentAction({
        action: 'issue-decision',
        notes: 'Decided',
        decisionConfirmed: true,
        outcome: 'satisfactory'
      })
    ).toEqual([])
  })
})
