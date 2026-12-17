// Seed values use document references, species labels, product codes and origin examples
// from the supplied "FES Data Dictionary 01-06 v1.xlsx" workbook.
import detailedGrimsbyConsignmentSeeds from './detailedGrimsbyConsignmentSeeds.js'
import { standardGrimsbyConsignmentSeeds } from './inspection-dashboard-consignment-seeds-grimsby.js'

const grimsbyConsignmentSeeds = [
  ...detailedGrimsbyConsignmentSeeds,
  ...standardGrimsbyConsignmentSeeds
]

export default grimsbyConsignmentSeeds
