import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import env from '#start/env'
import Pedido from '#models/pedido'
import Produto from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'
import Usuario from '#models/usuario'
import { EmailService, type ItemLembrete } from '#services/email_service'
import type { Pet } from '#constants/catalogo'

/** Carrinho parado há este tempo vira "abandonado" (e até 7 dias depois) */
export const HORAS_CARRINHO_ABANDONADO = 3

/** Consumo médio diário de ração, em gramas, para estimar quando acaba */
const CONSUMO_DIARIO_G: Record<Pet, number> = {
  caes: 250,
  gatos: 60,
  aves: 30,
  roedores: 40,
  peixes: 5,
}

/** "15 kg" -> 15; "500 g" -> 0.5; sem peso -> null */
export function pesoEmKg(texto: string | null | undefined) {
  const achado = (texto ?? '').match(/(\d+(?:[.,]\d+)?)\s*(kg|g)\b/i)
  if (!achado) return null
  const valor = Number(achado[1].replace(',', '.'))
  return achado[2].toLowerCase() === 'g' ? valor / 1000 : valor
}

/**
 * Dias até a ração acabar: peso total dividido pelo consumo diário do pet.
 * Produto de cães e gatos conta como de cães (o que acaba mais rápido).
 * Sem peso, 30 dias. Sempre entre 10 e 120 dias.
 */
export function diasParaAcabar(kg: number | null, quantidade: number, pets: Pet[]) {
  if (!kg) return 30
  const pet = pets.includes('caes') ? 'caes' : (pets[0] ?? 'caes')
  const dias = (kg * 1000 * quantidade) / CONSUMO_DIARIO_G[pet]
  return Math.round(Math.min(120, Math.max(10, dias)))
}

/** Pedido que tem ração (categoria "racao") */
const TEM_RACAO = `EXISTS (
  SELECT 1 FROM pedido_itens i
  JOIN produtos p ON p.id = i.produto_id
  JOIN categorias c ON c.id = p.categoria_id
  WHERE i.pedido_id = pedidos.id AND c.slug = 'racao'
)`

/**
 * E-mails automáticos de venda: carrinho abandonado e "a ração deve estar
 * acabando". Só para quem tem conta e não desligou os lembretes; cada
 * carrinho/pedido gera no máximo um e-mail.
 */
export class LembretesService {
  constructor(
    private emails = new EmailService(),
    private agora: () => DateTime = () => DateTime.now()
  ) {}

  private get appUrl() {
    return env.get('APP_URL').replace(/\/$/, '')
  }

  /** Itens que ainda estão à venda, com o preço atual */
  private async itensDisponiveis(variacaoIds: string[]): Promise<ItemLembrete[]> {
    if (!variacaoIds.length) return []
    const variacoes = await ProdutoVariacao.query()
      .whereIn('id', variacaoIds)
      .where('ativo', true)
      .where('estoque', '>', 0)
      .whereHas('produto', (p) => p.where('ativo', true))
      .preload('produto')
    return variacoes.map((v) => ({
      nome: v.produto.nome,
      variacao: v.descricao || null,
      preco: v.preco,
      url: `${this.appUrl}/produtos/${v.produto.slug}?v=${v.id}`,
    }))
  }

