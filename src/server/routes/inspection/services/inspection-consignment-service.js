import {
  formatWeightKg,
  mapConsignmentForView
} from './inspection-dashboard-display.js'

const EVIDENCE_TYPES = [
  { type: 'Catch certificates', key: 'CATCH_CERTIFICATE' },
  { type: 'Processing statements', key: 'PROCESSING_STATEMENT' },
  {
    type: 'Non-Manipulation Document (NMD)',
    key: 'NON_MANIPULATION_DECLARATION'
  },
  { type: 'Additional documents', key: 'ADDITIONAL' }
]

const NOT_AVAILABLE = 'Not available'

const formatLabel = (value) =>
  value && value[0] + value.slice(1).toLowerCase().replaceAll('_', ' ')

function getDocumentLabel({ documentName, documentReference, documentId }) {
  const label = [documentName, documentReference].find(
    (value) => typeof value === 'string' && value.trim()
  )
  return label?.trim() || documentId
}

const buildEvidenceRows = (consignment) =>
  EVIDENCE_TYPES.map(({ type, key }) => {
    const documents = consignment.documents[key] ?? []
    const references = documents.map((document) => {
      const { documentId: id, reviewStatus } = document
      return {
        id,
        text: getDocumentLabel(document),
        ...(reviewStatus && { reviewStatus: formatLabel(reviewStatus) }),
        ...(key === 'CATCH_CERTIFICATE' && {
          href: `/inspection/${encodeURIComponent(consignment.reference)}/evidence/catch-certificate/${encodeURIComponent(id)}`
        })
      }
    })
    const count = references.length
    return {
      type,
      count,
      status: count > 0 ? 'Provided' : 'Not provided',
      statusClass: count > 0 ? 'govuk-tag--green' : 'govuk-tag--grey',
      details:
        count > 0
          ? references.map(({ text }) => text).join(', ')
          : 'None supplied',
      references
    }
  })

const buildWeightGroup = (group) => {
  return {
    code: group.commodityCode,
    description: group.description,
    species: (group.species ?? []).map((item) => ({
      name:
        [
          item.commonName,
          item.scientificName && `(${item.scientificName})`,
          item.speciesCode
        ]
          .filter(Boolean)
          .join(' ') || NOT_AVAILABLE,
      notificationWeight: formatWeightKg(
        group.species.length === 1
          ? (group.totalNetWeightKg ?? item.netWeightKg)
          : item.netWeightKg
      ),
      catchCertificateWeight: NOT_AVAILABLE,
      processingStatementWeight: NOT_AVAILABLE,
      nonManipulationDeclarationWeight: NOT_AVAILABLE
    })),
    subtotals: {
      notificationWeight: formatWeightKg(group.totalNetWeightKg),
      catchCertificateWeight: NOT_AVAILABLE,
      processingStatementWeight: NOT_AVAILABLE,
      nonManipulationDeclarationWeight: NOT_AVAILABLE
    }
  }
}

const buildCommodityWeightComparison = (commodities, totalWeight) => {
  if (!commodities.length) {
    return null
  }

  return {
    commodityCount: new Set(commodities.map((item) => item.commodityCode)).size,
    speciesCount: commodities.reduce(
      (count, item) => count + (item.species?.length ?? 0),
      0
    ),
    totalWeight,
    groups: commodities.map(buildWeightGroup)
  }
}

const findLatestChange = (changes) =>
  changes.reduce((latest, change) => {
    if (!latest || (!latest.occurredAt && change.occurredAt)) {
      return change
    }
    return Date.parse(change.occurredAt) > Date.parse(latest.occurredAt)
      ? change
      : latest
  }, null)

const buildRecentChange = (consignment, view) => {
  const recentChange = findLatestChange(consignment.recentChanges ?? []) ?? {
    label: 'Notification submitted',
    actor: 'Importer',
    occurredAt: consignment.submittedAt
  }

  return {
    label: { text: recentChange.label ?? view.statusLabel },
    text: recentChange.description,
    ...(recentChange.actor && { byline: { text: recentChange.actor } }),
    completionCertificate: recentChange.completionCertificate,
    ...(recentChange.occurredAt && {
      datetime: {
        timestamp: new Date(recentChange.occurredAt).toISOString(),
        format: 'D MMMM YYYY [at] h:mma'
      }
    })
  }
}

const buildProductDescription = (consignment) =>
  [
    ...new Set((consignment.commoditySpecies ?? []).map((item) => item.species))
  ].join(', ')

const buildInspectionConsignmentViewModel = (consignment) => {
  const view = mapConsignmentForView(consignment)

  return {
    ...view,
    statusTagText: view.statusLabel,
    arrivalOffsetDays: view.daysUntilArrival,
    arrivalDateDisplay: view.estimatedArrivalDateDisplay,
    portOfArrival: consignment.portOfEntry || NOT_AVAILABLE,
    arrivalTime: view.estimatedArrivalTimeDisplay,
    transportMode: formatLabel(consignment.transportMode) || NOT_AVAILABLE,
    vessel: [
      consignment.vesselName || NOT_AVAILABLE,
      consignment.imoNumber && `IMO ${consignment.imoNumber}`
    ]
      .filter(Boolean)
      .join(' - '),
    importerEori: consignment.importerEori,
    declaredWeight: view.declaredWeightDisplay,
    productDescription: buildProductDescription(consignment),
    vesselName: consignment.vesselName,
    imoNumber: consignment.imoNumber,
    containerNumber: consignment.containerNumber,
    exportingCountry: view.originCountry,
    showDocumentInsightsWarning: view.riskFlags.length > 0,
    documentInsightsWarningText:
      consignment.warningText ||
      consignment.riskNotes ||
      `${view.riskFlags.map((riskFlag) => riskFlag.text).join(', ')}.`,
    evidenceRows: buildEvidenceRows(consignment),
    commodityWeightComparison: buildCommodityWeightComparison(
      consignment.commodities,
      view.declaredWeightDisplay
    ),
    recentChange: buildRecentChange(consignment, view)
  }
}

export { buildInspectionConsignmentViewModel, getDocumentLabel }
