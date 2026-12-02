import type { HttpContext } from '@adonisjs/core/http'
import { PedidoService } from '#services/pedido_service'
import { CarrinhoService } from '#services/carrinho_service'
import { EnderecoService } from '#services/endereco_service'
import mail from '@adonisjs/mail/services/main'
export default class PedidosController {
  private pedidoService = new PedidoService()
  private carrinhoService = new CarrinhoService()
  private enderecoService = new EnderecoService()

  async checkout({ view, session, auth }: HttpContext) {
    const carrinho = this.carrinhoService.obterCarrinho(session)
    const subtotal = this.carrinhoService.calcularTotal(carrinho)
    const usuario = auth.user!
    const endereco = await this.enderecoService.obterEndereco(usuario.id)

    /*
    if (carrinho.length === 0) {
      return view.render('pages/carrinho/vazio')
    }*/

    let frete = 0
    //let prazoEntrega = 0

    if (endereco?.cep) {
      const freteInfo = await this.pedidoService.calcularFrete(subtotal)
      if (freteInfo) {
        frete = freteInfo.valor
        //prazoEntrega = freteInfo.prazo
      }
    }

    const total = subtotal + frete

    return view.render('pages/pedidos/checkout', {
      carrinho,
      subtotal,
      frete,
      //prazoEntrega,
      total,
      usuario,
      endereco,
    })
  }

  // Finalizar pedido
  async finalizar({ request, response, session, auth }: HttpContext) {
    try {
      const usuario = auth.user

      if (!usuario) {
        return response.status(401).json({
          status: 'error',
          message: 'Usuário não autenticado',
        })
      }

      const carrinho = this.carrinhoService.obterCarrinho(session)

      const endereco = {
        cep: request.input('cep'),
        logradouro: request.input('logradouro'),
        numero: String(request.input('numero')),
        bairro: request.input('bairro'),
        cidade: request.input('cidade'),
        estado: request.input('estado'),
        complemento: request.input('complemento'),
      }

      if (carrinho.length === 0) {
        return response.status(400).json({
          status: 'error',
          message: 'Carrinho vazio',
        })
      }

      // Criar pedido usando endereço do usuário
      const pedido = await this.pedidoService.criarPedido(usuario.id, carrinho, {
        cep: endereco.cep,
        logradouro: endereco.logradouro,
        numero: endereco.numero,
        bairro: endereco.bairro,
        cidade: endereco.cidade,
        estado: endereco.estado,
        complemento: endereco.complemento,
      })

      // enviar e-mail
      try {
        await pedido.load('itens', (query) => query.preload('produto'))

        const dadosPedido = {
          id: pedido.id,
          total: pedido.total,
          endereco,
          itens: pedido.itens.map((item) => ({
            nome: `${item.produto.marca} ${item.produto.tipo ?? ''}`,
            quantidade: item.quantidade,
            preco: item.produto.preco_pix,
          })),
        }

        await mail.send((message) => {
          message
            .from('"Lipe Show" <contato.fellipeoliveira@gmail.com>')
            .to(usuario.email, usuario.nome)
            .subject('Pedido confirmado!')
            .embed('public/images/logo-horizontal.png', 'logo')
            .htmlView('emails/pedido_confirmado', {
              usuario,
              pedido: dadosPedido,
              urlPedido: `${process.env.APP_URL}/pedidos/${pedido.id}`,
            })
        })
      } catch (e) {
        console.error('Falha ao enviar e-mail:', e)
      }

      // Limpar carrinho
      this.carrinhoService.limpar(session)

      return response.redirect().toRoute('pedidos.sucesso', { id: pedido.id })
    } catch (error: any) {
      return response.status(500).json({
        status: 'error',
        message: error.message,
      })
    }
  }

  // Página de sucesso
  async sucesso({ params, view, auth }: HttpContext) {
    const pedido = await this.pedidoService.buscarPorId(params.id)
    const usuario = auth.user

    if (!pedido) {
      return view.render('pages/errors/not_found', {
        message: 'Pedido não encontrado',
      })
    }

    return view.render('pages/pedidos/sucesso', { pedido, usuario })
  }

  // Listar pedidos do usuário
  async meusPedidos({ view, auth }: HttpContext) {
    const usuario = auth.user

    if (!usuario) {
      return view.render('pages/errors/unauthorized')
    }

    const pedidos = await this.pedidoService.listarPorUsuario(usuario.id)

    return view.render('pages/pedidos/meus_pedidos', { pedidos })
  }

  // Detalhes do pedido
  async show({ params, view, auth, response }: HttpContext) {
    const pedido = await this.pedidoService.buscarPorId(params.id)

    if (!pedido) {
      return view.render('pages/errors/not_found', {
        message: 'Pedido não encontrado',
      })
    }

    // Verificar se o pedido é do usuário (ou se é admin)
    const usuario = auth.user
    if (pedido.usuarioId !== usuario?.id && !usuario?.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Você não tem permissão para ver este pedido',
      })
    }

    return view.render('pages/pedidos/detalhes', { pedido })
  }

  // Cancelar pedido
  async cancelar({ params, response, auth }: HttpContext) {
    try {
      const usuario = auth.user

      if (!usuario) {
        return response.status(401).json({
          status: 'error',
          message: 'Usuário não autenticado',
        })
      }

      await this.pedidoService.cancelar(params.id, usuario.id)

      return response.status(200).json({
        status: 'success',
        message: 'Pedido cancelado com sucesso',
      })
    } catch (error: any) {
      return response.status(400).json({
        status: 'error',
        message: error.message,
      })
    }
  }

  // ========== ROTAS ADMIN ==========

  // Listar todos os pedidos (admin)
  async listarTodos({ view, auth, response }: HttpContext) {
    if (!auth.user || !auth.user.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Acesso negado',
      })
    }

    const pedidos = await this.pedidoService.listarTodos()
    return view.render('pages/admin/pedidos', { pedidos })
  }

  // Atualizar status do pedido (admin)
  async atualizarStatus({ params, request, response, auth }: HttpContext) {
    if (!auth.user || !auth.user.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Acesso negado',
      })
    }

    try {
      const { status } = request.only(['status'])
      await this.pedidoService.atualizarStatus(params.id, status)

      return response.status(200).json({
        status: 'success',
        message: 'Status atualizado com sucesso',
      })
    } catch (error: any) {
      return response.status(400).json({
        status: 'error',
        message: error.message,
      })
    }
  }
}
