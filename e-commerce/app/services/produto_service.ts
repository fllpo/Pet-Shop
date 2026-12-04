import db from '@adonisjs/lucid/services/db'
import type { MultipartFile } from '@adonisjs/core/bodyparser'
import Categoria from '#models/categoria'
import Produto from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'
import PedidoItem from '#models/pedido_item'
import { ImagemService } from '#services/imagem_service'
import { SecoesService } from '#services/secoes_service'
import { slugify } from '#utils/formatacao'
import { ESTOQUE_BAIXO, PRODUTOS_POR_PAGINA, type Pet } from '#constants/catalogo'
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'

export type FiltrosCatalogo = {
  q?: string
  categoria?: string
  pet?: Pet
  ofertas?: boolean
  ordem?: 'relevancia' | 'menor_preco' | 'maior_preco' | 'novidades'
  pagina?: number
}

export type FiltrosAdmin = {
  q?: string
  categoria?: string
  situacao?: 'visiveis' | 'ocultos' | 'estoque_baixo' | 'sem_estoque'
  pagina?: number
}

export type DadosVariacao = {
  id?: string | null
  sku?: string | null
  atributos: Record<string, string>
  preco: number
  precoCartao?: number | null
  precoAntigo?: number | null
  estoque: number
  ativo: boolean
  imagem?: MultipartFile | null
}

export type DadosProduto = {
  nome: string
  marca?: string | null
  categoriaId?: number | null
  pet?: Pet | null
  descricao?: string | null
  opcoes: string[]
  detalhes: Record<string, string>
  ativo: boolean
  destaque: boolean
  imagem?: MultipartFile | null
  variacoes: DadosVariacao[]
}

type QueryProduto = ModelQueryBuilderContract<typeof Produto>

/** SQL do menor preço entre as variações ativas (para ordenar e filtrar) */
const PRECO_MINIMO = `(SELECT MIN(v.preco) FROM produto_variacoes v WHERE v.produto_id = produtos.id AND v.ativo = true)`

export class ProdutoService {
  private imagens = new ImagemService()
  private secoes = new SecoesService()

  // ---------------------------------------------------------------- loja

  async categorias() {
    return Categoria.query().orderBy('ordem')
  }

  private comVariacoesAtivas(query: QueryProduto) {
    return query
      .where('produtos.ativo', true)
      .whereHas('variacoes', (v) => v.where('ativo', true))
      .preload('variacoes', (v) => v.where('ativo', true))
      .preload('categoria')
  }

  /**
   * Base das listagens da loja: produtos visíveis com variações ativas, sem os
   * de categorias ou pets escondidos no painel (Seções da loja).
   */
  private async listagemLoja(query: QueryProduto = Produto.query()) {
    const { categoriasOcultasIds, petsOcultos } = await this.secoes.obter()
    const base = this.comVariacoesAtivas(query)
    if (categoriasOcultasIds.length) {
      base.where((q) =>
        q
          .whereNull('produtos.categoria_id')
          .orWhereNotIn('produtos.categoria_id', categoriasOcultasIds)
      )
    }
    if (petsOcultos.length) {
      base.where((q) => q.whereNull('produtos.pet').orWhereNotIn('produtos.pet', petsOcultos))
    }
    // Embrulhado num objeto: um query builder "aguardado" seria executado
    return { query: base }
  }

