import { mockConsignmentSummariesApi } from '../mock-api/consignment-summaries-api.js'
import { mapConsignmentForView } from './inspection-dashboard-display.js'

const EVIDENCE_TYPES = [
  {
    type: 'Catch certificates',
    evidenceType: 'Catch certificate',
    typeId: 'catch-certificate',
    countKey: 'catchCertificateCount'
  },
  {
    type: 'Processing statements',
    evidenceType: 'Processing statement',
    typeId: 'processing-statement',
    countKey: 'processingStatementCount'
  },
  {
    type: 'Non-Manipulation Document (NMD)',
    evidenceType: 'Non-Manipulation Document (NMD)',
    typeId: 'nmd',
    countKey: 'nmdCount'
  },
  {
    type: 'Additional documents',
    evidenceType: 'Additional document',
    typeId: 'additional',
    countKey: 'additionalDocumentCount'
  }
]

const NOT_AVAILABLE = 'Not available'

const COUNTRY_CODES = {
  Canada: 'CA',
  Chile: 'CL',
  Ecuador: 'EC',
  France: 'FR',
  Ghana: 'GH',
  Iceland: 'IS',
  India: 'IN',
  Indonesia: 'ID',
  Mauritius: 'MU',
  Morocco: 'MA',
  Namibia: 'NA',
  Norway: 'NO',
  Peru: 'PE',
  Portugal: 'PT',
  Senegal: 'SN',
  Seychelles: 'SC',
  'South Korea': 'KR',
  Spain: 'ES',
  Thailand: 'TH',
  Vietnam: 'VN'
}

