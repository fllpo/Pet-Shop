import type { HttpContext } from '@adonisjs/core/http'
import { CarrinhoService, ErroCarrinho } from '#services/carrinho_service'
import { PedidoService } from '#services/pedido_service'
import { ProdutoService } from '#services/produto_service'
import { adicionarCarrinhoValidator, atualizarCarrinhoValidator } from '#validators/carrinho'
import loja from '#config/loja'

export default class CarrinhoController {
  private carrinho = new CarrinhoService()
  private pedidos = new PedidoService()
  private produtos = new ProdutoService()

  /** Guarda a cópia do carrinho de quem está logado (lembrete de carrinho abandonado) */
  private async copiar({ auth, session }: HttpContext) {
    if (auth.user) await this.carrinho.salvarCopia(session, auth.user.id)
  }

  async index({ session, view }: HttpContext) {
    const carrinho = await this.carrinho.obter(session)
    if (carrinho.houveAjuste) {
      session.flash('aviso', 'Alguns itens mudaram de estoque e o carrinho foi atualizado.')
    }
    const frete = this.pedidos.calcularFrete(carrinho.subtotal, 'domicilio')
    const compreJunto = await this.produtos.compreJunto([
      ...new Set(carrinho.itens.map((i) => i.variacao.produtoId)),
    ])
    return view.render('pages/loja/carrinho', {
      carrinho,
      compreJunto,
      frete,
      faltaParaFreteGratis: Math.max(0, loja.freteGratisAPartirDe - carrinho.subtotal),
      carrinhoQuantidade: carrinho.quantidade,
    })
  }

  async store(ctx: HttpContext) {
    const { request, session, response } = ctx
    const { variacaoId, quantidade } = await request.validateUsing(adicionarCarrinhoValidator)
    try {
      const variacao = await this.carrinho.adicionar(session, variacaoId, quantidade ?? 1)
      await this.copiar(ctx)
      session.flash('sucesso', `${variacao.produto.nome} foi para o carrinho.`)
    } catch (error) {
      if (!(error instanceof ErroCarrinho)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().back()
  }

  async update(ctx: HttpContext) {
    const { params, request, session, response } = ctx
    const { quantidade } = await request.validateUsing(atualizarCarrinhoValidator)
    try {
      await this.carrinho.atualizar(session, params.id, quantidade)
      await this.copiar(ctx)
    } catch (error) {
      if (!(error instanceof ErroCarrinho)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().toRoute('carrinho.index')
  }

  async destroy(ctx: HttpContext) {
    const { params, session, response } = ctx
    this.carrinho.remover(session, params.id)
    await this.copiar(ctx)
    session.flash('info', 'Item removido do carrinho.')
    return response.redirect().toRoute('carrinho.index')
  }

  /** Link do e-mail de carrinho abandonado: põe de volta o que estava guardado */
  async recuperar({ auth, session, response }: HttpContext) {
    const total = await this.carrinho.recuperarCopia(session, auth.user!.id)
    if (!total) session.flash('info', 'Não encontramos itens guardados. Que tal dar uma olhada?')
    return response.redirect().toRoute('carrinho.index')
  }
}
