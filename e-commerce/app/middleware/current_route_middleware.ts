import type { HttpContext } from '@adonisjs/core/http'

export default class CurrentRouteMiddleware {
  async handle(ctx: HttpContext, next: () => Promise<void>) {
    ctx.view.share({ currentRoute: ctx.route?.name })

    await next()
  }
}
