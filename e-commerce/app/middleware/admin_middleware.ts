import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Libera o painel só para administradores. Deve rodar depois do `auth`.
 * Para os demais responde 404, sem revelar que a área existe.
 */
export default class AdminMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (!ctx.auth.user?.isAdmin) {
      return ctx.response.status(404).send(await ctx.view.render('pages/errors/not_found'))
    }
    return next()
  }
}
