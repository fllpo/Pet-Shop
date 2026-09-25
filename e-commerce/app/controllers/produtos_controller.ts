import type { HttpContext } from '@adonisjs/core/http'
import { ProdutoService } from '#services/produto_service'
import { criarProdutoValidator } from '#validators/produto'

export default class ProdutosController {
  private produtoService = new ProdutoService()

  async index({ view, auth }: HttpContext) {
    try {
      const produtos = await this.produtoService.listarTodos()

      //const pagina = request.input('page', 1)
      //const limite = 8
      //const produtos = await this.produtoService.listarPaginado(pagina, limite)

      return view.render('pages/index', { produtos })
    } catch (error) {
      return view.render('pages/produtos/produtos', { produtos: [] })
    }
  }

  // Mostra um produto específico
  async show({ params, view, response }: HttpContext) {
    try {
      const produto = await this.produtoService.buscarPorID(params.id)

      if (!produto) {
        return view.render('pages/errors/not_found', {
          message: 'Produto não encontrado',
        })
      }
      return view.render('pages/produtos/produto_detalhe', { produto })
    } catch (error) {
      console.log(error)
      return response.redirect().back()
    }
  }

  /********************************* */
  /*
  async index({ view }: HttpContext) {
    try {
      const produtos = await this.produtoService.listarTodos()

      //const pagina = request.input('page', 1)
      //const limite = 8
      //const produtos = await this.produtoService.listarPaginado(pagina, limite)

      return view.render('pages/produtos/produtos', { produtos })
    } catch (error) {
      return view.render('pages/produtos/produtos', { produtos: [] })
    }
  }
*/
  async gerenciar({ view }: HttpContext) {
    try {
      const produtos = await this.produtoService.listarTodos()

      const produtosMargem = produtos.map((p) => {
        const custo = 0
        const margemPix = custo ? ((p.preco_pix - custo) / custo) * 100 : 0
        const margemCartao = custo ? ((p.preco_cartao - custo) / custo) * 100 : 0
        return {
          ...p.serialize(),
          margemPix,
          margemCartao,
        }
      })

      return view.render('pages/admin/produtos', {
        produtos: produtosMargem,
      })
    } catch (error) {
      console.log(error)
    }
  }

  async create({ view }: HttpContext) {
    return view.render('pages/produtos/criar_produto')
  }

  // Cria um novo produto OK
  async store({ request, response, auth }: HttpContext) {
    if (!auth.user || !auth.user.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Acesso negado',
      })
    }

    try {
      const dados = await request.validateUsing(criarProdutoValidator)

      const imagem = request.file('imagem', {
        size: '2mb',
        extnames: ['jpg', 'jpeg', 'png', 'webp'],
      })

      if (imagem && !imagem.isValid)
        return response.status(422).json({
          status: 'error',
          message: 'Arquivo inválido',
          erros: imagem.errors,
        })

      let nomeImagem
      try {
        nomeImagem = await this.produtoService.salvarImagem(imagem)
      } catch (error) {
        return response.status(500).json({
          status: 'error',
          message: 'Erro ao fazer upload da imagem',
        })
      }

      await this.produtoService.criar({
        marca: dados.nome,
        tipo: dados.tipo,
        animal: dados.animal,
        preco_pix: Number(dados.preco_pix),
        //preco_cartao: Number(dados.preco_cartao),
        peso_saco: Number(dados.peso_saco),
        quantidade: Number(dados.quantidade),
        imagem: nomeImagem || undefined,
      })

      return response.redirect().toRoute('produto.listar')
    } catch (error) {
      console.log(error)
      return response.redirect().back()
    }
  }

  // Mostra um produto específico
  /*async show({ params, view, response }: HttpContext) {
    try {
      const produto = await this.produtoService.buscarPorID(params.id)

      if (!produto) {
        return view.render('pages/errors/not_found', {
          message: 'Produto não encontrado',
        })
      }
      return view.render('pages/produtos/produto_detalhe', { produto })
    } catch (error) {
      console.log(error)
      return response.redirect().back()
    }
  }*/

  // TODO
  async edit({ params, view, response, auth }: HttpContext) {
    if (!auth.user || !auth.user.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Acesso negado',
      })
    }

    try {
      const produto = await this.produtoService.buscarPorID(params.id)

      if (!produto) {
        return view.render('pages/errors/not_found', { message: 'Produto não encontrado' })
      }
      return view.render('pages/produtos/editar_produto', { produto })
    } catch (error) {
      console.log(error)
      return response.redirect().back()
    }
  }

  async update({ params, request, response, session, auth }: HttpContext) {
    if (!auth.user || !auth.user.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Acesso negado',
      })
    }

    try {
      const produto = await this.produtoService.buscarPorID(params.id)

      if (!produto) {
        session.flash('error', 'Produto não encontrado')
        return response.redirect().toRoute('produto.listar')
      }

      const dados = request.only([
        'marca',
        'tipo',
        'sabor',
        'fase',
        'animal',
        'peso_saco',
        'quantidade',
        'preco_pix',
      ])

      const imagem = request.file('imagem', {
        size: '2mb',
        extnames: ['jpg', 'jpeg', 'png', 'webp'],
      })

      if (imagem && !imagem.isValid) {
        session.flash('error', 'Arquivo de imagem inválido')
        session.flashAll()
        return response.redirect().back()
      }

      let nomeImagem: string | null | undefined = produto.imagem

      if (imagem && imagem.isValid) {
        try {
          if (produto.imagem) {
            // Substitui a imagem antiga
            nomeImagem = await this.produtoService.substituirImagemProduto(produto.imagem, imagem)
          } else {
            // Salva uma nova imagem
            nomeImagem = await this.produtoService.salvarImagem(imagem)
          }
        } catch (error) {
          console.error('Erro ao processar imagem:', error)
          session.flash('error', 'Erro ao processar a imagem')
          session.flashAll()
          return response.redirect().back()
        }
      }

      await this.produtoService.atualizar(params.id, {
        marca: dados.marca,
        tipo: dados.tipo,
        sabor: dados.sabor,
        animal: dados.animal,
        fase: dados.fase,
        preco_pix: Number(dados.preco_pix),
        peso_saco: Number(dados.peso_saco),
        quantidade: Number(dados.quantidade),
        imagem: nomeImagem || undefined,
      })

      session.flash('success', 'Produto atualizado com sucesso!')
      return response.redirect().toRoute('produto.detalhe', { id: params.id })
    } catch (error) {
      console.error('Erro ao atualizar produto:', error)
      session.flash('error', 'Erro ao atualizar produto')
      session.flashAll()
      return response.redirect().back()
    }
  }

  async destroy({ params, response, auth }: HttpContext) {
    if (!auth.user || !auth.user.isAdmin) {
      return response.status(403).json({
        status: 'error',
        message: 'Acesso negado',
      })
    }

    try {
      const deletado = await this.produtoService.deletarProduto(params.id)

      if (!deletado) {
        return response.status(404).json({
          status: 'error',
          message: 'Produto não encontrado',
        })
      }

      return response.status(200).json({
        status: 'success',
        message: 'Produto deletado com sucesso',
      })
    } catch (error) {
      console.log(error)
      return response.status(500).json({
        status: 'error',
        message: 'Erro ao deletar produto',
      })
    }
  }
}