  /** Catálogo da loja com busca, filtros, ordenação e paginação */
  async catalogo(filtros: FiltrosCatalogo) {
    const { query } = await this.listagemLoja(Produto.query().select('produtos.*'))

    if (filtros.q) {
      const termo = `%${filtros.q.trim()}%`
      query.where((q) => q.whereILike('produtos.nome', termo).orWhereILike('produtos.marca', termo))
    }
    if (filtros.categoria) {
      query.whereHas('categoria', (c) => c.where('slug', filtros.categoria!))
    }
    if (filtros.pet) {
      query.where('produtos.pet', filtros.pet)
    }
    if (filtros.ofertas) {
      query.whereHas('variacoes', (v) =>
        v.where('ativo', true).whereNotNull('preco_antigo').whereRaw('preco_antigo > preco')
      )
    }

    switch (filtros.ordem) {
      case 'menor_preco':
        query.orderByRaw(`${PRECO_MINIMO} ASC`)
        break
      case 'maior_preco':
        query.orderByRaw(`${PRECO_MINIMO} DESC`)
        break
      case 'novidades':
        query.orderBy('produtos.created_at', 'desc')
        break
      default:
        query.orderBy('produtos.destaque', 'desc').orderBy('produtos.nome', 'asc')
    }

    return query.paginate(filtros.pagina ?? 1, PRODUTOS_POR_PAGINA)
  }

  /** Produtos marcados como destaque (ou os mais recentes, se não houver) */
  async destaques(limite = 8) {
    const { query: comDestaque } = await this.listagemLoja()
    const destaques = await comDestaque
      .where('destaque', true)
      .orderBy('updated_at', 'desc')
      .limit(limite)
    if (destaques.length) return destaques
    const { query: recentes } = await this.listagemLoja()
    return recentes.orderBy('created_at', 'desc').limit(limite)
  }

  async buscarPorSlug(slug: string) {
    return this.comVariacoesAtivas(Produto.query()).where('slug', slug).first()
  }

  async relacionados(produto: Produto, limite = 4) {
    const { query } = await this.listagemLoja()
    return query
      .whereNot('produtos.id', produto.id)
      .where((q) => {
        if (produto.categoriaId) q.where('categoria_id', produto.categoriaId)
        if (produto.pet) q.orWhere('pet', produto.pet)
      })
      .orderByRaw('random()')
      .limit(limite)
  }

  // --------------------------------------------------------------- painel

  async listarAdmin(filtros: FiltrosAdmin) {
    const query = Produto.query().preload('variacoes').preload('categoria').orderBy('nome')

    if (filtros.q) {
      const termo = `%${filtros.q.trim()}%`
      query.where((q) =>
        q
          .whereILike('nome', termo)
          .orWhereILike('marca', termo)
          .orWhereHas('variacoes', (v) => v.whereILike('sku', termo))
      )
    }
    if (filtros.categoria) {
      query.whereHas('categoria', (c) => c.where('slug', filtros.categoria!))
    }

    const estoque = `(SELECT COALESCE(SUM(v.estoque), 0) FROM produto_variacoes v WHERE v.produto_id = produtos.id AND v.ativo = true)`
    switch (filtros.situacao) {
      case 'visiveis':
        query.where('ativo', true)
        break
      case 'ocultos':
        query.where('ativo', false)
        break
      case 'estoque_baixo':
        query.whereRaw(`${estoque} BETWEEN 1 AND ?`, [ESTOQUE_BAIXO])
        break
      case 'sem_estoque':
        query.whereRaw(`${estoque} = 0`)
        break
    }

    return query.paginate(filtros.pagina ?? 1, 20)
  }

  async estatisticasAdmin() {
    const [linha] = await db
      .rawQuery(
        `
      WITH estoque AS (
        SELECT p.id, p.ativo, COALESCE(SUM(v.estoque) FILTER (WHERE v.ativo), 0) AS total
          FROM produtos p
          LEFT JOIN produto_variacoes v ON v.produto_id = p.id
         GROUP BY p.id
      )
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE ativo)::int AS visiveis,
             COUNT(*) FILTER (WHERE total BETWEEN 1 AND ?)::int AS estoque_baixo,
             COUNT(*) FILTER (WHERE total = 0)::int AS sem_estoque
        FROM estoque
      `,
        [ESTOQUE_BAIXO]
      )
      .then((r) => r.rows)
    return linha as { total: number; visiveis: number; estoque_baixo: number; sem_estoque: number }
  }

