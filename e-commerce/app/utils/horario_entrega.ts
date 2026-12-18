import { DateTime } from 'luxon'
import loja from '#config/loja'

/**
 * Prazo das entregas do dia (config/loja.ts, horário de Brasília):
 *   antes de `entregaAvisoAPartirDe`   nada a avisar
 *   até `entregaLimiteHoje`            "peça até 17h30 para receber hoje"
 *   depois disso                       "entrega fica para o dia seguinte"
 * Retirada na loja não entra nessa regra.
 */
export type SituacaoEntrega = 'normal' | 'ultimas_horas' | 'dia_seguinte'

const FUSO = 'America/Sao_Paulo'

function minutos(horario: string) {
  const [h, m] = horario.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** "17:30" -> "17h30"; "15:00" -> "15h" */
export function horarioCurto(horario: string) {
  const [h, m] = horario.split(':')
  return m && m !== '00' ? `${Number(h)}h${m}` : `${Number(h)}h`
}

export function situacaoEntrega(quando: DateTime = DateTime.now()): SituacaoEntrega {
  const local = quando.setZone(FUSO)
  const agora = local.hour * 60 + local.minute
  if (agora >= minutos(loja.entregaLimiteHoje)) return 'dia_seguinte'
  if (agora >= minutos(loja.entregaAvisoAPartirDe)) return 'ultimas_horas'
  return 'normal'
}

/** Pedido com entrega feito depois do limite: sai no dia seguinte */
export function entregaNoDiaSeguinte(criadoEm: DateTime) {
  return situacaoEntrega(criadoEm) === 'dia_seguinte'
}

/** Texto do aviso, ou null quando não há o que avisar */
export function avisoEntrega(situacao: SituacaoEntrega) {
  const limite = horarioCurto(loja.entregaLimiteHoje)
  if (situacao === 'ultimas_horas') {
    return `Entregas de hoje: faça seu pedido até as ${limite}. Depois disso, a entrega fica para o dia seguinte.`
  }
  if (situacao === 'dia_seguinte') {
    return `Pedidos com entrega feitos agora serão entregues no dia seguinte (o limite de hoje era ${limite}).`
  }
  return null
}
