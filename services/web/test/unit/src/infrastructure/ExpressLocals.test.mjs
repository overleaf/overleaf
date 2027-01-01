import { beforeEach, describe, expect, it, vi } from 'vitest'
import expressLocals from '../../../../app/src/infrastructure/ExpressLocals.mjs'

describe('ExpressLocals.setContentDisposition', function () {
  beforeEach(async function (ctx) {
    const privateApiRouter = { use: vi.fn() }
    await expressLocals({ use: vi.fn() }, privateApiRouter, { use: vi.fn() })

    ctx.res = { setHeader: vi.fn() }
    const [[middleware]] = privateApiRouter.use.mock.calls
    middleware({}, ctx.res, vi.fn())
  })

  it('preserves an ASCII filename', function (ctx) {
    ctx.res.setContentDisposition('attachment', { filename: 'Report.pdf' })

    expect(ctx.res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="Report.pdf"'
    )
  })

  it('sends a UTF-8 filename for an accented Latin-1 name', function (ctx) {
    ctx.res.setContentDisposition('attachment', { filename: 'Résumé.pdf' })

    expect(ctx.res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      `attachment; filename="Resume.pdf"; filename*=UTF-8''R%C3%A9sum%C3%A9.pdf`
    )
  })

  it('sends an ASCII fallback and preserves Unicode for inline responses', function (ctx) {
    ctx.res.setContentDisposition('inline', { filename: 'é-中文.pdf' })

    expect(ctx.res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      `inline; filename="e-__.pdf"; filename*=UTF-8''%C3%A9-%E4%B8%AD%E6%96%87.pdf`
    )
  })
})
