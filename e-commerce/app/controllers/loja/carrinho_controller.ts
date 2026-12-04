import type { HttpContext } from '@adonisjs/core/http'
import { CarrinhoService, ErroCarrinho } from '#services/carrinho_service'
import { PedidoService } from '#services/pedido_service'
import { adicionarCarrinhoValidator, atualizarCarrinhoValidator } from '#validators/carrinho'
import loja from '#config/loja'

export default class CarrinhoController {
  private carrinho = new CarrinhoService()
  private pedidos = new PedidoService()

  async index({ session, view }: HttpContext) {
    const carrinho = await this.carrinho.obter(session)
    if (carrinho.houveAjuste) {
      session.flash('aviso', 'Alguns itens mudaram de estoque e o carrinho foi atualizado.')
    }
    const frete = this.pedidos.calcularFrete(carrinho.subtotal, 'domicilio')
    return view.render('pages/loja/carrinho', {
      carrinho,
      frete,
      faltaParaFreteGratis: Math.max(0, loja.freteGratisAPartirDe - carrinho.subtotal),
      carrinhoQuantidade: carrinho.quantidade,
    })
  }

  async store({ request, session, response }: HttpContext) {
    const { variacaoId, quantidade } = await request.validateUsing(adicionarCarrinhoValidator)
    try {
      const variacao = await this.carrinho.adicionar(session, variacaoId, quantidade ?? 1)
      session.flash('sucesso', `${variacao.produto.nome} foi para o carrinho.`)
    } catch (error) {
      if (!(error instanceof ErroCarrinho)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().back()
  }

  async update({ params, request, session, response }: HttpContext) {
    const { quantidade } = await request.validateUsing(atualizarCarrinhoValidator)
    try {
      await this.carrinho.atualizar(session, params.id, quantidade)
    } catch (error) {
      if (!(error instanceof ErroCarrinho)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().toRoute('carrinho.index')
  }

  async destroy({ params, session, response }: HttpContext) {
    this.carrinho.remover(session, params.id)
    session.flash('info', 'Item removido do carrinho.')
    return response.redirect().toRoute('carrinho.index')
  }
}
