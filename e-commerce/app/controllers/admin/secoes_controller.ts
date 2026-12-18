import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import db from '@adonisjs/lucid/services/db'
import { SecoesService } from '#services/secoes_service'
import {
  FORMAS_PAGAMENTO_SLUGS,
  PET_SLUGS,
  TIPOS_ENTREGA,
  pagamentoAceitaEntrega,
  type TipoEntrega,
} from '#constants/catalogo'

const secoesValidator = vine.compile(
  vine.object({
    categorias: vine.array(vine.number().withoutDecimals().positive()).optional(),
    pets: vine.array(vine.enum(PET_SLUGS)).optional(),
    // O formulário manda "comPagamentos" para diferenciar "nenhuma marcada" de "campo ausente"
    comPagamentos: vine.boolean().optional(),
    pagamentos: vine.array(vine.enum(FORMAS_PAGAMENTO_SLUGS)).optional(),
  })
)

/** Painel: seções visíveis (categorias e pets) e formas de pagamento aceitas */
export default class SecoesController {
  private secoes = new SecoesService()

  async index({ view }: HttpContext) {
    const secoes = await this.secoes.obter()
    const [contagens, pets] = await Promise.all([
      db.from('produtos').select('categoria_id').count('* as total').groupBy('categoria_id'),
      // Produto de cães e gatos conta nos dois
      db.rawQuery(
        'SELECT p.pet, count(*) AS total FROM produtos, jsonb_array_elements_text(produtos.pets) AS p(pet) GROUP BY p.pet'
      ),
    ])

    const porCategoria: Record<number, number> = {}
    const porPet: Record<string, number> = {}
    for (const linha of contagens) {
      if (linha.categoria_id) porCategoria[linha.categoria_id] = Number(linha.total)
    }
    for (const linha of pets.rows as Array<{ pet: string; total: string }>) {
      porPet[linha.pet] = Number(linha.total)
    }

    return view.render('pages/admin/secoes', { secoes, porCategoria, porPet })
  }

  async update({ request, response, session }: HttpContext) {
    const dados = await request.validateUsing(secoesValidator)
    const pagamentos = dados.comPagamentos ? (dados.pagamentos ?? []) : undefined
    if (pagamentos && !pagamentos.length) {
      session.flash('erro', 'Deixe pelo menos uma forma de pagamento ligada.')
      return response.redirect().toRoute('admin.secoes.index')
    }
    // Retirada e entrega precisam de pelo menos uma forma de pagamento cada
    const semPagamento = pagamentos
      ? (Object.keys(TIPOS_ENTREGA) as TipoEntrega[]).find(
          (entrega) => !pagamentos.some((forma) => pagamentoAceitaEntrega(forma, entrega))
        )
      : undefined
    if (semPagamento) {
      session.flash(
        'erro',
        `"${TIPOS_ENTREGA[semPagamento].nome}" ficaria sem forma de pagamento. Deixe o Pix ou outra opção ligada.`
      )
      return response.redirect().toRoute('admin.secoes.index')
    }
    await this.secoes.salvar(dados.categorias ?? [], dados.pets ?? [], pagamentos)
    session.flash('sucesso', 'Configurações da loja atualizadas.')
    return response.redirect().toRoute('admin.secoes.index')
  }
}
