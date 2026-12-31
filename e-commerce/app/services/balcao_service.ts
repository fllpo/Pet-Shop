import type { Session } from '@adonisjs/session'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type Produto from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'
import VendaBalcao from '#models/venda_balcao'
import type VendaBalcaoItem from '#models/venda_balcao_item'
import { ProdutoService } from '#services/produto_service'
import { FORMAS_BALCAO, QUANTIDADE_MAXIMA_ITEM, type FormaBalcao } from '#constants/catalogo'

/*
| Venda no balcão (/admin/balcao): a venda da loja física dá baixa no estoque
| do site, para o site não vender o que já saiu da prateleira.
|
| - A venda em montagem fica na sessão de quem está no caixa (chave
|   `balcao_v1`), só com referência, quantidade e, se mudado, o preço.
| - O preço vem do banco; a equipe pode mudar o preço de um item (desconto,
|   preço de cartão), e o valor mudado vai para a venda.
| - Produto escondido também pode ser vendido: ele existe na prateleira.
| - Se o estoque do site for menor que o vendido, ele fica em 0 e a venda
|   guarda quanto faltou (o estoque do site estava errado).
| - Cancelar devolve o estoque uma única vez.
*/

type ItemSessao = { variacaoId: string; quantidade: number; preco: number | null }

export type LinhaBalcao = {
  variacao: ProdutoVariacao
  quantidade: number
  preco: number
  precoMudado: boolean
  subtotal: number
  /** Vai faltar no estoque do site (vendendo mais do que ele tem) */
  semEstoque: boolean
}

export class ErroBalcao extends Error {}

const CHAVE = 'balcao_v1'

const centavos = (valor: number) => Math.round(valor * 100) / 100

export class BalcaoService {
  // ------------------------------------------------------------- em montagem

  private ler(session: Session): ItemSessao[] {
    const bruto = session.get(CHAVE, [])
    if (!Array.isArray(bruto)) return []
    return bruto.filter(
      (i): i is ItemSessao =>
        i &&
        typeof i.variacaoId === 'string' &&
        Number.isInteger(i.quantidade) &&
        i.quantidade > 0 &&
        (i.preco === null || (typeof i.preco === 'number' && i.preco >= 0))
    )
  }

  private gravar(session: Session, itens: ItemSessao[]) {
    session.put(CHAVE, itens)
  }

  async adicionar(session: Session, variacaoId: string, quantidade = 1) {
    const existe = await ProdutoVariacao.find(variacaoId)
    if (!existe) throw new ErroBalcao('Produto não encontrado.')
    const itens = this.ler(session)
    const atual = itens.find((i) => i.variacaoId === variacaoId)
    if (atual) atual.quantidade = Math.min(QUANTIDADE_MAXIMA_ITEM, atual.quantidade + quantidade)
    else
      itens.push({
        variacaoId,
        quantidade: Math.min(QUANTIDADE_MAXIMA_ITEM, quantidade),
        preco: null,
      })
    this.gravar(session, itens)
  }

  /** Muda quantidade e preço de um item; quantidade 0 tira o item */
  alterar(session: Session, variacaoId: string, quantidade: number, preco?: number | null) {
    const itens = this.ler(session)
      .map((i) =>
        i.variacaoId === variacaoId
          ? {
              ...i,
              quantidade: Math.min(QUANTIDADE_MAXIMA_ITEM, quantidade),
              preco: preco === undefined ? i.preco : preco,
            }
          : i
      )
      .filter((i) => i.quantidade > 0)
    this.gravar(session, itens)
  }

  limpar(session: Session) {
    session.forget(CHAVE)
  }

  /** Itens com nome, preço e estoque atuais */
  async montar(session: Session) {
    const salvos = this.ler(session)
    if (!salvos.length) return { linhas: [] as LinhaBalcao[], total: 0, quantidade: 0 }
    const variacoes = await ProdutoVariacao.query()
      .whereIn(
        'id',
        salvos.map((i) => i.variacaoId)
      )
      .preload('produto')
    const porId = new Map(variacoes.map((v) => [v.id, v]))

    const linhas: LinhaBalcao[] = []
    for (const item of salvos) {
      const variacao = porId.get(item.variacaoId)
      if (!variacao) continue
      const preco = item.preco ?? variacao.preco
      linhas.push({
        variacao,
        quantidade: item.quantidade,
        preco,
        precoMudado: item.preco !== null && item.preco !== variacao.preco,
        subtotal: centavos(preco * item.quantidade),
        semEstoque: item.quantidade > variacao.estoque,
      })
    }
    // Some da sessão o que foi apagado do banco
    if (linhas.length !== salvos.length) {
      this.gravar(
        session,
        salvos.filter((i) => porId.has(i.variacaoId))
      )
    }
    return {
      linhas,
      total: centavos(linhas.reduce((soma, l) => soma + l.subtotal, 0)),
      quantidade: linhas.reduce((soma, l) => soma + l.quantidade, 0),
    }
  }

  // ------------------------------------------------------------------- busca

