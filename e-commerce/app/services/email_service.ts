import mail from '@adonisjs/mail/services/main'
import logger from '@adonisjs/core/services/logger'
import env from '#start/env'
import loja from '#config/loja'
import type Pedido from '#models/pedido'
import type Usuario from '#models/usuario'
import type { StatusPedido } from '#constants/catalogo'

/**
 * Envia os e-mails transacionais. Falhas de envio são registradas no log e
 * nunca interrompem a ação do cliente (o pedido já foi salvo).
 */
export class EmailService {
  private get appUrl() {
    return env.get('APP_URL').replace(/\/$/, '')
  }

  private get remetente() {
    return { address: loja.emailRemetente, name: loja.nome }
  }

  /** Converte o pedido no formato esperado pelos templates em resources/views/emails */
  private dadosPedido(pedido: Pedido, usuario: Usuario) {
    return {
      numero: pedido.numero,
      cliente: { nome: usuario.nome, email: usuario.email },
      pagamento: {
        forma: pedido.pagamentoNome,
        situacao: pedido.pago ? 'pago' : 'pendente',
      },
      pix: null,
      itens: (pedido.itens ?? []).map((item) => ({
        nome: item.produtoNome,
        variacao: item.variacaoDescricao || item.produtoMarca || 'Unidade',
        quantidade: item.quantidade,
        precoUnitario: item.precoUnitario,
        subtotal: item.subtotal,
      })),
      subtotal: pedido.subtotal,
      frete: pedido.frete,
      desconto: 0,
      total: pedido.total,
      entrega: { tipo: pedido.tipoEntrega, endereco: pedido.enderecoCompleto },
      url: `${this.appUrl}/conta/pedidos/${pedido.id}`,
    }
  }

  private async enviar(
    para: Usuario,
    assunto: string,
    template: string,
    dados: Record<string, unknown>
  ) {
    try {
      const contexto = { ...dados, loja, appUrl: this.appUrl }
      await mail.send((message) => {
        message
          .from(this.remetente.address, this.remetente.name)
          .to(para.email, para.nome)
          .subject(assunto)
          .htmlView(`emails/${template}`, contexto)
          .textView(`emails/${template}_texto`, contexto)
      })
    } catch (error) {
      logger.error({ err: error, template }, 'Falha ao enviar e-mail')
    }
  }

  async pedidoRecebido(pedido: Pedido, usuario: Usuario) {
    await this.enviar(usuario, `Pedido #${pedido.numero} recebido`, 'pedido_confirmado', {
      pedido: this.dadosPedido(pedido, usuario),
    })
  }

  async pedidoAtualizado(
    pedido: Pedido,
    usuario: Usuario,
    status: StatusPedido,
    mensagem?: string | null
  ) {
    await this.enviar(
      usuario,
      `Pedido #${pedido.numero}: ${pedido.statusNome}`,
      'pedido_atualizado',
      { pedido: this.dadosPedido(pedido, usuario), status, mensagem: mensagem || null }
    )
  }

  async boasVindas(usuario: Usuario) {
    await this.enviar(usuario, `Boas-vindas ao ${loja.nome}`, 'boas_vindas', {
      cliente: { nome: usuario.nome, email: usuario.email },
    })
  }

  async redefinirSenha(usuario: Usuario, token: string, validadeMinutos: number) {
    await this.enviar(usuario, `Redefinir sua senha no ${loja.nome}`, 'redefinir_senha', {
      cliente: { nome: usuario.nome, email: usuario.email },
      url: `${this.appUrl}/redefinir-senha/${token}`,
      validadeMinutos,
    })
  }
}