  async carrinhosAbandonados() {
    const agora = this.agora()
    const linhas: Array<{ usuario_id: string; itens: Array<{ variacaoId: string }> }> = await db
      .from('carrinhos as c')
      .join('usuarios as u', 'u.id', 'c.usuario_id')
      .whereNull('c.lembrete_enviado_em')
      .where('c.atualizado_em', '<', agora.minus({ hours: HORAS_CARRINHO_ABANDONADO }).toJSDate())
      .where('c.atualizado_em', '>', agora.minus({ days: 7 }).toJSDate())
      .where('u.receber_lembretes', true)
      .whereNull('u.excluido_em')
      .whereRaw(
        'NOT EXISTS (SELECT 1 FROM pedidos p WHERE p.usuario_id = c.usuario_id AND p.created_at >= c.atualizado_em)'
      )
      .select('c.usuario_id', 'c.itens')
      .limit(100)

    let enviados = 0
    for (const linha of linhas) {
      // Marca antes de enviar: o mesmo carrinho nunca recebe dois e-mails
      const marcados = await db
        .from('carrinhos')
        .where('usuario_id', linha.usuario_id)
        .whereNull('lembrete_enviado_em')
        .update({ lembrete_enviado_em: agora.toJSDate() })
      if (!Number(marcados)) continue

      const ids = (Array.isArray(linha.itens) ? linha.itens : []).map((i) => i.variacaoId)
      const itens = await this.itensDisponiveis(ids.filter((id) => typeof id === 'string'))
      const usuario = await Usuario.find(linha.usuario_id)
      if (!itens.length || !usuario) continue
      await this.emails.carrinhoAbandonado(usuario, itens)
      enviados++
    }
    return enviados
  }

  async recompra() {
    const agora = this.agora()
    const pedidos = await Pedido.query()
      .whereNull('lembrete_recompra_em')
      .whereNotIn('status', ['aguardando', 'cancelado'])
      .where('created_at', '>', agora.minus({ days: 150 }).toJSDate())
      .where('created_at', '<', agora.minus({ days: 7 }).toJSDate())
      .whereHas('usuario', (u) => u.where('receber_lembretes', true).whereNull('excluido_em'))
      .whereRaw(TEM_RACAO)
      .preload('itens')
      .preload('usuario')
      .orderBy('created_at', 'desc')
      .limit(300)

    const avisados = new Set<string>()
    let enviados = 0
    const marcar = async (pedido: Pedido) => {
      pedido.lembreteRecompraEm = agora
      await pedido.save()
    }

    for (const pedido of pedidos) {
      // Um e-mail por cliente: os pedidos mais antigos dele ficam tratados
      if (avisados.has(pedido.usuarioId)) {
        await marcar(pedido)
        continue
      }

      const produtos = await Produto.query()
        .whereIn(
          'id',
          pedido.itens.map((i) => i.produtoId).filter((id): id is string => !!id)
        )
        .whereHas('categoria', (c) => c.where('slug', 'racao'))
      const racoes = pedido.itens.filter((i) => produtos.some((p) => p.id === i.produtoId))
      const idsRacao = racoes.map((i) => i.produtoId!)
      if (!racoes.length) {
        await marcar(pedido)
        continue
      }

      // Já comprou de novo depois? Então não precisa lembrar
      const outros = await Pedido.query()
        .where('usuario_id', pedido.usuarioId)
        .whereNot('id', pedido.id)
        .whereNot('status', 'cancelado')
        .whereHas('itens', (i) => i.whereIn('produto_id', idsRacao))
        .orderBy('created_at', 'desc')
      if (outros.some((o) => o.createdAt > pedido.createdAt)) {
        await marcar(pedido)
        continue
      }

      // Quem já recomprou antes: usa o intervalo de verdade entre as compras
      const anterior = outros.find((o) => o.createdAt < pedido.createdAt)
      const intervalo = anterior ? pedido.createdAt.diff(anterior.createdAt, 'days').days : null
      const dias =
        intervalo && intervalo >= 10 && intervalo <= 150
          ? intervalo * 0.9
          : Math.min(
              ...racoes.map((item) => {
                const produto = produtos.find((p) => p.id === item.produtoId)!
                const kg = pesoEmKg(`${item.variacaoDescricao ?? ''} ${item.produtoNome}`)
                return diasParaAcabar(kg, item.quantidade, produto.pets) * 0.85
              })
            )
      if (pedido.createdAt.plus({ days: dias }) > agora) continue

      avisados.add(pedido.usuarioId)
      await marcar(pedido)
      const itens = await this.itensDisponiveis(
        racoes.map((i) => i.variacaoId).filter((id): id is string => !!id)
      )
      if (!itens.length) continue
      await this.emails.lembreteRecompra(pedido.usuario, pedido, itens)
      enviados++
    }
    return enviados
  }
}
