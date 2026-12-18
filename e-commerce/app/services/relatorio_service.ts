import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { FORMAS_PAGAMENTO, TIPOS_ENTREGA } from '#constants/catalogo'

export const PERIODOS_RELATORIO = [7, 30, 90, 365] as const
export type PeriodoRelatorio = (typeof PERIODOS_RELATORIO)[number]

const FUSO = 'America/Sao_Paulo'

type Resumo = { pedidos: number; faturamento: number; ticketMedio: number; clientes: number }

/** Variação percentual (null quando o período anterior não tem base) */
export function variacao(atual: number, anterior: number) {
  if (!anterior) return null
  return Math.round(((atual - anterior) / anterior) * 1000) / 10
}

/**
 * Relatórios do painel. Pedido cancelado não conta como venda (aparece à
 * parte). Datas no fuso de Brasília.
 */
export class RelatorioService {
  constructor(private agora: () => DateTime = () => DateTime.now().setZone(FUSO)) {}

  private pedidosNoPeriodo(inicio: DateTime, fim: DateTime) {
    return db
      .from('pedidos')
      .where('pedidos.created_at', '>=', inicio.toJSDate())
      .where('pedidos.created_at', '<', fim.toJSDate())
  }

  private async resumo(inicio: DateTime, fim: DateTime): Promise<Resumo> {
    const [linha] = await this.pedidosNoPeriodo(inicio, fim)
      .whereNot('status', 'cancelado')
      .select(
        db.raw('count(*)::int AS pedidos'),
        db.raw('coalesce(sum(total), 0)::float AS faturamento'),
        db.raw('count(DISTINCT usuario_id)::int AS clientes')
      )
    return {
      pedidos: linha.pedidos,
      faturamento: linha.faturamento,
      clientes: linha.clientes,
      ticketMedio: linha.pedidos ? linha.faturamento / linha.pedidos : 0,
    }
  }

  async gerar(dias: PeriodoRelatorio) {
    const agora = this.agora()
    const fim = agora.plus({ days: 1 }).startOf('day')
    const inicio = fim.minus({ days: dias })
    const inicioAnterior = inicio.minus({ days: dias })
    const porMes = dias > 90
    const unidade = porMes ? 'month' : 'day'

    const [atual, anterior] = await Promise.all([
      this.resumo(inicio, fim),
      this.resumo(inicioAnterior, inicio),
    ])

    const validos = () => this.pedidosNoPeriodo(inicio, fim).whereNot('pedidos.status', 'cancelado')

    const [serieBruta, maisVendidos, porCategoria, porPagamento, porEntrega, cancelados, novos] =
      await Promise.all([
        validos()
          .select(
            db.raw(
              `to_char(created_at AT TIME ZONE '${FUSO}', '${porMes ? 'YYYY-MM' : 'YYYY-MM-DD'}') AS periodo`
            ),
            db.raw('coalesce(sum(total), 0)::float AS faturamento'),
            db.raw('count(*)::int AS pedidos')
          )
          .groupBy('periodo')
          .orderBy('periodo'),
        validos()
          .join('pedido_itens as i', 'i.pedido_id', 'pedidos.id')
          .select(
            'i.produto_nome as nome',
            db.raw('sum(i.quantidade)::int AS quantidade'),
            db.raw('sum(i.subtotal)::float AS receita')
          )
          .groupBy('i.produto_nome')
          .orderBy('receita', 'desc')
          .limit(10),
        validos()
          .join('pedido_itens as i', 'i.pedido_id', 'pedidos.id')
          .leftJoin('produtos as p', 'p.id', 'i.produto_id')
          .leftJoin('categorias as c', 'c.id', 'p.categoria_id')
          .select(
            db.raw(`coalesce(c.nome, 'Sem categoria') AS nome`),
            db.raw('sum(i.subtotal)::float AS receita')
          )
          .groupByRaw(`coalesce(c.nome, 'Sem categoria')`)
          .orderBy('receita', 'desc'),
        validos()
          .select(
            'forma_pagamento as chave',
            db.raw('count(*)::int AS pedidos'),
            db.raw('sum(total)::float AS receita')
          )
          .groupBy('forma_pagamento')
          .orderBy('receita', 'desc'),
        validos()
          .select(
            'tipo_entrega as chave',
            db.raw('count(*)::int AS pedidos'),
            db.raw('sum(total)::float AS receita')
          )
          .groupBy('tipo_entrega')
          .orderBy('receita', 'desc'),
        this.pedidosNoPeriodo(inicio, fim)
          .where('status', 'cancelado')
          .select(
            db.raw('count(*)::int AS pedidos'),
            db.raw('coalesce(sum(total), 0)::float AS valor')
          )
          .first(),
        // Clientes cuja primeira compra (não cancelada) caiu no período
        db
          .from(
            db
              .from('pedidos')
              .whereNot('status', 'cancelado')
              .groupBy('usuario_id')
              .select(db.raw('min(created_at) AS primeira'))
              .as('primeiras')
          )
          .where('primeira', '>=', inicio.toJSDate())
          .where('primeira', '<', fim.toJSDate())
          .count('* as total')
          .first(),
      ])

    // Série completa, com zero nos dias (ou meses) sem venda
    const porChave = new Map(serieBruta.map((l) => [l.periodo as string, l]))
    const serie: Array<{ rotulo: string; data: string; faturamento: number; pedidos: number }> = []
    for (
      let d = inicio.startOf(unidade);
      d < fim;
      d = d.plus(porMes ? { months: 1 } : { days: 1 })
    ) {
      const chave = d.toFormat(porMes ? 'yyyy-MM' : 'yyyy-MM-dd')
      const linha = porChave.get(chave)
      serie.push({
        data: chave,
        rotulo: d.setLocale('pt-BR').toFormat(porMes ? 'LLL/yy' : 'dd/MM'),
        faturamento: linha?.faturamento ?? 0,
        pedidos: linha?.pedidos ?? 0,
      })
    }

    const nomes = (mapa: Record<string, { nome: string }>) => (l: { chave: string }) => ({
      ...l,
      nome: mapa[l.chave]?.nome ?? l.chave,
    })

    return {
      dias,
      porMes,
      inicio: inicio.toFormat('dd/MM/yyyy'),
      fim: fim.minus({ days: 1 }).toFormat('dd/MM/yyyy'),
      atual,
      anterior,
      variacoes: {
        faturamento: variacao(atual.faturamento, anterior.faturamento),
        pedidos: variacao(atual.pedidos, anterior.pedidos),
        ticketMedio: variacao(atual.ticketMedio, anterior.ticketMedio),
        clientes: variacao(atual.clientes, anterior.clientes),
      },
      serie,
      maisVendidos,
      porCategoria,
      porPagamento: porPagamento.map(nomes(FORMAS_PAGAMENTO)),
      porEntrega: porEntrega.map(nomes(TIPOS_ENTREGA)),
      cancelados: { pedidos: cancelados?.pedidos ?? 0, valor: cancelados?.valor ?? 0 },
      clientesNovos: Number(novos?.total ?? 0),
    }
  }
}
