import Wreck from '@hapi/wreck'
import { config } from '#/config/config.js'

const requestTimeoutMs = 5000

async function getOidcConfig() {
  const { payload } = await Wreck.get(config.get('defraId.wellKnownUrl'), {
    json: true,
    timeout: requestTimeoutMs
  })

  return payload
}

export { getOidcConfig }