  async buscarParaEdicao(id: string) {
    return Produto.query().where('id', id).preload('variacoes').preload('categoria').first()
  }

  /**
   * Cria ou atualiza um produto e sincroniza as variações:
   * as enviadas com id são atualizadas, as sem id são criadas e as que
   * sumiram do formulário são apagadas.
   */
  async salvar(produtoExistente: Produto | null, dados: DadosProduto) {
    const novasImagens: string[] = []
    const imagensParaRemover: string[] = []

    try {
      const salvo = await db.transaction(async (trx) => {
        const produto = produtoExistente ?? new Produto()
        produto.useTransaction(trx)

        produto.merge({
          nome: dados.nome,
          marca: dados.marca || null,
          categoriaId: dados.categoriaId ?? null,
          pet: dados.pet ?? null,
          descricao: dados.descricao || null,
          opcoes: dados.opcoes,
          detalhes: dados.detalhes,
          ativo: dados.ativo,
          destaque: dados.destaque,
        })

        if (!produtoExistente || !produto.slug) {
          produto.slug = await this.slugUnico(dados.nome, trx)
        }

        if (dados.imagem) {
          const nome = await this.imagens.salvar(dados.imagem, 'produtos')
          novasImagens.push(nome)
          if (produto.imagem) imagensParaRemover.push(produto.imagem)
          produto.imagem = nome
        }

        await produto.save()

        const atuais = produtoExistente
          ? await ProdutoVariacao.query({ client: trx }).where('produto_id', produto.id)
          : []
        const porId = new Map(atuais.map((v) => [v.id, v]))
        const mantidas = new Set<string>()

        for (const [ordem, item] of dados.variacoes.entries()) {
          const variacao = (item.id && porId.get(item.id)) || new ProdutoVariacao()
          variacao.useTransaction(trx)

          variacao.merge({
            produtoId: produto.id,
            sku: item.sku || null,
            atributos: item.atributos,
            preco: item.preco,
            precoCartao: item.precoCartao ?? null,
            precoAntigo: item.precoAntigo ?? null,
            estoque: item.estoque,
            ativo: item.ativo,
            ordem,
          })

          if (item.imagem) {
            const nome = await this.imagens.salvar(item.imagem, 'produtos')
            novasImagens.push(nome)
            if (variacao.imagem) imagensParaRemover.push(variacao.imagem)
            variacao.imagem = nome
          }

          await variacao.save()
          mantidas.add(variacao.id)
        }

        for (const variacao of atuais) {
          if (!mantidas.has(variacao.id)) {
            if (variacao.imagem) imagensParaRemover.push(variacao.imagem)
            await variacao.useTransaction(trx).delete()
          }
        }

        return produto
      })

      await Promise.all(imagensParaRemover.map((img) => this.imagens.remover(img, 'produtos')))
      return salvo
    } catch (error) {
      // Se algo falhou, apaga as imagens que chegaram a ser gravadas
      await Promise.all(novasImagens.map((img) => this.imagens.remover(img, 'produtos')))
      throw error
    }
  }

  /**
   * Exclui o produto. Se ele já foi vendido, apenas esconde da loja para
   * manter o histórico dos pedidos.
   */
  async excluir(produto: Produto): Promise<'excluido' | 'ocultado'> {
    const vendido = await PedidoItem.query().where('produto_id', produto.id).first()
    if (vendido) {
      produto.ativo = false
      await produto.save()
      return 'ocultado'
    }

    await produto.load('variacoes')
    const imagens = [produto.imagem, ...produto.variacoes.map((v) => v.imagem)]
    await produto.delete()
    await Promise.all(imagens.map((img) => this.imagens.remover(img, 'produtos')))
    return 'excluido'
  }

  private async slugUnico(nome: string, trx: any) {
    const base = slugify(nome) || 'produto'
    let slug = base
    let n = 2
    while (await Produto.query({ client: trx }).where('slug', slug).first()) {
      slug = `${base}-${n++}`
    }
    return slug
  }
}
