import type { HttpContext } from '@adonisjs/core/http'
import { ProdutoService } from '#services/produto_service'

export default class HomeController {
  private produtos = new ProdutoService()

  async index({ view }: HttpContext) {
    const [destaques, categorias, ofertas] = await Promise.all([
      this.produtos.destaques(8),
      this.produtos.categorias(),
      this.produtos.catalogo({ ofertas: true, pagina: 1 }),
    ])
    return view.render('pages/loja/home', {
      destaques,
      categorias,
      oferta: ofertas.all()[0] ?? null,
    })
  }
}
