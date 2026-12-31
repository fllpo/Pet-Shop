import type { HttpContext } from '@adonisjs/core/http'
import { semPagina, semVazios } from '#utils/formatacao'
import { PedidoService, ErroPedido } from '#services/pedido_service'
import { EmailService } from '#services/email_service'
import { atualizarStatusValidator } from '#validators/pedido'
import { filtrosPedidosAdminValidator } from '#validators/catalogo'
import { mensagensWhatsapp } from '#utils/mensagens_whatsapp'

export default class AdminPedidosController {
  private pedidos = new PedidoService()
  private emails = new EmailService()

  async index({ request, view }: HttpContext) {
    const filtros = await filtrosPedidosAdminValidator
      .validate(semVazios(request.qs()))
      .catch(() => ({}) as any)
    const [pedidos, contagem] = await Promise.all([
      this.pedidos.listarAdmin({
        status: filtros.status ?? undefined,
        q: filtros.q ?? undefined,
        pagina: filtros.page,
      }),
      this.pedidos.contagemPorStatus(),
    ])
    pedidos.baseUrl('/admin/pedidos').queryString(semPagina(request.qs()))

    return view.render('pages/admin/pedidos', {
      pedidos,
      contagem,
      totalPedidos: Object.values(contagem).reduce((a, b) => a + b, 0),
      filtros,
    })
  }

  async show({ params, view, response }: HttpContext) {
    const pedido = await this.pedidos.buscarParaAdmin(params.id)
    if (!pedido) return response.status(404).send(await view.render('pages/errors/not_found'))
    return view.render('pages/admin/pedido', { pedido, mensagens: mensagensWhatsapp(pedido) })
  }

  async update({ params, request, session, response, view }: HttpContext) {
    const pedido = await this.pedidos.buscarParaAdmin(params.id)
    if (!pedido) return response.status(404).send(await view.render('pages/errors/not_found'))

    const dados = await request.validateUsing(atualizarStatusValidator)
    try {
      const { mudou } = await this.pedidos.atualizarStatus(
        pedido,
        dados.status,
        dados.observacaoInterna
      )
      if ((mudou || dados.mensagem) && dados.avisar) {
        void this.emails.pedidoAtualizado(pedido, pedido.usuario, dados.status, dados.mensagem)
      }
      session.flash(
        'sucesso',
        mudou
          ? `Pedido #${pedido.numero}: ${pedido.statusNome}.`
          : `Pedido #${pedido.numero} salvo.`
      )
    } catch (error) {
      if (!(error instanceof ErroPedido)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().back()
  }
}
