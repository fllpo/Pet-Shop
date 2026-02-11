import Pedido from '#models/pedido'
import Usuario from '#models/usuario'
import PedidoItem from '#models/pedido_item'
import { CarrinhoService, type ItemCarrinho } from './carrinho_service.js'

export class PedidoService {
  private carrinhoService = new CarrinhoService()

  async calcularFrete(preco: number) {
    console.log('Calculando frete para preço:', preco)
    if (preco < 100) {
      return {
        valor: 15,
      }
    } else
      return {
        valor: 0,
      }
  }

  // Criar pedido a partir do carrinho
  async criarPedido(
    usuarioId: string,
    carrinho: ItemCarrinho[],
    enderecoEntrega: {
      cep: string
      logradouro: string
      numero: string
      bairro: string
      cidade: string
      estado: string
      complemento?: string
    },
    observacoes?: string
  ) {
    if (carrinho.length === 0) {
      throw new Error('Carrinho vazio')
    }

    const subtotal = this.carrinhoService.calcularTotal(carrinho)

    const freteInfo = await this.calcularFrete(subtotal)
    const valorFrete = freteInfo?.valor || 0

    const total = subtotal + valorFrete

    // Criar pedido
    const pedido = await Pedido.create({
      usuarioId,
      subtotal,
      frete: valorFrete,
      total,
      status: 'pendente',
      enderecoCep: enderecoEntrega.cep,
      enderecoLogradouro: enderecoEntrega.logradouro,
      enderecoNumero: enderecoEntrega.numero,
      enderecoBairro: enderecoEntrega.bairro,
      enderecoCidade: enderecoEntrega.cidade,
      enderecoEstado: enderecoEntrega.estado,
      enderecoComplemento: enderecoEntrega.complemento || null,
      observacoes: observacoes || null,
    })

    // Criar itens do pedido
    for (const item of carrinho) {
      await PedidoItem.create({
        pedidoId: pedido.id,
        produtoId: item.produto_id,
        produtoNome: item.nome,
        precoUnitario: item.preco,
        quantidade: item.quantidade,
        subtotal: item.subtotal,
      })
    }

    return pedido
  }

  // Listar pedidos do usuário
  async listarPorUsuario(usuarioId: string) {
    return await Pedido.query()
      .where('usuarioId', usuarioId)
      .preload('itens')
      .orderBy('createdAt', 'desc')
  }

  // Listar todos os pedidos (admin) com nomes dos usuários
  async listarTodos() {
    const pedidos = await Pedido.query().preload('itens').orderBy('createdAt', 'desc')

    // Buscar nomes dos usuários em uma única query
    const usuarioIds = [...new Set(pedidos.map((p) => p.usuarioId))]
    const usuarios = await Usuario.query().whereIn('id', usuarioIds).select('id', 'nome')
    const usuariosMap = new Map(usuarios.map((u) => [u.id, u.nome]))

    // Adicionar nome do usuário a cada pedido
    for (const pedido of pedidos) {
      ;(pedido as any).nomeUsuario = usuariosMap.get(pedido.usuarioId) || 'Usuário não encontrado'
    }

    return pedidos
  }

  // Buscar pedido por ID
  async buscarPorId(id: string) {
    return await Pedido.query().where('id', id).preload('itens').first()
  }

  // Atualizar status do pedido (admin)
  async atualizarStatus(
    id: string,
    novoStatus: 'pendente' | 'em_separacao' | 'em_transito' | 'entregue' | 'cancelado'
  ) {
    const pedido = await Pedido.find(id)

    if (!pedido) {
      throw new Error('Pedido não encontrado')
    }

    pedido.status = novoStatus
    await pedido.save()

    return pedido
  }

  // Cancelar pedido
  async cancelar(id: string, usuarioId: string) {
    const pedido = await Pedido.find(id)

    if (!pedido) {
      throw new Error('Pedido não encontrado')
    }

    if (pedido.usuarioId !== usuarioId) {
      throw new Error('Você não tem permissão para cancelar este pedido')
    }

    if (pedido.status === 'entregue') {
      throw new Error('Não é possível cancelar um pedido já entregue')
    }

    pedido.status = 'cancelado'
    await pedido.save()

    return pedido
  }
}
