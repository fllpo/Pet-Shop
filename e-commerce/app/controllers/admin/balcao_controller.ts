import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import { BalcaoService, ErroBalcao } from '#services/balcao_service'
import { AvisoEstoqueService } from '#services/aviso_estoque_service'
import { brl, paraDecimal } from '#utils/formatacao'
import {
  adicionarBalcaoValidator,
  alterarBalcaoValidator,
  buscaBalcaoValidator,
  registrarBalcaoValidator,
} from '#validators/balcao'

/**
 * Venda no balcão (/admin/balcao): monta a venda, registra e dá baixa no
 * estoque do site. Regras em app/services/balcao_service.ts.
 */
export default class AdminBalcaoController {
  private balcao = new BalcaoService()

  async index({ request, session, view }: HttpContext) {
    const q = String(request.input('q', '')).trim().slice(0, 100)
    const diaPedido = DateTime.fromISO(String(request.input('dia', '')), {
      zone: 'America/Sao_Paulo',
    })
    const hoje = DateTime.now().setZone('America/Sao_Paulo')
    const dia = diaPedido.isValid && diaPedido <= hoje ? diaPedido : hoje

    // Em sequência: são consultas pequenas
    const venda = await this.balcao.montar(session)
    const resultado = q ? await this.balcao.buscar(q) : null
    const doDia = await this.balcao.doDia(dia)
    return view.render('pages/admin/balcao', {
      q,
      venda,
      resultado,
      doDia,
      dia: dia.toISODate(),
      ehHoje: dia.hasSame(hoje, 'day'),
    })
  }

  /**
   * Formulário de busca. Código exato de um item só (leitor de código de
   * barras) entra direto na venda; o resto vira a lista de resultados.
   */
  async buscar({ request, session, response }: HttpContext) {
    const { q } = await request.validateUsing(buscaBalcaoValidator)
    const { variacoes, codigoExato } = await this.balcao.buscar(q)
    if (codigoExato && variacoes.length === 1) {
      await this.balcao.adicionar(session, variacoes[0].id)
      session.flash('sucesso', `${variacoes[0].produto.nome} adicionado.`)
      return response.redirect().toRoute('admin.balcao.index')
    }
    return response.redirect().toRoute('admin.balcao.index', {}, { qs: { q } })
  }

  async adicionar({ request, session, response }: HttpContext) {
    const { variacaoId, quantidade } = await request.validateUsing(adicionarBalcaoValidator)
    try {
      await this.balcao.adicionar(session, variacaoId, quantidade ?? 1)
    } catch (error) {
      if (!(error instanceof ErroBalcao)) throw error
      session.flash('erro', error.message)
    }
    // Mantém a busca aberta para adicionar o próximo item
    const q = String(request.input('q', '')).trim()
    return response.redirect().toRoute('admin.balcao.index', {}, q ? { qs: { q } } : {})
  }

  async alterar({ params, request, session, response }: HttpContext) {
    const { quantidade, preco } = await request.validateUsing(alterarBalcaoValidator)
    const valor = paraDecimal(preco)
    if (valor !== null && (Number.isNaN(valor) || valor < 0 || valor > 100_000)) {
      session.flash('erro', 'Preço inválido. Use, por exemplo, 39,90.')
      return response.redirect().toRoute('admin.balcao.index')
    }
    this.balcao.alterar(session, params.variacaoId, quantidade, valor)
    return response.redirect().toRoute('admin.balcao.index')
  }

  async remover({ params, session, response }: HttpContext) {
    this.balcao.alterar(session, params.variacaoId, 0)
    return response.redirect().toRoute('admin.balcao.index')
  }

  async limpar({ session, response }: HttpContext) {
    this.balcao.limpar(session)
    return response.redirect().toRoute('admin.balcao.index')
  }

  async registrar({ request, session, response, auth }: HttpContext) {
    const dados = await request.validateUsing(registrarBalcaoValidator)
    try {
      const venda = await this.balcao.registrar(session, dados, auth.user!.id)
      session.flash('sucesso', `Venda B${venda.numero} registrada: ${brl(venda.total)}.`)
      const faltas = venda.itens.filter((i) => i.faltouNoEstoque > 0)
      if (faltas.length) {
        session.flash(
          'aviso',
          `O estoque do site estava menor que o vendido em: ${faltas.map((i) => i.produtoNome).join(', ')}. Ficou em 0; confira a prateleira.`
        )
      }
    } catch (error) {
      if (!(error instanceof ErroBalcao)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().toRoute('admin.balcao.index')
  }

  async cancelar({ params, session, response }: HttpContext) {
    try {
      const venda = await this.balcao.cancelar(params.id)
      session.flash('sucesso', `Venda B${venda.numero} cancelada. O estoque voltou.`)
      // O estoque voltou: quem pediu "Avise-me" pode ser avisado
      await new AvisoEstoqueService().enviarDisponiveis()
    } catch (error) {
      if (!(error instanceof ErroBalcao)) throw error
      session.flash('erro', error.message)
    }
    return response.redirect().back()
  }
}
