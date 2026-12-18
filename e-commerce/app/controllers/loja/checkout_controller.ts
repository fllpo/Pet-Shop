import type { HttpContext } from '@adonisjs/core/http'
import { CarrinhoService } from '#services/carrinho_service'
import { PedidoService, ErroPedido } from '#services/pedido_service'
import { EnderecoService } from '#services/endereco_service'
import { EmailService } from '#services/email_service'
import { NotificacaoService } from '#services/notificacao_service'
import { checkoutValidator } from '#validators/pedido'
import loja from '#config/loja'

export default class CheckoutController {
  private carrinho = new CarrinhoService()
  private pedidos = new PedidoService()
  private enderecos = new EnderecoService()
  private emails = new EmailService()
  private notificacoes = new NotificacaoService()

  async create({ auth, session, view, response }: HttpContext) {
    const carrinho = await this.carrinho.obter(session)
    if (!carrinho.itens.length) {
      session.flash('aviso', 'Seu carrinho está vazio.')
      return response.redirect().toRoute('carrinho.index')
    }
    // Chegou no checkout e não finalizou: entra no lembrete de carrinho abandonado
    await this.carrinho.salvarCopia(session, auth.user!.id)
    const endereco = await this.enderecos.obterAtivo(auth.user!.id)
    return view.render('pages/loja/checkout', {
      carrinho,
      endereco,
      freteDomicilio: this.pedidos.calcularFrete(carrinho.subtotal, 'domicilio'),
      carrinhoQuantidade: carrinho.quantidade,
      freteGratisAPartirDe: loja.freteGratisAPartirDe,
    })
  }

  async store({ auth, request, session, response }: HttpContext) {
    // Na retirada, os campos de endereço (escondidos) são ignorados
    const corpo = request.all()
    if (corpo.tipoEntrega !== 'domicilio') delete corpo.endereco
    const dados = await checkoutValidator.validate(corpo)
    const usuario = auth.user!

    const carrinho = await this.carrinho.obter(session)
    if (carrinho.houveAjuste || !carrinho.itens.length) {
      session.flash(
        'aviso',
        'O estoque de alguns itens mudou. Confira o carrinho antes de finalizar.'
      )
      return response.redirect().toRoute('carrinho.index')
    }

    try {
      const pedido = await this.pedidos.criar(
        usuario.id,
        carrinho.itens.map((i) => ({ variacaoId: i.variacao.id, quantidade: i.quantidade })),
        {
          tipoEntrega: dados.tipoEntrega,
          formaPagamento: dados.formaPagamento,
          endereco: dados.tipoEntrega === 'domicilio' ? dados.endereco : null,
          observacoes: dados.observacoes,
        }
      )

      // Atualiza o cadastro com o que o cliente informou
      usuario.merge({ nome: dados.nome, telefone: dados.telefone })
      await usuario.save()
      if (dados.tipoEntrega === 'domicilio' && dados.endereco) {
        await this.enderecos.salvar(usuario.id, dados.endereco)
      }

      this.carrinho.limpar(session)
      await this.carrinho.apagarCopia(usuario.id)
      void this.emails.pedidoRecebido(pedido, usuario)
      void this.notificacoes.pedidoNovo(pedido, usuario)

      return response.redirect().toRoute('conta.pedidos.recebido', { id: pedido.id })
    } catch (error) {
      if (!(error instanceof ErroPedido)) throw error
      session.flash('erro', error.message)
      return response.redirect().toRoute('carrinho.index')
    }
  }
}
