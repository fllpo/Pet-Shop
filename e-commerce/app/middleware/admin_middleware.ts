import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import db from '@adonisjs/lucid/services/db'

/**
 * Libera o painel só para administradores. Deve rodar depois do `auth`.
 * Para os demais responde 404, sem revelar que a área existe.
 * Compartilha com o menu do painel quantos pedidos novos aguardam a loja.
 */
export default class AdminMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (!ctx.auth.user?.isAdmin) {
      return ctx.response.status(404).send(await ctx.view.render('pages/errors/not_found'))
    }
    if (ctx.request.method() === 'GET') {
      const [linha] = await db.from('pedidos').where('status', 'aguardando').count('* as total')
      ctx.view.share({ pedidosAguardando: Number(linha.total) })
    }
    return next()
  }
}
