import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import db from '@adonisjs/lucid/services/db'
import { SecoesService } from '#services/secoes_service'
import { PET_SLUGS } from '#constants/catalogo'

const secoesValidator = vine.compile(
  vine.object({
    categorias: vine.array(vine.number().withoutDecimals().positive()).optional(),
    pets: vine.array(vine.enum(PET_SLUGS)).optional(),
  })
)

/** Painel: escolher quais categorias e pets aparecem na loja */
export default class SecoesController {
  private secoes = new SecoesService()

  async index({ view }: HttpContext) {
    const secoes = await this.secoes.obter()
    const contagens = await db
      .from('produtos')
      .select('categoria_id', 'pet')
      .count('* as total')
      .groupBy('categoria_id', 'pet')

    const porCategoria: Record<number, number> = {}
    const porPet: Record<string, number> = {}
    for (const linha of contagens) {
      const total = Number(linha.total)
      if (linha.categoria_id)
        porCategoria[linha.categoria_id] = (porCategoria[linha.categoria_id] ?? 0) + total
      if (linha.pet) porPet[linha.pet] = (porPet[linha.pet] ?? 0) + total
    }

    return view.render('pages/admin/secoes', { secoes, porCategoria, porPet })
  }

  async update({ request, response, session }: HttpContext) {
    const dados = await request.validateUsing(secoesValidator)
    await this.secoes.salvar(dados.categorias ?? [], dados.pets ?? [])
    session.flash('sucesso', 'Seções da loja atualizadas.')
    return response.redirect().toRoute('admin.secoes.index')
  }
}
