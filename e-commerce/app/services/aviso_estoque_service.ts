import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import ProdutoVariacao from '#models/produto_variacao'
import { EmailService } from '#services/email_service'

export class ErroAviso extends Error {}

/**
 * "Avise-me quando chegar". O pedido fica guardado até o produto voltar ao
 * estoque; o aviso sai uma vez só e a linha é apagada (o e-mail de quem não
 * tem conta não fica guardado depois disso).
 */
export class AvisoEstoqueService {
  constructor(private emails = new EmailService()) {}

  async registrar(variacaoId: string, email: string, usuarioId: string | null) {
    const variacao = await ProdutoVariacao.query()
      .where('id', variacaoId)
      .where('ativo', true)
      .whereHas('produto', (p) => p.where('ativo', true))
      .first()
    if (!variacao) throw new ErroAviso('Este produto não está mais à venda.')
    if (variacao.estoque > 0) throw new ErroAviso('Este produto já está em estoque.')

    await db
      .table('avisos_estoque')
      .insert({ variacao_id: variacaoId, email: email.trim().toLowerCase(), usuario_id: usuarioId })
      .onConflict(['variacao_id', 'email'])
      .ignore()
  }

  /**
   * Envia os avisos de tudo que voltou ao estoque. Chamado depois de salvar
   * produto ou importar planilha, e de tempos em tempos pelo agendador.
   */
  async enviarDisponiveis() {
    const avisos: Array<{ id: number; email: string; variacao_id: string }> = await db
      .from('avisos_estoque as a')
      .join('produto_variacoes as v', 'v.id', 'a.variacao_id')
      .join('produtos as p', 'p.id', 'v.produto_id')
      .where('v.estoque', '>', 0)
      .where('v.ativo', true)
      .where('p.ativo', true)
      .select('a.id', 'a.email', 'a.variacao_id')
      .limit(200)
    if (!avisos.length) return 0

    const variacoes = await ProdutoVariacao.query()
      .whereIn('id', [...new Set(avisos.map((a) => a.variacao_id))])
      .preload('produto')
    const porId = new Map(variacoes.map((v) => [v.id, v]))
    const appUrl = env.get('APP_URL').replace(/\/$/, '')

    for (const aviso of avisos) {
      // Apaga antes de enviar: se dois processos rodarem juntos, só um envia
      const apagado = await db.from('avisos_estoque').where('id', aviso.id).delete()
      const variacao = porId.get(aviso.variacao_id)
      if (!Number(apagado) || !variacao) continue
      await this.emails.produtoDisponivel(
        { email: aviso.email },
        {
          nome: variacao.produto.nome,
          variacao: variacao.descricao || null,
          preco: variacao.preco,
          url: `${appUrl}/produtos/${variacao.produto.slug}?v=${variacao.id}`,
        }
      )
    }
    return avisos.length
  }
}
