import { existsSync } from 'node:fs'
import path from 'node:path'
import { buildInspectionConsignmentViewModel } from './inspection-consignment-service.js'
import { mockConsignmentSummariesApi } from '../mock-api/consignment-summaries-api.js'

const sampleDocumentsPath = path.resolve(
  'src/server/routes/inspection/sample-documents'
)

describe('inspection consignment view model', () => {
  test('shows document references including the exporting country code', () => {
    const consignment = buildInspectionConsignmentViewModel(
      'DOVER',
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

  test('does not show references for documents that were not supplied', () => {
    const consignment = buildInspectionConsignmentViewModel(
      'DOVER',
      'GB-IUU-2026-21002',
      new Date('2026-11-18T12:00:00.000Z')
    )

    expect(consignment.evidenceRows[2]).toMatchObject({
      status: 'Not provided',
      details: 'None supplied',
      references: []
    })
  })

  test('does not link references for evidence types outside this ticket', () => {
    const consignment = buildInspectionConsignmentViewModel(
      'FELIXSTOWE',
      'GB-IUU-2026-11003',
      new Date('2026-11-18T12:00:00.000Z')
    )
    const processingStatement = consignment.evidenceRows.find(
      (row) => row.typeId === 'processing-statement'
    )

    expect(processingStatement.references.length).toBeGreaterThan(0)
    expect(processingStatement.references[0]).not.toHaveProperty('href')
  })

  test('provides an original PDF for every seeded catch certificate', () => {
    const certificates = ['FELIXSTOWE', 'DOVER'].flatMap((portId) =>
      mockConsignmentSummariesApi
        .listConsignmentSummaries(portId)
        .flatMap(({ reference }) => {
          const consignment = buildInspectionConsignmentViewModel(
            portId,
            reference
          )
          return consignment.evidenceRows
            .find((row) => row.typeId === 'catch-certificate')
            .references.map(({ certificate }) => certificate)
        })
    )

    expect(certificates.length).toBeGreaterThan(0)
    for (const certificate of certificates) {
      expect(certificate.sourceFile).toBe(`${certificate.reference}.pdf`)
      expect(
        existsSync(path.join(sampleDocumentsPath, certificate.sourceFile))
      ).toBe(true)
    }
  })
})