const CERTIFICATE_DETAILS = {
  'GB-IUU-2026-11002': [
    {
      validationStatus: 'Possible mismatch',
      issuer: 'Centre National de Surveillance des Pêches, France',
      species: [
        {
          species: 'Skipjack tuna',
          scientificName: 'Katsuwonus pelamis',
          productCode: '030343',
          weight: '118,000 kg'
        },
        {
          species: 'Yellowfin tuna',
          scientificName: 'Thunnus albacares',
          productCode: '030342',
          weight: '34,000 kg'
        }
      ],
      sections: [
        {
          title: 'Document details',
          fields: [
            { label: 'Document number', value: 'FRA 2026 CSP 000205' },
            { label: 'Product code', value: '030343; 030342' },
            {
              label: 'Catch area',
              value: 'FAO 51 - Indian Ocean Western'
            },
            { label: 'Fishing licence', value: 'CTOI-1302/000205' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Vessel name', value: 'PENDRUC' },
            { label: 'IMO number', value: '9741102' },
            { label: 'Call sign', value: 'FIXF' },
            {
              label: 'Flag, home port and registration',
              value: 'France - Concarneau - CC932207'
            }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value:
                'Compagnie Francaise du Thon Oceanique, 11 Rue des Sardiniers, 29900 Concarneau, France'
            },
            {
              label: 'Importer details',
              value:
                'New England Seafood International Ltd, Genesis Way, Healing, Grimsby DN37 9TU, United Kingdom'
            }
          ]
        },
        {
          title: 'Weight data',
          fields: [
            { label: 'Certified weight (Skipjack)', value: '118,000 kg' },
            { label: 'Certified weight (Yellowfin)', value: '34,000 kg' },
            { label: 'Total certified weight', value: '152,000 kg' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            { label: 'Transport mode', value: 'Vessel' },
            {
              label: 'Transport document reference',
              value: 'BL-FRA-2026-0205'
            },
            { label: 'Container number', value: 'MSCU2205101' },
            {
              label: 'Country and departure point',
              value: 'France - Concarneau'
            }
          ]
        },
        {
          title: 'Landing details',
          fields: [
            { label: 'Port of landing', value: 'Grimsby' },
            { label: 'Date of landing', value: '7 August 2026' },
            {
              label: 'Catch dates',
              value: '1 July 2026 to 18 July 2026'
            }
          ]
        }
      ],
      sourceFile: 'FRA-2026-CSP-000205.pdf'
    }
  ],
  'GB-IUU-2026-11001': [
    {
      validationStatus: 'Validated',
      issuer: 'Centre National de Surveillance des Pêches',
      species: [
        {
          species: 'Skipjack Tuna',
          scientificName: 'Katsuwonus pelamis',
          productCode: '030343',
          weight: '175,564 kg'
        }
      ],
      sections: [
        {
          title: 'Document details',
          fields: [
            { label: 'Document number', value: 'FRA 2026 CSP 100124' },
            {
              label: 'Validating authority',
              value:
                'Centre National de Surveillance des Pêches, 40 Avenue Louis Bougo, BP 48, 56410 Étel, France'
            },
            { label: 'Product code', value: '030343' },
            {
              label: 'Catch area',
              value: 'FAO 51 - Indian Ocean Western'
            },
            { label: 'Fishing licence', value: 'CTOI-1302/000201' },
            { label: 'Fishing gear', value: 'PS (01.1 Purse Seine)' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Vessel name', value: 'BERNICA' },
            { label: 'IMO number', value: '9600853' },
            {
              label: 'Flag, home port and registration',
              value: 'FRA - DZAOUDZI - DI 929727'
            },
            { label: 'Call sign', value: 'FLTZ' }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value:
                'SAPMER S.A., Darse de Pêche, 97420 Le Port, Réunion, France'
            },
            {
              label: 'Importer details',
              value:
                'New England Seafood International Ltd, Genesis Way, Healing, Grimsby DN37 9TU, United Kingdom'
            },
            { label: 'Importer EORI number', value: 'GB987654321000' },
            { label: 'Importer contact details', value: '+44 1472 555 1002' }
          ]
        },
        {
          title: 'Weight data',
          fields: [
            {
              label: 'Estimated weight to be landed',
              value: '175,564 kg'
            },
            { label: 'Net catch weight', value: '174,564 kg' },
            { label: 'Verified weight landed', value: '173,564 kg' },
            { label: 'Net fishery product weight', value: '173,564 kg' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            { label: 'Transport mode', value: 'Vessel' },
            {
              label: 'Transport document reference',
              value: 'BL-FRA-2026-1457'
            },
            { label: 'Container number', value: 'MSCU1000333' },
            {
              label: 'Country and departure point',
              value: 'France (Réunion) - Le Port'
            },
            { label: 'Point of destination', value: 'United Kingdom' }
          ]
        },
        {
          title: 'Landing details',
          fields: [
            { label: 'Port of landing', value: 'Grimsby' },
            { label: 'Date of landing', value: '31 August 2026' },
            {
              label: 'Catch dates',
              value: '14 June 2026 to 21 June 2026'
            }
          ]
        }
      ],
      sourceFile: 'CATCH.CC.FR.2026.0000148 for FRA.2025.CSP.000518.pdf'
    }
  ],
  'GB-IUU-2026-11003': [
    {
      validationStatus: 'Valid',
      issuer: 'Secretaría General de Pesca',
      vesselName: 'ELAI ALAI',
      imoNumber: '9046966',
      species: [
        {
          species: 'Skipjack Tuna',
          scientificName: 'Katsuwonus pelamis',
          productCode: '0303 43',
          weight: '118,000 kg'
        }
      ],
      sections: [
        {
          title: 'Document details',
          fields: [
            { label: 'Document number', value: 'ESP/SGCI/AI/2026/101' },
            {
              label: 'Validating authority',
              value:
                'Secretaría General de Pesca, C/ Velázquez 147, 28002 Madrid, Spain'
            },
            {
              label: 'Catch area',
              value: 'FAO 51 - Indian Ocean'
            },
            { label: 'Fishing licence', value: 'P0099-6/2026' },
            { label: 'Fishing gear', value: 'PS (01.1 Purse Seine)' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Vessel name', value: 'ELAI ALAI' },
            { label: 'IMO number', value: '9046966' },
            {
              label: 'Flag, home port and registration',
              value: 'ESPAÑA - BERMEO - 3ªBI-2-1-93'
            },
            { label: 'Call sign', value: 'EAIW' }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value:
                'ECHEBASTAR FLEET SLU, Muelle Erroxape S/N, 48370 Bermeo, Spain'
            },
            {
              label: 'Importer details',
              value:
                'New England Seafood International Ltd, Genesis Way, Healing, Grimsby DN37 9TU'
            }
          ]
        },
        {
          title: 'Weight data',
          fields: [
            { label: 'Estimated weight to be landed', value: '120,000 kg' },
            { label: 'Net catch weight', value: '119,000 kg' },
            { label: 'Verified weight landed', value: '118,000 kg' },
            { label: 'Net fishery product weight', value: '116,500 kg' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            {
              label: 'Transport document reference',
              value: 'BL-ESP-2026-0001'
            },
            { label: 'Container number', value: 'MSCU1000030' },
            {
              label: 'Point of departure',
              value: 'Seychelles - Port Victoria'
            },
            { label: 'Point of destination', value: 'United Kingdom' }
          ]
        },
        {
          title: 'Landing details',
          fields: [
            { label: 'Landing port', value: 'Grimsby' },
            { label: 'Landing date', value: '9 December 2026' },
            {
              label: 'Catch dates',
              value: '1 June 2026 to 18 June 2026'
            }
          ]
        }
      ],
      sourceFile: 'ESP.SGCI.AI.2025.944.pdf'
    },
    {
      validationStatus: 'Valid',
      issuer: 'Centre National de Surveillance des Pêches',
      vesselName: 'BERNICA',
      imoNumber: '9600853',
      species: [
        {
          species: 'Skipjack Tuna',
          scientificName: 'Katsuwonus pelamis',
          productCode: '0303 43',
          weight: '78,000 kg'
        }
      ],
      sections: [
        {
          title: 'Document details',
          fields: [
            { label: 'Document number', value: 'FRA 2026 CSP 000101' },
            {
              label: 'Validating authority',
              value:
                'Centre National de Surveillance des Pêches, 40 Avenue Louis Bougo, BP 48, 56410 Étel, France'
            },
            {
              label: 'Catch area',
              value: 'FAO 51 - Indian Ocean Western'
            },
            { label: 'Fishing licence', value: 'CTOI-1302/000201' },
            { label: 'Fishing gear', value: 'PS (01.1 Purse Seine)' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Vessel name', value: 'BERNICA' },
            { label: 'IMO number', value: '9600853' },
            {
              label: 'Flag, home port and registration',
              value: 'FRA - DZAOUDZI - DI 929727'
            },
            { label: 'Call sign', value: 'FLTZ' }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value:
                'SAPMER S.A., Darse de Pêche, 97420 Le Port, Réunion, France'
            },
            {
              label: 'Importer details',
              value:
                'New England Seafood International Ltd, Genesis Way, Healing, Grimsby DN37 9TU, United Kingdom'
            }
          ]
        },
        {
          title: 'Weight data',
          fields: [
            { label: 'Estimated weight to be landed', value: '80,500 kg' },
            { label: 'Net catch weight', value: '79,200 kg' },
            { label: 'Verified weight landed', value: '78,000 kg' },
            { label: 'Net fishery product weight', value: '76,800 kg' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            {
              label: 'Transport document reference',
              value: 'BL-FRA-2026-0002'
            },
            { label: 'Container number', value: 'MSCU1000030' },
            {
              label: 'Point of departure',
              value: 'France (Réunion) - Le Port'
            },
            { label: 'Point of destination', value: 'United Kingdom' }
          ]
        },
        {
          title: 'Landing details',
          fields: [
            { label: 'Landing port', value: 'Grimsby' },
            { label: 'Landing date', value: '9 December 2026' },
            {
              label: 'Catch dates',
              value: '4 June 2026 to 21 June 2026'
            }
          ]
        }
      ],
      sourceFile: 'FRA-2025-CSP-000472.pdf'
    },
    {
      validationStatus: 'Missing from processing statement',
      issuer: 'Seychelles Fishing Authority',
      vesselName: 'OCEAN VOYAGER',
      imoNumber: '9800006',
      species: [
        {
          species: 'Skipjack Tuna',
          scientificName: 'Katsuwonus pelamis',
          productCode: '0303 43',
          weight: '64,000 kg'
        }
      ],
      sections: [
        {
          title: 'Document details',
          fields: [
            {
              label: 'Document number',
              value: 'SYC/SFA/10/2026-SW0454'
            },
            {
              label: 'Validating authority',
              value:
                'Seychelles Fishing Authority, Fishing Port, Victoria, Mahé, Seychelles'
            },
            { label: 'Catch area', value: 'FAO 51 - Indian Ocean' },
            { label: 'Fishing licence', value: 'SYC-171702' },
            { label: 'Fishing gear', value: 'PS (01.1 Purse Seine)' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Vessel name', value: 'OCEAN VOYAGER' },
            { label: 'IMO number', value: '9800006' },
            {
              label: 'Flag, home port and registration',
              value: 'SEYCHELLES - VICTORIA - SYC7721'
            },
            { label: 'Call sign', value: 'OVGR' }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value:
                'Indian Ocean Tuna Exports Ltd, New Port, Victoria, Mahé, Seychelles'
            },
            {
              label: 'Importer details',
              value:
                'New England Seafood International Ltd, Genesis Way, Healing, Grimsby DN37 9TU, United Kingdom'
            }
          ]
        },
        {
          title: 'Weight data',
          fields: [
            { label: 'Estimated weight to be landed', value: '66,200 kg' },
            { label: 'Net catch weight', value: '65,000 kg' },
            { label: 'Verified weight landed', value: '64,000 kg' },
            { label: 'Net fishery product weight', value: '62,700 kg' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            {
              label: 'Transport document reference',
              value: 'BL-SYC-2026-0003'
            },
            { label: 'Container number', value: 'MSCU1000030' },
            {
              label: 'Point of departure',
              value: 'Seychelles - Port Victoria'
            },
            { label: 'Point of destination', value: 'United Kingdom' }
          ]
        },
        {
          title: 'Landing details',
          fields: [
            { label: 'Landing port', value: 'Grimsby' },
            { label: 'Landing date', value: '9 December 2026' },
            {
              label: 'Catch dates',
              value: '12 June 2026 to 28 June 2026'
            }
          ]
        }
      ],
      sourceFile: 'SYC-SFA-10-2025-SW0454.pdf'
    },
    {
      validationStatus: 'Valid',
      issuer: 'Servicio Nacional de Pesca y Acuicultura',
      vesselName: 'PACIFIC DAWN',
      imoNumber: '9800005',
      species: [
        {
          species: 'Skipjack Tuna',
          scientificName: 'Katsuwonus pelamis',
          productCode: '0303 43',
          weight: '100,000 kg'
        }
      ],
      sections: [
        {
          title: 'Document details',
          fields: [
            {
              label: 'Document number',
              value: 'CL-2026-44-000079-N'
            },
            {
              label: 'Validating authority',
              value:
                'Servicio Nacional de Pesca y Acuicultura, Victoria 2832, Valparaíso, Chile'
            },
            {
              label: 'Catch area',
              value: 'FAO 87 - South East Pacific'
            },
            { label: 'Fishing licence', value: 'CL-PS-2026-079' },
            { label: 'Fishing gear', value: 'PS (01.1 Purse Seine)' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Vessel name', value: 'PACIFIC DAWN' },
            { label: 'IMO number', value: '9800005' },
            {
              label: 'Flag, home port and registration',
              value: 'CHILE - VALPARAISO - CL55092'
            },
            { label: 'Call sign', value: 'PDWN' }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value:
                'Pacific Seafood Chile S.A., Muelle Prat 887, Valparaíso, Chile'
            },
            {
              label: 'Importer details',
              value:
                'New England Seafood International Ltd, Genesis Way, Healing, Grimsby DN37 9TU, United Kingdom'
            }
          ]
        },
        {
          title: 'Weight data',
          fields: [
            { label: 'Estimated weight to be landed', value: '102,000 kg' },
            { label: 'Net catch weight', value: '100,800 kg' },
            { label: 'Verified weight landed', value: '100,000 kg' },
            { label: 'Net fishery product weight', value: '98,400 kg' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            {
              label: 'Transport document reference',
              value: 'BL-CL-2026-0004'
            },
            { label: 'Container number', value: 'MSCU1000030' },
            { label: 'Point of departure', value: 'Chile - Valparaíso' },
            { label: 'Point of destination', value: 'United Kingdom' }
          ]
        },
        {
          title: 'Landing details',
          fields: [
            { label: 'Landing port', value: 'Grimsby' },
            { label: 'Landing date', value: '9 December 2026' },
            {
              label: 'Catch dates',
              value: '20 June 2026 to 8 July 2026'
            }
          ]
        }
      ],
      sourceFile: 'CL-2026-44-000079-N.pdf'
    }
  ]
}

const getCertificateDetail = (consignment, id, index) => {
  const certificate = CERTIFICATE_DETAILS[consignment.reference]?.[index]
  const originCountries = consignment.originCountry.split(/,\s*|\s+and\s+/)
  const country = originCountries[index]?.trim()
  const species = certificate?.species ?? [
    {
      species: consignment.species,
      scientificName: '',
      productCode: consignment.commodityCodes[0],
      weight: `${new Intl.NumberFormat('en-GB').format(consignment.declaredWeightKg)} kg`
    }
  ]
  const certificateStatus = 'Received'
  const processingStatus =
    consignment.processingStatementCount === 0
      ? 'No processing statement supplied'
      : certificate?.validationStatus === 'Missing from processing statement'
        ? 'Not referenced in processing statement'
        : 'Referenced in processing statement'
  const validationStatus = certificate?.validationStatus ?? 'Pending validation'
  const vesselName = certificate?.vesselName ?? consignment.vesselName
  const imoNumber = certificate?.imoNumber ?? consignment.imoNumber
  const fields = (items) => items.map(([label, value]) => ({ label, value }))

  return {
    reference: id,
    consignmentReference: consignment.reference,
    certificateStatus,
    processingStatus,
    validationStatus,
    issuer:
      certificate?.issuer ??
      (country ? `Competent authority, ${country}` : 'Not available'),
    species,
    sections: [
      ...(certificate?.sections ?? [
        {
          title: 'Document details',
          fields: fields([
            ['Document number', id],
            ['Issuing authority', certificate?.issuer ?? 'Not available'],
            ['Product code', consignment.commodityCodes[0] ?? 'Not available']
          ])
        }
      ]),
      ...(certificate?.sections
        ? []
        : [
            {
              title: 'Vessel details',
              fields: fields([
                ['Vessel name', vesselName ?? 'Not available'],
                ['IMO number', imoNumber ?? 'Not available']
              ])
            },
            {
              title: 'Exporter and importer details',
              fields: fields([
                ['Exporter details', country ?? 'Not available'],
                ['Importer details', consignment.importer]
              ])
            },
            {
              title: 'Weight data',
              fields: species.map((item) => ({
                label: `Certified weight (${item.species})`,
                value: item.weight
              }))
            },
            {
              title: 'Transport details',
              fields: fields([
                ['Transport mode', vesselName ? 'Vessel' : 'Not available'],
                [
                  'Container number',
                  consignment.containerNumber ?? 'Not available'
                ],
                ['Country and departure point', country ?? 'Not available']
              ])
            },
            {
              title: 'Landing details',
              fields: fields([
                ['Port of landing', consignment.port ?? 'Not available'],
                [
                  'Date of landing',
                  consignment.estimatedArrival.toLocaleDateString('en-GB', {
                    timeZone: 'UTC'
                  })
                ]
              ])
            }
          ]),
      ...(certificate?.sections
        ? [
            {
              title: 'Certificate status',
              fields: fields([
                ['Certificate status', certificateStatus],
                ['Processing status', processingStatus],
                ['Validation status', validationStatus]
              ])
            }
          ]
        : [])
    ],
    sourceFile: `${id}.pdf`
  }
}

const getDocumentReferences = (consignment, prefix, count) => {
  const country = consignment.originCountry.split(',')[0].trim()
  const countryCode = COUNTRY_CODES[country] || 'XX'
  const consignmentNumber = consignment.reference.split('-').at(-1)

  return Array.from({ length: count }, (_, index) => {
    const id = `${prefix}-${countryCode}-${consignmentNumber}-${String(index + 1).padStart(2, '0')}`
    return {
      id,
      ...(prefix === 'CC' && {
        certificate: getCertificateDetail(consignment, id, index)
      })
    }
  })
}

const buildEvidenceRows = (consignment) =>
  EVIDENCE_TYPES.map(({ type, evidenceType, typeId, countKey }, index) => {
    const count = consignment[countKey] ?? 0
    const references =
      count > 0
        ? getDocumentReferences(
            consignment,
            ['CC', 'PS', 'NMD', 'DOC'][index],
            count
          )
        : []
    return {
      type,
      evidenceType,
      typeId,
      count,
      status: count > 0 ? 'Provided' : 'Not provided',
      statusClass: count > 0 ? 'govuk-tag--green' : 'govuk-tag--grey',
      details:
        count > 0 ? references.map(({ id }) => id).join(', ') : 'None supplied',
      references: references.map(({ id, certificate }) => ({
        id,
        ...(typeId === 'catch-certificate' && {
          href: `/inspection/${encodeURIComponent(consignment.reference)}/evidence/${typeId}/${encodeURIComponent(id)}`,
          certificate
        })
      }))
    }
  })

const parseWeightKg = (weight) => Number(String(weight).replace(/[^0-9.]/g, ''))

const formatWeightKg = (value) =>
  `${new Intl.NumberFormat('en-GB').format(value)} kg`

const buildWeightGroup = (group) => {
  const subtotal = group.species.reduce(
    (total, item) => total + parseWeightKg(item.weight),
    0
  )

  return {
    code: group.commodityCode,
    species: group.species.map((item) => ({
      name: item.species,
      notificationWeight: item.weight,
      catchCertificateWeight: NOT_AVAILABLE,
      processingStatementWeight: NOT_AVAILABLE,
      nonManipulationDeclarationWeight: NOT_AVAILABLE
    })),
    subtotals: {
      notificationWeight: formatWeightKg(subtotal),
      catchCertificateWeight: NOT_AVAILABLE,
      processingStatementWeight: NOT_AVAILABLE,
      nonManipulationDeclarationWeight: NOT_AVAILABLE
    }
  }
}

const buildCommodityWeightComparison = (summary) => {
  if (!summary) {
    return null
  }

  return {
    commodityCount: summary.commodityCount,
    speciesCount: summary.speciesCount,
    totalWeight: summary.totalWeightDisplay,
    groups: [summary.initialGroup, ...summary.remainingGroups].map(
      buildWeightGroup
    )
  }
}

const buildRecentChange = (consignment, view) => {
  const recentChange = consignment.recentChanges?.[0]

  if (recentChange) {
    return {
      label: { text: recentChange.label },
      ...(recentChange.description && { text: recentChange.description }),
      ...(recentChange.actor && { byline: { text: recentChange.actor } }),
      datetime: {
        timestamp: new Date(recentChange.occurredAt).toISOString(),
        format: 'D MMMM YYYY [at] h:mma'
      },
      ...(recentChange.completionCertificate && {
        completionCertificate: true
      })
    }
  }

  return {
    label: { text: view.statusLabel },
    ...(consignment.completedAt && {
      datetime: {
        timestamp: consignment.completedAt.toISOString(),
        format: 'D MMMM YYYY [at] h:mma'
      }
    })
  }
}

const buildProductDescription = (consignment) =>
  [
    ...new Set((consignment.commoditySpecies ?? []).map((item) => item.species))
  ].join(', ')

const buildInspectionConsignmentViewModel = (
  portId,
  reference,
  today = new Date()
) => {
  const consignment = mockConsignmentSummariesApi
    .listConsignmentSummaries(portId, today)
    .find((item) => item.reference === reference)

  if (!consignment) {
    return null
  }

  const view = mapConsignmentForView(consignment)

  return {
    ...view,
    statusTagText: view.statusLabel,
    arrivalOffsetDays: view.daysUntilArrival,
    arrivalDateDisplay: view.estimatedArrivalDateDisplay,
    arrivalTime: view.estimatedArrivalTimeDisplay,
    port:
      consignment.port ||
      (consignment.portId === 'DOVER' ? 'Dover' : 'Felixstowe'),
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
      view.commoditySpeciesSummary
    ),
    recentChange: buildRecentChange(consignment, view)
  }
}

export { buildInspectionConsignmentViewModel }
