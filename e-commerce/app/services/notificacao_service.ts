import logger from '@adonisjs/core/services/logger'
import env from '#start/env'
import { EmailService } from '#services/email_service'
import type Pedido from '#models/pedido'
import type Usuario from '#models/usuario'

type Enviar = (url: string, init: RequestInit) => Promise<Response>

/**
 * Avisa a equipe de um pedido novo: e-mail (LOJA_EMAIL_PEDIDOS) e, se
 * configurado, mensagem no Telegram, que chega como notificação no celular.
 * Falhas só vão para o log: o pedido do cliente já foi salvo.
 */
export class NotificacaoService {
  constructor(
    private emails = new EmailService(),
    private enviar: Enviar = (url, init) => fetch(url, init)
  ) {}

  async pedidoNovo(pedido: Pedido, usuario: Usuario) {
    await Promise.all([this.emails.novoPedidoLoja(pedido, usuario), this.telegram(pedido, usuario)])
  }

  /** Texto curto para a notificação do celular */
  mensagemTelegram(pedido: Pedido, usuario: Usuario) {
    const valor = pedido.total.toFixed(2).replace('.', ',')
    const itens = (pedido.itens ?? [])
      .map(
        (i) =>
          `• ${i.quantidade}x ${i.produtoNome}${i.variacaoDescricao ? ` (${i.variacaoDescricao})` : ''}`
      )
      .join('\n')
    const entrega = pedido.enderecoCompleto
      ? `Entrega${pedido.entregaNoDiaSeguinte ? ' NO DIA SEGUINTE' : ''}: ${pedido.enderecoCompleto}`
      : 'Retirada na loja'
    const appUrl = env.get('APP_URL').replace(/\/$/, '')
    return [
      `🛒 Pedido novo #${pedido.numero}: R$ ${valor}`,
      `${usuario.nome}${usuario.telefone ? ` · ${usuario.telefone}` : ''}`,
      `${pedido.pagamentoNome} · ${entrega}`,
      itens,
      `${appUrl}/admin/pedidos/${pedido.id}`,
    ].join('\n')
  }

  private async telegram(pedido: Pedido, usuario: Usuario) {
    const token = env.get('TELEGRAM_BOT_TOKEN')
    const chat = env.get('TELEGRAM_CHAT_ID')
    if (!token || !chat) return
    try {
      const resposta = await this.enviar(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chat,
          text: this.mensagemTelegram(pedido, usuario),
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!resposta.ok) logger.error({ status: resposta.status }, 'Telegram recusou o aviso')
    } catch (error) {
      logger.error({ err: error }, 'Falha ao avisar o pedido no Telegram')
    }
  }
}
