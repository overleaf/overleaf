import { pipeline } from 'node:stream/promises'
import logger from '@overleaf/logger'
import Settings from '@overleaf/settings'
import { expressify } from '@overleaf/promise-utils'
import { fetchStreamWithResponse } from '@overleaf/fetch-utils'
import {
  parseReq,
  z,
  zz,
} from '../../../../app/src/infrastructure/Validation.mjs'

// The export service gives up on a diagram after 30 seconds
const EXPORT_TIMEOUT_MS = 40 * 1000

const exportPdfSchema = z.object({
  params: z.strictObject({
    Project_id: zz.objectId(),
  }),
  body: z.strictObject({
    xml: z.string().min(1),
  }),
})

/**
 * Convert a diagram to a PDF that is cropped to its content, with one PDF page
 * for each page of the diagram. Nothing is stored: the client uploads the
 * result to the project like any other file.
 */
async function exportPdf(req, res) {
  const { params, body } = parseReq(req, exportPdfSchema)
  const projectId = params.Project_id

  let stream
  try {
    const result = await fetchStreamWithResponse(Settings.drawio.exportUrl, {
      method: 'POST',
      body: new URLSearchParams({
        format: 'pdf',
        xml: body.xml,
        crop: '1',
        allPages: '1',
        border: '0',
        bg: 'none',
      }),
      signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    })
    stream = result.stream

    const contentType = result.response.headers.get('content-type') ?? ''
    if (!contentType.startsWith('application/pdf')) {
      stream.destroy()
      throw new Error(`unexpected content type: ${contentType}`)
    }
  } catch (err) {
    logger.warn({ err, projectId }, 'draw.io export service failed')
    return res.status(502).json({ error: 'drawio_export_failed' })
  }

  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  await pipeline(stream, res)
}

export default {
  exportPdf: expressify(exportPdf),
}
