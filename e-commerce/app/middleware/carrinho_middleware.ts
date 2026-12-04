import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { CarrinhoService } from '#services/carrinho_service'

/**
 * Compartilha com as views a rota atual e a quantidade de itens do carrinho
 * (lida da sessão, sem consultar o banco).
 */
export default class CarrinhoMiddleware {
  private carrinho = new CarrinhoService()

  async handle({ session, view, route }: HttpContext, next: NextFn) {
    view.share({
      rotaAtual: route?.name ?? null,
      carrinhoQuantidade: this.carrinho.contar(session),
    })
    return next()
  }
}
