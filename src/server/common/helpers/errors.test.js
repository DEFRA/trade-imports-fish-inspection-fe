import { vi } from 'vitest'
import * as cheerio from 'cheerio'

import { catchAll } from './errors.js'
import { createServer } from '../../server.js'
import { withAuthentication } from '#/test-helpers/authenticated-server.js'
import { statusCodes } from '../constants/status-codes.js'
import { config } from '#/config/config.js'

describe('#errors', () => {
  let server

  beforeAll(async () => {
    server = withAuthentication(await createServer())
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should provide expected Not Found page', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/non-existent-path'
    })

    expect(result).toEqual(
      expect.stringContaining('Page not found | Fish import inspection')
    )
    expect(statusCode).toBe(statusCodes.notFound)
  })

  test.each([true, false])(
    'preserves %s analytics consent on the Not Found page',
    async (analytics) => {
      const consentPage = await server.inject({
        method: 'GET',
        url: '/cookies'
      })
      const $ = cheerio.load(consentPage.payload)
      const consentCookie = config.get('cookieConsent.name')
      const initialCookies = [consentPage.headers['set-cookie']]
        .flat()
        .filter(Boolean)
        .map((cookie) => cookie.split(';')[0])
        .filter((cookie) => !cookie.startsWith(`${consentCookie}=`))

      const update = await server.inject({
        method: 'POST',
        url: '/cookies',
        headers: { cookie: initialCookies.join('; ') },
        payload: {
          analytics,
          async: true,
          crumb: $('input[name="crumb"]').val()
        }
      })

      const cookies = [
        ...initialCookies,
        ...[update.headers['set-cookie']]
          .flat()
          .filter(Boolean)
          .map((cookie) => cookie.split(';')[0])
      ]
      const notFound = await server.inject({
        method: 'GET',
        url: '/non-existent-path',
        headers: { cookie: cookies.join('; ') }
      })
      const errorPage = cheerio.load(notFound.payload)

      expect(notFound.statusCode).toBe(statusCodes.notFound)
      expect(errorPage('.govuk-cookie-banner').length).toBe(0)
      expect(
        notFound.request.response.source.context.cookiesPolicy
      ).toMatchObject({
        confirmed: true,
        analytics
      })
    }
  )
})

describe('#catchAll', () => {
  const mockErrorLogger = vi.fn()
  const mockStack = 'Mock error stack'
  const errorPage = 'error/index'
  const mockRequest = (statusCode) => ({
    response: {
      isBoom: true,
      stack: mockStack,
      output: {
        statusCode
      }
    },
    logger: { error: mockErrorLogger }
  })
  const mockToolkitView = vi.fn()
  const mockToolkitCode = vi.fn()
  const mockToolkit = {
    view: mockToolkitView.mockReturnThis(),
    code: mockToolkitCode.mockReturnThis()
  }

  test('Should provide expected "Not Found" page', () => {
    catchAll(mockRequest(statusCodes.notFound), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Page not found',
      heading: statusCodes.notFound,
      message: 'Page not found'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.notFound)
  })

  test('Should provide expected "Forbidden" page', () => {
    catchAll(mockRequest(statusCodes.forbidden), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Forbidden',
      heading: statusCodes.forbidden,
      message: 'Forbidden'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.forbidden)
  })

  test('Should provide expected "Unauthorized" page', () => {
    catchAll(mockRequest(statusCodes.unauthorized), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Unauthorized',
      heading: statusCodes.unauthorized,
      message: 'Unauthorized'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.unauthorized)
  })

  test('Should provide expected "Bad Request" page', () => {
    catchAll(mockRequest(statusCodes.badRequest), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Bad Request',
      heading: statusCodes.badRequest,
      message: 'Bad Request'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.badRequest)
  })

  test('Should provide expected default page', () => {
    catchAll(mockRequest(statusCodes.imATeapot), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Something went wrong',
      heading: statusCodes.imATeapot,
      message: 'Something went wrong'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.imATeapot)
  })

  test('Should provide expected "Something went wrong" page and log error for internalServerError', () => {
    catchAll(mockRequest(statusCodes.internalServerError), mockToolkit)

    expect(mockErrorLogger).toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Something went wrong',
      heading: statusCodes.internalServerError,
      message: 'Something went wrong'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(
      statusCodes.internalServerError
    )
  })
})
