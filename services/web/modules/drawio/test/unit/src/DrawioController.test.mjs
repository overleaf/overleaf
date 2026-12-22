import path from 'node:path'
import http from 'node:http'
import express from 'express'
import bodyParser from 'body-parser'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const MODULE_PATH = path.join(
  import.meta.dirname,
  '../../../app/src/DrawioController.mjs'
)
const PROJECT_ID = '6b2a78d638752f8b728d462b'

const listen = handler =>
  new Promise(resolve => {
    const server = http.createServer(handler)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
const urlOf = server => `http://127.0.0.1:${server.address().port}`

describe('DrawioController', function () {
  beforeEach(async function (ctx) {
    ctx.exportService = await listen((req, res) => {
      let body = ''
      req.on('data', chunk => (body += chunk))
      req.on('end', () => {
        ctx.received = new URLSearchParams(body)
        ctx.respond(res)
      })
    })
    ctx.respond = res => {
      res.setHeader('Content-Type', 'application/pdf')
      res.end('%PDF-1.7')
    }

    vi.resetModules()
    vi.doMock('@overleaf/settings', () => ({
      default: { drawio: { exportUrl: urlOf(ctx.exportService) } },
    }))
    const { default: DrawioController } = await import(MODULE_PATH)

    const app = express()
    app.use(bodyParser.json())
    app.post('/project/:Project_id/drawio/export', DrawioController.exportPdf)
    app.use((err, req, res, next) => res.status(400).json({ name: err.name }))
    ctx.app = await listen(app)

    ctx.export = body =>
      fetch(`${urlOf(ctx.app)}/project/${PROJECT_ID}/drawio/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
  })

  afterEach(function (ctx) {
    ctx.app.close()
    ctx.exportService.close()
  })

  it('returns the PDF of the export service', async function (ctx) {
    const xml = '<mxfile a="1&amp;2">é</mxfile>'
    const res = await ctx.export({ xml })
    expect(res.status).to.equal(200)
    expect(res.headers.get('content-type')).to.equal('application/pdf')
    expect(await res.text()).to.equal('%PDF-1.7')
    expect(Object.fromEntries(ctx.received)).to.include({
      xml,
      format: 'pdf',
      crop: '1',
      allPages: '1',
    })
  })

  it('reports a failure of the export service', async function (ctx) {
    ctx.respond = res => {
      res.statusCode = 500
      res.end('Error!')
    }
    const res = await ctx.export({ xml: '<mxfile/>' })
    expect(res.status).to.equal(502)
    expect(await res.json()).to.deep.equal({ error: 'drawio_export_failed' })
  })

  it('does not pass on anything but a PDF', async function (ctx) {
    ctx.respond = res => {
      res.setHeader('Content-Type', 'text/html')
      res.end('<script>alert(1)</script>')
    }
    expect((await ctx.export({ xml: '<mxfile/>' })).status).to.equal(502)
  })

  it('does not accept other export parameters', async function (ctx) {
    const res = await ctx.export({ xml: '<mxfile/>', url: 'http://internal/' })
    expect(res.status).to.equal(400)
    expect(ctx.received).to.equal(undefined)
  })
})
