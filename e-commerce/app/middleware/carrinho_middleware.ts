import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { CarrinhoService } from '#services/carrinho_service'
import { FavoritosService } from '#services/favoritos_service'

/**
 * Compartilha com as views a rota atual, a quantidade de itens do carrinho
 * (lida da sessão, sem consultar o banco) e, para quem está logado, os ids
 * dos favoritos (o coração dos cartões de produto).
 */
export default class CarrinhoMiddleware {
  private carrinho = new CarrinhoService()
  private favoritos = new FavoritosService()

  async handle({ session, view, route, auth, request }: HttpContext, next: NextFn) {
    const pagina = request.method() === 'GET' && !route?.name?.startsWith('admin')
    view.share({
      rotaAtual: route?.name ?? null,
      carrinhoQuantidade: this.carrinho.contar(session),
      favoritosIds: auth.user && pagina ? await this.favoritos.ids(auth.user.id) : [],
    })
    return next()
  }
}
