import { Readable } from 'node:stream'
import Wreck from '@hapi/wreck'
import {
  getConsignmentDocument,
  getConsignmentDocumentContent
} from './consignments-api.js'

vi.mock('@hapi/wreck')

beforeEach(() => {
  Wreck.get.mockReset()
  Wreck.request.mockReset()
})

test('gets certificate details as authenticated JSON', async () => {
  const document = {
    reference: 'GBN-FIS-26-PDF01',
    documentId: 'doc-1',
    documentType: 'CATCH_CERTIFICATE'
  }
  Wreck.get.mockResolvedValueOnce({ payload: document })

  await expect(
    getConsignmentDocument('org-1', 'GBN-FIS-26-PDF01', 'doc-1')
  ).resolves.toBe(document)

  expect(Wreck.get).toHaveBeenCalledWith(
    'http://localhost:8085/consignments/GBN-FIS-26-PDF01/documents/doc-1',
    {
      headers: { Authorization: 'org-1' },
      json: 'strict',
      timeout: 5000
    }
  )
})

test('encodes reference and document ID as separate path segments', async () => {
  Wreck.get.mockResolvedValueOnce({ payload: { documentId: 'doc/1' } })

  await getConsignmentDocument('org-1', 'GB ref/1', 'doc/1')

  expect(Wreck.get).toHaveBeenCalledWith(
    'http://localhost:8085/consignments/GB%20ref%2F1/documents/doc%2F1',
    expect.any(Object)
  )
})

test('rejects an invalid JSON document response', async () => {
  Wreck.get.mockResolvedValueOnce({ payload: [] })

  await expect(
    getConsignmentDocument('org-1', 'consignment-1', 'doc-1')
  ).rejects.toMatchObject({ output: { statusCode: 502 } })
})

test('does not request documents without an organisation ID', async () => {
  await expect(
    getConsignmentDocument('', 'consignment-1', 'doc-1')
  ).rejects.toMatchObject({ output: { statusCode: 403 } })
  await expect(
    getConsignmentDocumentContent('', 'consignment-1', 'doc-1')
  ).rejects.toMatchObject({ output: { statusCode: 403 } })

  expect(Wreck.get).not.toHaveBeenCalled()
  expect(Wreck.request).not.toHaveBeenCalled()
})

test('returns PDF content as a stream with safe response headers', async () => {
  const stream = Object.assign(Readable.from([Buffer.from('%PDF-example')]), {
    statusCode: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="Catch certificate.pdf"',
      'content-length': '12'
    }
  })
  Wreck.request.mockResolvedValueOnce(stream)

  const result = await getConsignmentDocumentContent(
    'org-1',
    'GBN-FIS-26-PDF01',
    'doc-1'
  )

  expect(Wreck.request).toHaveBeenCalledWith(
    'GET',
    'http://localhost:8085/consignments/GBN-FIS-26-PDF01/documents/doc-1/content',
    { headers: { Authorization: 'org-1' }, timeout: 5000 }
  )
  expect(result).toEqual({
    stream,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="Catch certificate.pdf"',
      'content-length': '12',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  })
  const chunks = []
  for await (const chunk of result.stream) {
    chunks.push(chunk)
  }
  expect(Buffer.concat(chunks).toString()).toBe('%PDF-example')
})

test('rejects unsuccessful content responses without exposing their bodies', async () => {
  const response = Object.assign(Readable.from(['not found']), {
    statusCode: 404,
    statusMessage: 'Not Found',
    headers: {}
  })
  Wreck.request.mockResolvedValueOnce(response)

  await expect(
    getConsignmentDocumentContent('org-1', 'consignment-1', 'missing')
  ).rejects.toMatchObject({ output: { statusCode: 404 } })
})

test('rejects non-PDF content and unsafe response headers', async () => {
  const response = Object.assign(Readable.from(['not a PDF']), {
    statusCode: 200,
    headers: {
      'content-type': 'text/html',
      'content-disposition': 'inline\r\nx-injected: true',
      'content-length': 'invalid'
    }
  })
  Wreck.request.mockResolvedValueOnce(response)

  await expect(
    getConsignmentDocumentContent('org-1', 'consignment-1', 'doc-1')
  ).rejects.toMatchObject({ output: { statusCode: 502 } })
})
