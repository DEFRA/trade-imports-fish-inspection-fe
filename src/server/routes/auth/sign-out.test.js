import { createServer } from '#/server/server.js'
import { createAuthenticatedServer } from '#/test-helpers/create-authenticated-server.js'
import * as cheerio from 'cheerio'

describe('POST /auth/sign-out', () => {
  let anonymousServer
  let authenticatedServer

  beforeAll(async () => {
    anonymousServer = await createServer()
    await anonymousServer.initialize()
    authenticatedServer = await createAuthenticatedServer()
  })

  afterAll(async () => {
    await anonymousServer.stop({ timeout: 0 })
    await authenticatedServer.stop({ timeout: 0 })
  })

  test('is rejected without a crumb', async () => {
    const { statusCode } = await anonymousServer.inject({
      method: 'POST',
      url: '/auth/sign-out'
    })

    expect(statusCode).toBe(403)
  })

  test('is no longer available as a GET', async () => {
    const { statusCode } = await authenticatedServer.inject({
      method: 'GET',
      url: '/auth/sign-out'
    })

    expect(statusCode).toBe(404)
  })

  test('account page offers a POST form with a crumb', async () => {
    const { payload } = await authenticatedServer.inject({
      method: 'GET',
      url: '/account'
    })
    const $ = cheerio.load(payload)
    const form = $('form[action="/auth/sign-out"]')

    expect(form.attr('method')).toBe('POST')
    expect(form.find('input[name="crumb"]').val()).toBeTruthy()
  })
})
