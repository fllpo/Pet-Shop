import { SecoesService } from '#services/secoes_service'
import db from '@adonisjs/lucid/services/db'
import Pedido from '#models/pedido'
import PedidoItem from '#models/pedido_item'
import ProdutoVariacao from '#models/produto_variacao'
import loja from '#config/loja'
import {
  FORMAS_PAGAMENTO,
  STATUS_PEDIDO_SLUGS,
  TIPOS_ENTREGA,
  pagamentoAceitaEntrega,
  type FormaPagamento,
  type StatusPedido,
  type TipoEntrega,
} from '#constants/catalogo'
import type { DadosEndereco } from '#services/endereco_service'

export class ErroPedido extends Error {}

export type DadosCheckout = {
  tipoEntrega: TipoEntrega
  formaPagamento: FormaPagamento
  endereco?: DadosEndereco | null
  observacoes?: string | null
}

export type ItemPedidoEntrada = { variacaoId: string; quantidade: number }

export type FiltrosPedidosAdmin = {
  status?: StatusPedido
  q?: string
  pagina?: number
}

/** Transições que devolvem os produtos ao estoque */
const STATUS_QUE_DEVOLVEM_ESTOQUE: StatusPedido[] = ['cancelado']

export class PedidoService {
  private secoes = new SecoesService()

  /** Entrega grátis acima do valor configurado; retirada nunca paga */
  calcularFrete(subtotal: number, tipoEntrega: TipoEntrega) {
    if (tipoEntrega === 'retirada') return 0
    return subtotal >= loja.freteGratisAPartirDe ? 0 : loja.taxaEntrega
  }

