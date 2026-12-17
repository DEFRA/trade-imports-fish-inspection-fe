import { buildInspectionConsignmentViewModel } from './inspection-consignment-service.js'

describe('inspection consignment view model', () => {
  test('shows document references including the exporting country code', () => {
    const consignment = buildInspectionConsignmentViewModel(
      'b3f1a2d4-5e68-4c1b-9a37-2d8e4f6a1c05',
      'GB-IUU-2026-21002',
      new Date('2026-11-18T12:00:00.000Z')
    )

    expect(consignment.evidenceRows[0]).toMatchObject({
      type: 'Catch certificates',
      count: 1,
      status: 'Provided',
      details: 'CC-ES-21002-01',
      references: [
        {
          id: 'CC-ES-21002-01',
          href: '/inspection/GB-IUU-2026-21002/evidence/catch-certificate/CC-ES-21002-01'
        }
      ]
    })
  })

  test('does not link references for other evidence types', () => {
    const consignment = buildInspectionConsignmentViewModel(
      '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      'GB-IUU-2026-11003',
      new Date('2026-11-18T12:00:00.000Z')
    )
    const processingStatements = consignment.evidenceRows.find(
      ({ type }) => type === 'Processing statements'
    )

    expect(processingStatements.references.length).toBeGreaterThan(0)
    expect(processingStatements.references[0]).toEqual({
      id: expect.any(String)
    })
  })

  test('does not show references for documents that were not supplied', () => {
    const consignment = buildInspectionConsignmentViewModel(
      'b3f1a2d4-5e68-4c1b-9a37-2d8e4f6a1c05',
      'GB-IUU-2026-21002',
      new Date('2026-11-18T12:00:00.000Z')
    )

    expect(consignment.evidenceRows[2]).toMatchObject({
      status: 'Not provided',
      details: 'None supplied',
      references: []
    })
  })
})
