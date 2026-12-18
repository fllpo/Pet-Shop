import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Silent auth middleware can be used as a global middleware to silent check
 * if the user is logged-in or not.
 *
 * The request continues as usual, even when the user is not logged-in.
 */
export default class SilentAuthMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    await ctx.auth.check()
    // Conta excluída: derruba a sessão que tenha ficado aberta em outro aparelho
    if (ctx.auth.user?.excluidoEm) await ctx.auth.use('web').logout()

    return next()
  }
}