  /**
   * Cria o pedido numa transação: trava as variações (FOR UPDATE), confere
   * estoque, grava os itens com preço do banco e baixa o estoque.
   */
  async criar(usuarioId: string, itens: ItemPedidoEntrada[], dados: DadosCheckout) {
    if (!itens.length) throw new ErroPedido('Seu carrinho está vazio.')
    const { formasPagamento } = await this.secoes.obter()
    if (!formasPagamento.includes(dados.formaPagamento)) {
      throw new ErroPedido('Esta forma de pagamento não está disponível no momento.')
    }
    if (!pagamentoAceitaEntrega(dados.formaPagamento, dados.tipoEntrega)) {
      throw new ErroPedido(
        `"${FORMAS_PAGAMENTO[dados.formaPagamento].nome}" não vale para "${TIPOS_ENTREGA[dados.tipoEntrega].nome}". Escolha outra forma de pagamento.`
      )
    }
    if (dados.tipoEntrega === 'domicilio' && !dados.endereco) {
      throw new ErroPedido('Informe o endereço de entrega.')
    }

    return db.transaction(async (trx) => {
      const ids = itens.map((i) => i.variacaoId)
      const variacoes = await ProdutoVariacao.query({ client: trx })
        .whereIn('id', ids)
        .forUpdate()
        .preload('produto')
      const porId = new Map(variacoes.map((v) => [v.id, v]))

      let subtotal = 0
      const linhas: Partial<PedidoItem>[] = []

      for (const item of itens) {
        const variacao = porId.get(item.variacaoId)
        if (!variacao || !variacao.ativo || !variacao.produto?.ativo) {
          throw new ErroPedido('Um dos produtos do carrinho não está mais disponível.')
        }
        if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
          throw new ErroPedido('Quantidade inválida no carrinho.')
        }
        if (variacao.estoque < item.quantidade) {
          const nome = [variacao.produto.nome, variacao.descricao].filter(Boolean).join(' - ')
          throw new ErroPedido(`Estoque insuficiente para ${nome}. Restam ${variacao.estoque}.`)
        }

        const preco = dados.formaPagamento === 'cartao' ? variacao.precoNoCartao : variacao.preco
        const totalItem = Math.round(preco * item.quantidade * 100) / 100
        subtotal += totalItem

        linhas.push({
          produtoId: variacao.produtoId,
          variacaoId: variacao.id,
          produtoNome: variacao.produto.nome,
          produtoMarca: variacao.produto.marca,
          variacaoDescricao: variacao.descricao || null,
          produtoImagem: variacao.imagem ?? variacao.produto.imagem,
          precoUnitario: preco,
          quantidade: item.quantidade,
          subtotal: totalItem,
        })

        variacao.estoque -= item.quantidade
        await variacao.useTransaction(trx).save()
      }

      subtotal = Math.round(subtotal * 100) / 100
      const frete = this.calcularFrete(subtotal, dados.tipoEntrega)
      const endereco = dados.tipoEntrega === 'domicilio' ? dados.endereco! : null

      const pedido = await Pedido.create(
        {
          usuarioId,
          subtotal,
          frete,
          total: subtotal + frete,
          status: 'aguardando',
          tipoEntrega: dados.tipoEntrega,
          formaPagamento: dados.formaPagamento,
          pago: false,
          enderecoCep: endereco?.cep ?? null,
          enderecoLogradouro: endereco?.logradouro ?? null,
          enderecoNumero: endereco?.numero ?? null,
          enderecoBairro: endereco?.bairro ?? null,
          enderecoCidade: endereco?.cidade ?? null,
          enderecoEstado: endereco?.estado ?? null,
          enderecoComplemento: endereco?.complemento || null,
          observacoes: dados.observacoes || null,
        },
        { client: trx }
      )

      await pedido.related('itens').createMany(linhas)
      await pedido.refresh()
      await pedido.load('itens')
      return pedido
    })
  }

  // ------------------------------------------------------------ cliente

  async listarDoUsuario(usuarioId: string) {
    return Pedido.query()
      .where('usuario_id', usuarioId)
      .preload('itens')
      .orderBy('created_at', 'desc')
  }

  /** Pedido do próprio cliente (nunca de outro usuário) */
  async buscarDoUsuario(id: string, usuarioId: string) {
    return Pedido.query().where('id', id).where('usuario_id', usuarioId).preload('itens').first()
  }

  async cancelarPeloCliente(pedido: Pedido) {
    if (!pedido.podeSerCancelado) {
      throw new ErroPedido('Este pedido já está em andamento. Fale com a loja pelo WhatsApp.')
    }
    return this.atualizarStatus(pedido, 'cancelado')
  }

  // -------------------------------------------------------------- painel

  async listarAdmin(filtros: FiltrosPedidosAdmin) {
    const query = Pedido.query().preload('usuario').preload('itens').orderBy('created_at', 'desc')

    if (filtros.status) query.where('status', filtros.status)
    if (filtros.q) {
      const termo = filtros.q.trim().replace(/^#/, '')
      query.where((q) => {
        if (/^\d+$/.test(termo)) q.where('numero', Number(termo))
        q.orWhereHas('usuario', (u) =>
          u.whereILike('nome', `%${termo}%`).orWhereILike('email', `%${termo}%`)
        )
      })
    }

    return query.paginate(filtros.pagina ?? 1, 20)
  }

  async contagemPorStatus() {
    const linhas = await db.from('pedidos').select('status').count('* as total').groupBy('status')
    const contagem = Object.fromEntries(STATUS_PEDIDO_SLUGS.map((s) => [s, 0])) as Record<
      StatusPedido,
      number
    >
    for (const linha of linhas) contagem[linha.status as StatusPedido] = Number(linha.total)
    return contagem
  }

  async buscarParaAdmin(id: string) {
    return Pedido.query().where('id', id).preload('itens').preload('usuario').first()
  }

  /**
   * Muda o status. Ao cancelar, devolve os itens ao estoque (uma única vez);
   * confirmar marca como pago.
   */
  async atualizarStatus(pedido: Pedido, status: StatusPedido, observacaoInterna?: string | null) {
    const anterior = pedido.status
    if (anterior === 'cancelado' && status !== 'cancelado') {
      throw new ErroPedido('Pedidos cancelados não podem ser reabertos.')
    }

    await db.transaction(async (trx) => {
      pedido.useTransaction(trx)

      if (STATUS_QUE_DEVOLVEM_ESTOQUE.includes(status) && anterior !== status) {
        const itens = await PedidoItem.query({ client: trx }).where('pedido_id', pedido.id)
        for (const item of itens) {
          if (!item.variacaoId) continue
          await ProdutoVariacao.query({ client: trx })
            .where('id', item.variacaoId)
            .increment('estoque', item.quantidade)
        }
      }

      pedido.status = status
      // Pix é confirmado antes da separação; cartão e loja são pagos na entrega/retirada
      const confirmadoOuDepois = !['aguardando', 'cancelado'].includes(status)
      if ((confirmadoOuDepois && pedido.formaPagamento === 'pix') || status === 'concluido') {
        pedido.pago = true
      }
      if (observacaoInterna !== undefined) pedido.observacaoInterna = observacaoInterna || null
      await pedido.save()
    })

    return { pedido, mudou: anterior !== status }
  }
}
