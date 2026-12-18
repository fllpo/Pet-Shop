import type { HttpContext } from '@adonisjs/core/http'
import { PedidoService, ErroPedido } from '#services/pedido_service'
import { EmailService } from '#services/email_service'
import { CarrinhoService } from '#services/carrinho_service'

export default class PedidosController {
  private pedidos = new PedidoService()
  private emails = new EmailService()
  private carrinho = new CarrinhoService()

  async index({ auth, view }: HttpContext) {
    const pedidos = await this.pedidos.listarDoUsuario(auth.user!.id)
    return view.render('pages/conta/pedidos', { pedidos })
  }

  async show({ auth, params, view, response }: HttpContext) {
    const pedido = await this.pedidos.buscarDoUsuario(params.id, auth.user!.id)
    if (!pedido) return response.status(404).send(await view.render('pages/errors/not_found'))
    return view.render('pages/conta/pedido', { pedido })
  }

  /** Tela logo após finalizar a compra */
  async recebido({ auth, params, view, response }: HttpContext) {
    const pedido = await this.pedidos.buscarDoUsuario(params.id, auth.user!.id)
    if (!pedido) return response.redirect().toRoute('conta.pedidos.index')
    return view.render('pages/loja/pedido_recebido', { pedido })
  }

  /** "Comprar de novo": põe os itens do pedido no carrinho, com o preço de hoje */
  async repetir({ auth, params, session, response, view }: HttpContext) {
    const pedido = await this.pedidos.buscarDoUsuario(params.id, auth.user!.id)
    if (!pedido) return response.status(404).send(await view.render('pages/errors/not_found'))

    const { adicionados, falhas } = await this.carrinho.adicionarVarios(
      session,
      pedido.itens
        .filter((i) => i.variacaoId)
        .map((i) => ({ variacaoId: i.variacaoId!, quantidade: i.quantidade }))
    )
    await this.carrinho.salvarCopia(session, auth.user!.id)
    if (adicionados) session.flash('sucesso', 'Itens do pedido no carrinho, com os preços de hoje.')
    if (falhas.length) session.flash(adicionados ? 'aviso' : 'erro', falhas.join(' '))
    return response.redirect().toRoute('carrinho.index')
  }

  async cancelar({ auth, params, session, response, view }: HttpContext) {
    const pedido = await this.pedidos.buscarDoUsuario(params.id, auth.user!.id)
    if (!pedido) return response.status(404).send(await view.render('pages/errors/not_found'))

    try {
      await this.pedidos.cancelarPeloCliente(pedido)
      void this.emails.pedidoAtualizado(pedido, auth.user!, 'cancelado')
      session.flash('sucesso', `Pedido #${pedido.numero} cancelado.`)
    } catch (error) {
      if (!(error instanceof ErroPedido)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().toRoute('conta.pedidos.show', { id: pedido.id })
  }
}
