import type { Session } from '@adonisjs/session'
import ProdutoVariacao from '#models/produto_variacao'
import { QUANTIDADE_MAXIMA_ITEM } from '#constants/catalogo'

/** O que fica guardado na sessão: só a referência e a quantidade */
type ItemSessao = { variacaoId: string; quantidade: number }

/** Item hidratado com os dados atuais do banco (preço sempre do banco) */
export type ItemCarrinho = {
  variacao: ProdutoVariacao
  quantidade: number
  subtotal: number
  /** Estoque mudou e a quantidade foi reduzida ao disponível */
  ajustado: boolean
}

export class ErroCarrinho extends Error {}

const CHAVE = 'carrinho_v2'

export class CarrinhoService {
  private ler(session: Session): ItemSessao[] {
    const bruto = session.get(CHAVE, [])
    if (!Array.isArray(bruto)) return []
    return bruto.filter(
      (i): i is ItemSessao =>
        i && typeof i.variacaoId === 'string' && Number.isInteger(i.quantidade) && i.quantidade > 0
    )
  }

  private gravar(session: Session, itens: ItemSessao[]) {
    session.put(CHAVE, itens)
  }

  /** Total de unidades, sem consultar o banco (usado no cabeçalho) */
  contar(session: Session) {
    return this.ler(session).reduce((total, i) => total + i.quantidade, 0)
  }

  /**
   * Itens com produto, preço e estoque atuais. Remove da sessão o que deixou
   * de existir ou foi escondido e ajusta quantidades acima do estoque.
   */
  async obter(session: Session) {
    const salvos = this.ler(session)
    if (!salvos.length)
      return { itens: [] as ItemCarrinho[], subtotal: 0, quantidade: 0, houveAjuste: false }

    const variacoes = await ProdutoVariacao.query()
      .whereIn(
        'id',
        salvos.map((i) => i.variacaoId)
      )
      .where('ativo', true)
      .whereHas('produto', (p) => p.where('ativo', true))
      .preload('produto')
    const porId = new Map(variacoes.map((v) => [v.id, v]))

    const itens: ItemCarrinho[] = []
    let houveAjuste = false

    for (const salvo of salvos) {
      const variacao = porId.get(salvo.variacaoId)
      if (!variacao || variacao.estoque <= 0) {
        houveAjuste = true
        continue
      }
      const quantidade = Math.min(salvo.quantidade, variacao.estoque, QUANTIDADE_MAXIMA_ITEM)
      const ajustado = quantidade !== salvo.quantidade
      if (ajustado) houveAjuste = true
      itens.push({ variacao, quantidade, subtotal: variacao.preco * quantidade, ajustado })
    }

    if (houveAjuste) {
      this.gravar(
        session,
        itens.map((i) => ({ variacaoId: i.variacao.id, quantidade: i.quantidade }))
      )
    }

    return {
      itens,
      subtotal: itens.reduce((total, i) => total + i.subtotal, 0),
      quantidade: itens.reduce((total, i) => total + i.quantidade, 0),
      houveAjuste,
    }
  }

  private async variacaoDisponivel(variacaoId: string) {
    const variacao = await ProdutoVariacao.query()
      .where('id', variacaoId)
      .where('ativo', true)
      .whereHas('produto', (p) => p.where('ativo', true))
      .preload('produto')
      .first()
    if (!variacao) throw new ErroCarrinho('Este produto não está mais disponível.')
    return variacao
  }

  async adicionar(session: Session, variacaoId: string, quantidade: number) {
    const variacao = await this.variacaoDisponivel(variacaoId)
    const itens = this.ler(session)
    const existente = itens.find((i) => i.variacaoId === variacaoId)
    const total = (existente?.quantidade ?? 0) + quantidade

    if (variacao.estoque <= 0) throw new ErroCarrinho('Este produto está esgotado.')
    if (total > variacao.estoque) {
      throw new ErroCarrinho(
        `Temos só ${variacao.estoque} unidade(s) em estoque${existente ? ' e você já tem ' + existente.quantidade + ' no carrinho' : ''}.`
      )
    }
    if (total > QUANTIDADE_MAXIMA_ITEM) {
      throw new ErroCarrinho(`O limite é de ${QUANTIDADE_MAXIMA_ITEM} unidades por item.`)
    }

    if (existente) existente.quantidade = total
    else itens.push({ variacaoId, quantidade })
    this.gravar(session, itens)
    return variacao
  }

  async atualizar(session: Session, variacaoId: string, quantidade: number) {
    const itens = this.ler(session)
    const item = itens.find((i) => i.variacaoId === variacaoId)
    if (!item) throw new ErroCarrinho('Item não encontrado no carrinho.')

    const variacao = await this.variacaoDisponivel(variacaoId)
    if (quantidade > variacao.estoque) {
      throw new ErroCarrinho(`Temos só ${variacao.estoque} unidade(s) em estoque.`)
    }
    item.quantidade = Math.min(quantidade, QUANTIDADE_MAXIMA_ITEM)
    this.gravar(session, itens)
  }

  remover(session: Session, variacaoId: string) {
    this.gravar(
      session,
      this.ler(session).filter((i) => i.variacaoId !== variacaoId)
    )
  }

  limpar(session: Session) {
    session.forget(CHAVE)
  }
}
