const summary = {
  status: 'REQUIRES_DOCUMENT_CHECK',
  importer: 'Test importer',
  originCountry: 'Ghana',
  estimatedArrival: new Date('2026-11-18T00:00:00Z'),
  arrivalTime: '9:00am',
  daysUntilArrival: 0,
  riskFlags: [],
  commodityCodes: ['0302'],
  commoditySpecies: [
    { commodityCode: '0302', species: 'Skipjack tuna', weight: '100 kg' }
  ],
  declaredWeightKg: 100,
  catchCertificateCount: 1
}

export const grimsbyConsignmentSummaries = [
  {
    ...summary,
    reference: 'GB-IUU-2026-11002',
    importer: 'New England Seafood International Ltd',
    originCountry: 'France',
    estimatedArrival: new Date('2026-11-17T00:00:00Z'),
    daysUntilArrival: -1,
    riskFlags: ['WEIGHT_MISMATCH']
  },
  {
    ...summary,
    reference: 'GB-IUU-2026-11003',
    status: 'IN_PROGRESS',
    importer: 'Frinsa UK',
    arrivalTime: '1:00pm',
    riskFlags: ['MISSING_EVIDENCE'],
    warningText: 'Missing processing evidence',
    catchCertificateCount: 3
  },
  // The show-more tests need a third page after two batches of ten.
  ...Array.from({ length: 19 }, (_, index) => ({
    ...summary,
    reference: `GB-IUU-2026-${11004 + index}`
  })),
  { ...summary, reference: 'GB-IUU-2026-11023', status: 'COMPLETED' }
]

export const doverConsignmentSummaries = [
  {
    ...summary,
    reference: 'GB-IUU-2026-21001',
    updatedAt: '2026-12-20T17:27:54+00:00'
  },
  { ...summary, reference: 'GB-IUU-2026-21002', status: 'IN_PROGRESS' }
]
