// Seed values use document references, species labels, product codes and origin examples
// from the supplied "FES Data Dictionary 01-06 v1.xlsx" workbook.
import detailedFelixstoweConsignmentSeeds from './detailedFelixstoweConsignmentSeeds.js'
import { standardFelixstoweConsignmentSeeds } from './inspection-dashboard-consignment-seeds-felixstowe.js'

const felixstoweConsignmentSeeds = [
  ...detailedFelixstoweConsignmentSeeds,
  ...standardFelixstoweConsignmentSeeds
]

export default felixstoweConsignmentSeeds
