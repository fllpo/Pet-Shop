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
  /** Tira a foto própria: a variação passa a usar a foto principal */
  removerImagem?: boolean
  /** Link de uma foto (sugestão ou colado): baixada ao salvar */
  imagemLink?: string | null
}

export type DadosProduto = {
  nome: string
  marca?: string | null
  categoriaId?: number | null
  pets?: Pet[]
  descricao?: string | null
  opcoes: string[]
  detalhes: Record<string, string>
  ativo: boolean
  destaque: boolean
  imagem?: MultipartFile | null
  /** Link da foto principal (sugestão ou colado), usado se não vier arquivo */
  imagemLink?: string | null
  /** Tirar o fundo branco das fotos enviadas agora (padrão: sim) */
  removerFundo?: boolean
  variacoes: DadosVariacao[]
}

type QueryProduto = ModelQueryBuilderContract<typeof Produto>

/** SQL do menor preço entre as variações ativas (para ordenar e filtrar) */
const PRECO_MINIMO = `(SELECT MIN(v.preco) FROM produto_variacoes v WHERE v.produto_id = produtos.id AND v.ativo = true)`

/**
 * Busca: cada palavra precisa aparecer no nome, marca, categoria ou nas opções
 * (Fase, Peso...), sem diferenciar acentos. Se não bater, um nome parecido
 * também serve (pg_trgm), para aceitar erros de digitação ("racão goldem").
 */
const TEXTO_BUSCA = `unaccent(lower(concat_ws(' ', produtos.nome, produtos.marca,
  (SELECT c.nome FROM categorias c WHERE c.id = produtos.categoria_id),
  (SELECT string_agg(x.valor, ' ') FROM produto_variacoes v, jsonb_each_text(v.atributos) AS x(chave, valor)
    WHERE v.produto_id = produtos.id AND v.ativo = true))))`
const NOME_BUSCA = `unaccent(lower(concat_ws(' ', produtos.nome, produtos.marca)))`
const SIMILARIDADE_MINIMA = 0.45

/** "Ração Golden 15kg" -> ["racao", "golden", "15", "kg"] */
export function termosDaBusca(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(\d)([a-z])/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 || /^\d$/.test(t))
    .slice(0, 6)
}

