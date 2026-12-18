import type { HttpContext } from '@adonisjs/core/http'
import {
  PERIODOS_RELATORIO,
  RelatorioService,
  type PeriodoRelatorio,
} from '#services/relatorio_service'

export default class RelatoriosController {
  private relatorios = new RelatorioService()

  async index({ request, view }: HttpContext) {
    const pedido = Number(request.input('dias', 30))
    const dias = (PERIODOS_RELATORIO as readonly number[]).includes(pedido)
      ? (pedido as PeriodoRelatorio)
      : 30
    const relatorio = await this.relatorios.gerar(dias)
    return view.render('pages/admin/relatorios', { relatorio, periodos: PERIODOS_RELATORIO })
  }
}
