import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

/**
 * Envia agora os e-mails automáticos (o servidor já faz isso a cada 15 min):
 *   node ace lembretes:enviar            respeita o horário comercial
 *   node ace lembretes:enviar --forcar   envia a qualquer hora
 */
export default class Lembretes extends BaseCommand {
  static commandName = 'lembretes:enviar'
  static description = 'Envia avise-me, carrinho abandonado e lembrete de recompra'
  static options: CommandOptions = { startApp: true }

  @flags.boolean({ description: 'Envia mesmo fora do horário comercial' })
  declare forcar: boolean

  async run() {
    const { rodarLembretes } = await import('#services/agendador_service')
    const resultado = await rodarLembretes({ forcar: this.forcar })
    this.logger.info(
      `Avise-me: ${resultado.avisos} · carrinhos: ${resultado.carrinhos} · recompras: ${resultado.recompras}`
    )
  }
}
