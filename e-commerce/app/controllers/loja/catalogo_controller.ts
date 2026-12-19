import type { HttpContext } from '@adonisjs/core/http'
import { semVazios } from '#utils/formatacao'
import { ProdutoService, type FiltrosCatalogo } from '#services/produto_service'
import { SecoesService } from '#services/secoes_service'
import { filtrosCatalogoValidator } from '#validators/catalogo'
import loja from '#config/loja'
import { PETS } from '#constants/catalogo'
import type Produto from '#models/produto'
import { VitrineService } from '#services/vitrine_service'

export default class CatalogoController {
  private produtos = new ProdutoService()
  private secoes = new SecoesService()
  private vitrine = new VitrineService()

  /** Lê os filtros da URL; se algo vier inválido, mostra o catálogo sem filtros */
  private async filtros(qs: Record<string, unknown>): Promise<FiltrosCatalogo> {
    try {
      const f = await filtrosCatalogoValidator.validate(semVazios(qs))
      return {
        q: f.q ?? undefined,
        categoria: f.categoria ?? undefined,
        pet: f.pet ?? undefined,
        ofertas: f.ofertas ?? false,
        ordem: f.ordem ?? 'relevancia',
        pagina: f.page ?? 1,
      }
    } catch {
      return { ordem: 'relevancia', pagina: 1 }
    }
  }

  async index({ request, view }: HttpContext) {
    return this.listar(view, await this.filtros(request.qs()))
  }

  /** /categorias/:slug é um atalho para /produtos?categoria=slug */
  async categoria({ params, request, view, response }: HttpContext) {
    const { categoriasVisiveis } = await this.secoes.obter()
    if (!categoriasVisiveis.some((c) => c.slug === params.slug)) {
      return response.redirect().toRoute('catalogo.index')
    }
    return this.listar(view, { ...(await this.filtros(request.qs())), categoria: params.slug })
  }

  private async listar(view: HttpContext['view'], filtros: FiltrosCatalogo) {
    const { categoriasVisiveis: categorias } = await this.secoes.obter()
    const produtos = await this.produtos.catalogo(filtros)
    const categoriaAtual = categorias.find((c) => c.slug === filtros.categoria) ?? null

    // Filtros ativos que vão na URL (sem a página)
    const ativos: Record<string, string | number | undefined> = {
      q: filtros.q,
      categoria: filtros.categoria,
      pet: filtros.pet,
      ofertas: filtros.ofertas ? 1 : undefined,
      ordem: filtros.ordem !== 'relevancia' ? filtros.ordem : undefined,
    }
    const url = (sem: string) => {
      const qs = Object.entries({ ...ativos, [sem]: undefined }).filter(([, v]) => v !== undefined)
      return '/produtos' + (qs.length ? '?' + new URLSearchParams(qs as [string, string][]) : '')
    }

    const chips = [
      filtros.q && { rotulo: `"${filtros.q}"`, url: url('q') },
      categoriaAtual && { rotulo: categoriaAtual.nome, url: url('categoria') },
      filtros.pet && { rotulo: PETS[filtros.pet].nome, url: url('pet') },
      filtros.ofertas && { rotulo: 'Em oferta', url: url('ofertas') },
    ].filter(Boolean)

    produtos
      .baseUrl('/produtos')
      .queryString(Object.fromEntries(Object.entries(ativos).filter(([, v]) => v !== undefined)))

    const paraPet = filtros.pet ? `para ${PETS[filtros.pet].nome.toLowerCase()}` : null
    const titulo = filtros.q
      ? `Resultados para "${filtros.q}"`
      : [categoriaAtual?.nome ?? (filtros.ofertas ? 'Ofertas' : 'Produtos'), paraPet]
          .filter(Boolean)
          .join(' ')

    return view.render('pages/loja/catalogo', {
      produtos,
      categorias,
      filtros,
      categoriaAtual,
      chips,
      titulo,
    })
  }

  async show({ params, request, view, response }: HttpContext) {
    const produto = await this.produtos.buscarPorSlug(params.slug)
    if (!produto) return response.status(404).send(await view.render('pages/errors/not_found'))

    const variacoes = produto.variacoesAtivas
    const pedida = variacoes.find((v) => v.id === request.qs().v)
    const selecionada = pedida ?? produto.variacaoPrincipal ?? variacoes[0]

    const relacionados = await this.produtos.relacionados(produto)

    // Galeria: com duas ou mais fotos de variação, a foto principal sai (costuma
    // ser a mesma imagem de uma delas). Ela continua valendo para variação sem foto.
    // Clicar numa foto de variação seleciona a variação (resources/js/variacoes.js).
    const fotosVariacoes = produto.fotosDasVariacoes
    const fotos =
      fotosVariacoes.length > 1
        ? fotosVariacoes
        : [
            { url: produto.imagemUrl, variacaoId: null, rotulo: null },
            ...fotosVariacoes.filter((f) => f.url !== produto.imagemUrl),
          ]
    const fotoPrincipal = selecionada?.imagemUrl ?? produto.imagemUrl

    const descricao = produto.descricao
      ? produto.descricao.slice(0, 155)
      : [produto.marca, produto.categoria?.nome, produto.petsNome].filter(Boolean).join(' · ')

    return view.render('pages/loja/produto', {
      produto,
      selecionada,
      relacionados,
      fotos,
      fotoPrincipal,
      // Prévia do link no WhatsApp/Instagram e evento das estatísticas
      og: {
        tipo: 'product',
        titulo: produto.nome,
        descricao: descricao || loja.descricao,
        imagem: this.vitrine.urlFotoCompartilhar(selecionada?.imagem ?? produto.imagem),
        preco: selecionada?.preco ?? null,
        disponivel: (selecionada?.estoque ?? 0) > 0,
      },
      eventoAnalytics: selecionada
        ? {
            tipo: 'view_item',
            valor: selecionada.preco,
            itens: [
              {
                id: selecionada.sku || selecionada.id,
                nome: produto.nome,
                preco: selecionada.preco,
              },
            ],
          }
        : null,
      valoresPorOpcao: this.valoresPorOpcao(produto),
      dadosVariacoes: {
        opcoes: produto.opcoes,
        parcelas: loja.parcelas,
        selecionada: selecionada?.id ?? null,
        variacoes: variacoes.map((v) => ({
          id: v.id,
          atributos: v.atributos,
          preco: v.preco,
          precoCartao: v.precoNoCartao,
          precoAntigo: v.descontoPercentual ? v.precoAntigo : null,
          estoque: v.estoque,
          imagem: v.imagemUrl ?? produto.imagemUrl,
          sku: v.sku,
        })),
      },
    })
  }

  /** { Fase: ['Filhote', 'Adulto'], Peso: ['3 kg', '15 kg'] } na ordem cadastrada */
  private valoresPorOpcao(produto: Produto) {
    return produto.opcoes.map((opcao) => ({
      nome: opcao,
      valores: [...new Set(produto.variacoesAtivas.map((v) => v.atributos[opcao]).filter(Boolean))],
    }))
  }
}