export type Sugestao = { nome: string; url: string; imagem: string; preco: number | null }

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
      // Some só quando todos os pets do produto estão escondidos
      base.where((q) =>
        q
          .whereRaw('jsonb_array_length(produtos.pets) = 0')
          .orWhereRaw('NOT (produtos.pets <@ ?::jsonb)', [JSON.stringify(petsOcultos)])
      )
    }
    // Embrulhado num objeto: um query builder "aguardado" seria executado
    return { query: base }
  }

  /** Catálogo da loja com busca, filtros, ordenação e paginação */
  async catalogo(filtros: FiltrosCatalogo) {
    const { query } = await this.listagemLoja(Produto.query().select('produtos.*'))

    const busca = filtros.q ? this.aplicarBusca(query, filtros.q) : null
    if (filtros.categoria) {
      query.whereHas('categoria', (c) => c.where('slug', filtros.categoria!))
    }
    if (filtros.pet) {
      query.whereRaw('produtos.pets @> ?::jsonb', [JSON.stringify([filtros.pet])])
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
        if (busca) busca.ordenar()
        query.orderBy('produtos.destaque', 'desc').orderBy('produtos.nome', 'asc')
    }

    return query.paginate(filtros.pagina ?? 1, PRODUTOS_POR_PAGINA)
  }

  /**
   * Filtra pela busca. Devolve `ordenar`, que põe primeiro o que tem todas as
   * palavras e depois o nome mais parecido. Busca sem palavras úteis não acha nada.
   */
  private aplicarBusca(query: QueryProduto, texto: string) {
    const termos = termosDaBusca(texto)
    if (!termos.length) {
      query.whereRaw('false')
      return null
    }
    const todos = termos.map(() => `${TEXTO_BUSCA} LIKE ?`).join(' AND ')
    // Os termos só têm letras e números: não há % ou _ para escapar
    const valores = termos.map((t) => `%${t}%`)
    const frase = termos.join(' ')
    query.whereRaw(`((${todos}) OR word_similarity(?, ${NOME_BUSCA}) >= ${SIMILARIDADE_MINIMA})`, [
      ...valores,
      frase,
    ])
    return {
      ordenar: () =>
        query.orderByRaw(`(${todos}) DESC, word_similarity(?, ${NOME_BUSCA}) DESC`, [
          ...valores,
          frase,
        ]),
    }
  }

  /** Sugestões enquanto o cliente digita na busca (até 6) */
  async sugestoes(texto: string, limite = 6): Promise<Sugestao[]> {
    const { query } = await this.listagemLoja(Produto.query().select('produtos.*'))
    const busca = this.aplicarBusca(query, texto)
    if (!busca) return []
    busca.ordenar()
    const produtos = await query.orderBy('produtos.nome').limit(limite)
    return produtos.map((p) => {
      const v = p.variacaoPrincipal
      return {
        nome: p.nome,
        url: `/produtos/${p.slug}`,
        imagem: (v && v.imagemUrl) || p.imagemUrl,
        preco: v ? v.preco : null,
      }
    })
  }

  /**
   * Busca da loja em todos os produtos, visíveis ou não, com as variações
   * (venda no balcão: o que está escondido no site também está na prateleira).
   */
  async buscarTodos(texto: string, limite = 15) {
    const query = Produto.query().select('produtos.*').preload('variacoes')
    const busca = this.aplicarBusca(query, texto)
    if (!busca) return []
    busca.ordenar()
    return query.orderBy('produtos.ativo', 'desc').orderBy('produtos.nome').limit(limite)
  }

  /** Produtos visíveis na loja, na ordem dos ids (ex.: favoritos) */
  async porIds(ids: string[]) {
    if (!ids.length) return []
    const { query } = await this.listagemLoja()
    const produtos = await query.whereIn('produtos.id', ids)
    return produtos.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  }

  /**
   * "Aproveite e leve também", no carrinho: primeiro o que outros clientes
   * compraram junto com estes produtos; completa com itens de outras
   * categorias para os mesmos pets (ex.: ração no carrinho -> petisco, areia).
   * Só produtos com estoque.
   */
  async compreJunto(produtoIds: string[], limite = 4) {
    if (!produtoIds.length) return []
    const comEstoque = (p: Produto) => (p.variacaoPrincipal?.estoque ?? 0) > 0

    const juntos = await db
      .from('pedido_itens as a')
      .join('pedido_itens as b', 'a.pedido_id', 'b.pedido_id')
      .whereIn('a.produto_id', produtoIds)
      .whereNotNull('b.produto_id')
      .whereNotIn('b.produto_id', produtoIds)
      .groupBy('b.produto_id')
      .select('b.produto_id')
      .count('* as vezes')
      .orderBy('vezes', 'desc')
      .limit(20)
    const compradosJunto = await this.porIds(juntos.map((j) => j.produto_id))
    const sugeridos = compradosJunto.filter(comEstoque)
    if (sugeridos.length >= limite) return sugeridos.slice(0, limite)

    const noCarrinho = await Produto.query().whereIn('id', produtoIds)
    const pets = [...new Set(noCarrinho.flatMap((p) => p.pets))]
    const categorias = [
      ...new Set(noCarrinho.map((p) => p.categoriaId).filter((id): id is number => !!id)),
    ]
    const { query } = await this.listagemLoja()
    query.whereNotIn('produtos.id', [...produtoIds, ...sugeridos.map((p) => p.id)])
    if (pets.length) {
      query.whereRaw(
        'EXISTS (SELECT 1 FROM jsonb_array_elements_text(produtos.pets) p WHERE p = ANY(?))',
        [pets]
      )
    }
    if (categorias.length) {
      query.where((q) =>
        q.whereNull('produtos.categoria_id').orWhereNotIn('produtos.categoria_id', categorias)
      )
    }
    const complemento = await query
      .orderBy('produtos.destaque', 'desc')
      .orderByRaw('random()')
      .limit(limite * 3)
    return [...sugeridos, ...complemento.filter(comEstoque)].slice(0, limite)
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
        if (produto.pets.length) {
          q.orWhereRaw(
            'EXISTS (SELECT 1 FROM jsonb_array_elements_text(produtos.pets) p WHERE p = ANY(?))',
            [produto.pets]
          )
        }
      })
      .orderByRaw('random()')
      .limit(limite)
  }

  // --------------------------------------------------------------- painel

  async listarAdmin(filtros: FiltrosAdmin) {
    return this.consultaAdmin(filtros).paginate(filtros.pagina ?? 1, 20)
  }

  /** Todos os produtos dos filtros do painel, sem paginar (exportar planilha) */
  async todosAdmin(filtros: FiltrosAdmin) {
    return this.consultaAdmin(filtros)
  }

  /** Busca, categoria e situação da lista do painel */
  private consultaAdmin(filtros: FiltrosAdmin) {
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

    return query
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
          pets: dados.pets ?? [],
          descricao: dados.descricao || null,
          opcoes: dados.opcoes,
          detalhes: dados.detalhes,
          ativo: dados.ativo,
          destaque: dados.destaque,
        })

        if (!produtoExistente || !produto.slug) {
          produto.slug = await this.slugUnico(dados.nome, trx)
        }

        // Foto principal antiga: variações que usavam o mesmo arquivo passam a seguir a nova
        const opcoesFoto = { removerFundo: dados.removerFundo }
        const principalAntiga = dados.imagem || dados.imagemLink ? produto.imagem : null
        if (dados.imagem || dados.imagemLink) {
          const nome = dados.imagem
            ? await this.imagens.salvar(dados.imagem, 'produtos', opcoesFoto)
            : await this.imagens.salvarDeLink(dados.imagemLink!, 'produtos', undefined, opcoesFoto)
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

          if (item.imagem || item.imagemLink) {
            const nome = item.imagem
              ? await this.imagens.salvar(item.imagem, 'produtos', opcoesFoto)
              : await this.imagens.salvarDeLink(item.imagemLink!, 'produtos', undefined, opcoesFoto)
            novasImagens.push(nome)
            if (variacao.imagem) imagensParaRemover.push(variacao.imagem)
            variacao.imagem = nome
          } else if (
            variacao.imagem &&
            (item.removerImagem || variacao.imagem === principalAntiga)
          ) {
            imagensParaRemover.push(variacao.imagem)
            variacao.imagem = null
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

      await this.removerFotosSemUso(imagensParaRemover)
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
    await this.removerFotosSemUso(imagens)
    return 'excluido'
  }

  /**
   * Apaga do disco só as fotos que mais nada usa. Um mesmo arquivo pode ser a
   * foto principal, a de uma variação e a de itens de pedidos antigos: apagar
   * cedo deixaria foto quebrada na loja ou no histórico do cliente.
   */
  private async removerFotosSemUso(nomes: Array<string | null | undefined>) {
    const candidatas = [...new Set(nomes.filter((n): n is string => !!n))]
    if (!candidatas.length) return
    const { rows } = await db.rawQuery(
      `SELECT imagem AS nome FROM produtos WHERE imagem = ANY(?)
       UNION SELECT imagem FROM produto_variacoes WHERE imagem = ANY(?)
       UNION SELECT produto_imagem FROM pedido_itens WHERE produto_imagem = ANY(?)`,
      [candidatas, candidatas, candidatas]
    )
    const emUso = new Set((rows as Array<{ nome: string }>).map((r) => r.nome))
    await Promise.all(
      candidatas.filter((n) => !emUso.has(n)).map((n) => this.imagens.remover(n, 'produtos'))
    )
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
