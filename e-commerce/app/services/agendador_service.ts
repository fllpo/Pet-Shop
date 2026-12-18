import logger from '@adonisjs/core/services/logger'
import { DateTime } from 'luxon'
import { AvisoEstoqueService } from '#services/aviso_estoque_service'
import { LembretesService } from '#services/lembretes_service'

/** Os lembretes só saem em horário comercial (Brasília) */
const HORA_INICIO = 8
const HORA_FIM = 21

export function emHorarioDeEnvio(agora: DateTime = DateTime.now()) {
  const hora = agora.setZone('America/Sao_Paulo').hour
  return hora >= HORA_INICIO && hora < HORA_FIM
}

/**
 * Uma rodada dos e-mails automáticos: avise-me (a qualquer hora, é o que a
 * pessoa pediu), e carrinho abandonado e recompra (só em horário comercial).
 */
export async function rodarLembretes({ forcar = false } = {}) {
  const resultado = { avisos: 0, carrinhos: 0, recompras: 0 }
  try {
    resultado.avisos = await new AvisoEstoqueService().enviarDisponiveis()
    if (forcar || emHorarioDeEnvio()) {
      const lembretes = new LembretesService()
      resultado.carrinhos = await lembretes.carrinhosAbandonados()
      resultado.recompras = await lembretes.recompra()
    }
  } catch (error) {
    logger.error({ err: error }, 'Falha ao enviar lembretes')
  }
  if (resultado.avisos || resultado.carrinhos || resultado.recompras) {
    logger.info(resultado, 'Lembretes enviados')
  }
  return resultado
}
