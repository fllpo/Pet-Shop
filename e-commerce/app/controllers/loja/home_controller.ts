import type { HttpContext } from '@adonisjs/core/http'
import { ProdutoService } from '#services/produto_service'

export default class HomeController {
  private produtos = new ProdutoService()

  /**
   * Página inicial direto nos produtos: uma faixa curta no topo e a primeira
   * página do catálogo (destaques primeiro), sem precisar pesquisar.
   */
  async index({ view }: HttpContext) {
    const [catalogo, ofertas] = await Promise.all([
      this.produtos.catalogo({ ordem: 'relevancia', pagina: 1 }),
      this.produtos.catalogo({ ofertas: true, pagina: 1 }),
    ])
    return view.render('pages/loja/home', {
      produtos: catalogo.all(),
      totalProdutos: catalogo.total,
      temMaisProdutos: catalogo.hasMorePages,
      oferta: ofertas.all()[0] ?? null,
    })
  }
}