  /**
   * Código (SKU) exato primeiro: um leitor de código de barras digita o código
   * e aperta Enter, e o item entra direto. Senão, a busca da loja (sem acento,
   * tolerante a erro), incluindo produtos escondidos.
   */
  async buscar(texto: string): Promise<{ variacoes: ProdutoVariacao[]; codigoExato: boolean }> {
    const codigo = texto.trim()
    if (!codigo) return { variacoes: [], codigoExato: false }

    const porCodigo = await ProdutoVariacao.query()
      .whereRaw('lower(sku) = lower(?)', [codigo])
      .preload('produto')
      .limit(5)
    if (porCodigo.length) return { variacoes: porCodigo, codigoExato: true }

    const produtos = await new ProdutoService().buscarTodos(codigo, 15)
    const variacoes = produtos.flatMap((p: Produto) =>
      [...p.variacoes]
        .sort((a, b) => Number(b.ativo) - Number(a.ativo))
        .map((v) => {
          v.$setRelated('produto', p)
          return v
        })
    )
    return { variacoes: variacoes.slice(0, 40), codigoExato: false }
  }

  // ---------------------------------------------------------------- registrar

  async registrar(
    session: Session,
    dados: { formaPagamento: FormaBalcao; observacao?: string | null },
    usuarioId: string
  ) {
    const salvos = this.ler(session)
    if (!salvos.length) throw new ErroBalcao('Adicione pelo menos um produto.')
    if (!FORMAS_BALCAO[dados.formaPagamento]) throw new ErroBalcao('Escolha a forma de pagamento.')

    const venda = await db.transaction(async (trx) => {
      const variacoes = await ProdutoVariacao.query({ client: trx })
        .whereIn(
          'id',
          salvos.map((i) => i.variacaoId)
        )
        .forUpdate()
        .preload('produto')
      const porId = new Map(variacoes.map((v) => [v.id, v]))

      const linhas: Partial<VendaBalcaoItem>[] = []
      for (const item of salvos) {
        const variacao = porId.get(item.variacaoId)
        if (!variacao) throw new ErroBalcao('Um dos produtos foi apagado. Confira a venda.')
        const preco = item.preco ?? variacao.preco
        const faltou = Math.max(0, item.quantidade - variacao.estoque)
        variacao.estoque = Math.max(0, variacao.estoque - item.quantidade)
        await variacao.useTransaction(trx).save()
        linhas.push({
          variacaoId: variacao.id,
          produtoNome: variacao.produto.nome,
          variacaoDescricao: variacao.descricao || null,
          precoUnitario: preco,
          quantidade: item.quantidade,
          subtotal: centavos(preco * item.quantidade),
          faltouNoEstoque: faltou,
        })
      }

      const nova = await VendaBalcao.create(
        {
          usuarioId,
          formaPagamento: dados.formaPagamento,
          total: centavos(linhas.reduce((soma, l) => soma + (l.subtotal ?? 0), 0)),
          observacao: dados.observacao?.trim() || null,
        },
        { client: trx }
      )
      await nova.related('itens').createMany(linhas)
      return nova
    })

    this.limpar(session)
    await venda.load('itens')
    return venda
  }

  /** Cancela a venda e devolve o estoque (uma única vez) */
  async cancelar(vendaId: string) {
    return db.transaction(async (trx) => {
      const venda = await VendaBalcao.query({ client: trx })
        .where('id', vendaId)
        .forUpdate()
        .preload('itens')
        .first()
      if (!venda) throw new ErroBalcao('Venda não encontrada.')
      if (venda.canceladaEm) throw new ErroBalcao(`A venda B${venda.numero} já foi cancelada.`)
      for (const item of venda.itens) {
        if (!item.variacaoId) continue
        // Devolve o que saiu de fato do estoque do site (sem o que faltou)
        const devolver = item.quantidade - item.faltouNoEstoque
        if (devolver > 0) {
          await ProdutoVariacao.query({ client: trx })
            .where('id', item.variacaoId)
            .increment('estoque', devolver)
        }
      }
      venda.canceladaEm = DateTime.now()
      await venda.useTransaction(trx).save()
      return venda
    })
  }

  // ------------------------------------------------------------------ do dia

  /** Vendas de um dia (fuso de Brasília), com o total por forma de pagamento */
  async doDia(dia: DateTime) {
    const inicio = dia.setZone('America/Sao_Paulo').startOf('day')
    const vendas = await VendaBalcao.query()
      .where('created_at', '>=', inicio.toJSDate())
      .where('created_at', '<', inicio.plus({ days: 1 }).toJSDate())
      .preload('itens')
      .preload('usuario')
      .orderBy('created_at', 'desc')

    const validas = vendas.filter((v) => !v.canceladaEm)
    const porForma = Object.entries(FORMAS_BALCAO)
      .map(([forma, info]) => {
        const daForma = validas.filter((v) => v.formaPagamento === forma)
        return {
          forma,
          nome: info.nome,
          quantidade: daForma.length,
          total: centavos(daForma.reduce((s, v) => s + v.total, 0)),
        }
      })
      .filter((f) => f.quantidade > 0)

    return {
      vendas,
      porForma,
      total: centavos(validas.reduce((s, v) => s + v.total, 0)),
      quantidade: validas.length,
    }
  }
}
