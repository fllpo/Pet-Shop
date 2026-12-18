import type { HttpContext } from '@adonisjs/core/http'
import { ProdutoService } from '#services/produto_service'

/** Sugestões da caixa de busca (resources/js/busca.js) */
export default class BuscaController {
  private produtos = new ProdutoService()

  async sugestoes({ request, response }: HttpContext) {
    const texto = String(request.input('q', '')).slice(0, 80)
    if (texto.trim().length < 2) return response.json([])
    response.header('Cache-Control', 'public, max-age=60')
    return response.json(await this.produtos.sugestoes(texto))
  }
}
