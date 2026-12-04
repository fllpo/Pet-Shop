import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { SecoesService } from '#services/secoes_service'

/**
 * Compartilha com as views as seções visíveis da loja (menu de categorias e
 * pets) e as formas de pagamento aceitas. Ração não entra no menu: ela é encontrada pelos pets.
 */
export default class SecoesMiddleware {
  private secoes = new SecoesService()

  async handle({ view }: HttpContext, next: NextFn) {
    const secoes = await this.secoes.obter()
    view.share({
      petsVisiveis: secoes.petsVisiveis,
      categoriasMenu: secoes.categoriasVisiveis.filter((c) => c.slug !== 'racao'),
      formasPagamento: secoes.formasPagamento,
      cartaoAtivo: secoes.formasPagamento.includes('cartao'),
      textoPagamento: secoes.textoPagamento,
    })
    return next()
  }
}
