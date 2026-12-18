import type { HttpContext } from '@adonisjs/core/http'
import Produto from '#models/produto'
import { FavoritosService } from '#services/favoritos_service'
import { ProdutoService } from '#services/produto_service'

export default class FavoritosController {
  private favoritos = new FavoritosService()
  private produtos = new ProdutoService()

  async index({ auth, view }: HttpContext) {
    const ids = await this.favoritos.ids(auth.user!.id)
    const produtos = await this.produtos.porIds(ids)
    return view.render('pages/conta/favoritos', { produtos })
  }

  /** Coração do cartão e da página do produto. Com JS, responde JSON */
  async alternar({ auth, params, request, response, session }: HttpContext) {
    const produto = await Produto.find(params.id)
    if (!produto) return response.notFound()
    const favorito = await this.favoritos.alternar(auth.user!.id, produto.id)
    if (request.ajax()) return response.json({ favorito })
    session.flash(
      'sucesso',
      favorito ? `${produto.nome} está nos seus favoritos.` : 'Removido dos favoritos.'
    )
    return response.redirect().back()
  }
}
