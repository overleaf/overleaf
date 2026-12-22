import Settings from '@overleaf/settings'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'
import RateLimiterMiddleware from '../../../../app/src/Features/Security/RateLimiterMiddleware.mjs'
import { RateLimiter } from '../../../../app/src/infrastructure/RateLimiter.mjs'
import DrawioController from './DrawioController.mjs'

// Each export starts a browser in the export service
const exportRateLimiter = new RateLimiter('drawio-export', {
  points: 60,
  duration: 60 * 5,
})

export default {
  apply(webRouter) {
    if (!Settings.drawio?.url || !Settings.drawio?.exportUrl) {
      return
    }

    webRouter.post(
      '/project/:Project_id/drawio/export',
      RateLimiterMiddleware.rateLimit(exportRateLimiter),
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      DrawioController.exportPdf
    )
  },
}
