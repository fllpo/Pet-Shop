import mail from '@adonisjs/mail/services/main'
import logger from '@adonisjs/core/services/logger'
import { signedUrlFor } from '@adonisjs/core/services/url_builder'
import env from '#start/env'
import loja from '#config/loja'
import { brl, linkWhatsapp } from '#utils/formatacao'
import type Pedido from '#models/pedido'
import type Usuario from '#models/usuario'
import type { StatusPedido } from '#constants/catalogo'

/** Quem recebe: um cliente com conta ou só um e-mail (avise-me de visitante) */
type Destinatario = { email: string; nome?: string | null }

/** Item mostrado nos e-mails de lembrete (carrinho, recompra, avise-me) */
export type ItemLembrete = {
  nome: string
  variacao: string | null
  preco: number
  url: string
}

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
      // Pix: a chave da loja e o WhatsApp para o comprovante (sem gateway de pagamento)
      pix:
        pedido.formaPagamento === 'pix' && !pedido.pago
          ? {
              chave: loja.chavePix,
              whatsapp: linkWhatsapp(
                loja.whatsapp,
                `Olá! Meu nome é ${usuario.primeiroNome} e acabei de fazer uma compra no site (pedido #${pedido.numero}, total ${brl(pedido.total)}). Segue o comprovante do pagamento.`
              ),
            }
          : null,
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
      entrega: {
        tipo: pedido.tipoEntrega,
        endereco: pedido.enderecoCompleto,
        diaSeguinte: pedido.entregaNoDiaSeguinte,
      },
      url: `${this.appUrl}/conta/pedidos/${pedido.id}`,
    }
  }

  /** Link de um clique para parar os lembretes (sem login, assinado) */
  linkDescadastro(usuarioId: string) {
    return signedUrlFor(
      'lembretes.sair',
      { id: usuarioId },
      { prefixUrl: this.appUrl, purpose: 'lembretes' }
    )
  }

  private async enviar(
    para: Destinatario,
    assunto: string,
    template: string,
    dados: Record<string, unknown>
  ) {
    try {
      const contexto = { ...dados, loja, appUrl: this.appUrl }
      await mail.send((message) => {
        message
          .from(this.remetente.address, this.remetente.name)
          .to(para.email, para.nome ?? undefined)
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

  /** Aviso para a equipe da loja (LOJA_EMAIL_PEDIDOS ou o e-mail da loja) */
  async novoPedidoLoja(pedido: Pedido, usuario: Usuario) {
    const para = env.get('LOJA_EMAIL_PEDIDOS') || loja.emailRemetente
    await this.enviar(
      { email: para, nome: loja.nome },
      `Pedido novo #${pedido.numero}: ${pedido.pagamentoNome}, R$ ${pedido.total.toFixed(2).replace('.', ',')}`,
      'novo_pedido_loja',
      {
        pedido: {
          ...this.dadosPedido(pedido, usuario),
          url: `${this.appUrl}/admin/pedidos/${pedido.id}`,
          observacoes: pedido.observacoes,
        },
        telefone: usuario.telefone,
        whatsappCliente: usuario.telefone
          ? `https://wa.me/55${usuario.telefone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')}`
          : null,
      }
    )
  }

  /** "Avise-me quando chegar": o produto voltou */
  async produtoDisponivel(para: Destinatario, item: ItemLembrete) {
    await this.enviar(para, `Chegou: ${item.nome}`, 'aviso_estoque', {
      item,
      rodapeNota: 'Você pediu para ser avisado quando este produto chegasse. Este é o único aviso.',
    })
  }

  async carrinhoAbandonado(usuario: Usuario, itens: ItemLembrete[]) {
    await this.enviar(usuario, 'Você esqueceu alguns itens no carrinho', 'carrinho_abandonado', {
      cliente: { nome: usuario.nome },
      itens,
      url: `${this.appUrl}/carrinho/recuperar`,
      descadastro: this.linkDescadastro(usuario.id),
    })
  }

  async lembreteRecompra(usuario: Usuario, pedido: Pedido, itens: ItemLembrete[]) {
    await this.enviar(usuario, 'A ração do seu pet deve estar acabando', 'lembrete_recompra', {
      cliente: { nome: usuario.nome },
      itens,
      numero: pedido.numero,
      url: `${this.appUrl}/conta/pedidos/${pedido.id}`,
      descadastro: this.linkDescadastro(usuario.id),
    })
  }
}
