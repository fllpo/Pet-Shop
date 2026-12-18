import { randomBytes } from 'node:crypto'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type Usuario from '#models/usuario'
import Pedido from '#models/pedido'

export class ErroConta extends Error {}

/** Pedidos que ainda dependem do cliente (pagamento, retirada, entrega) */
const STATUS_ENCERRADOS = ['concluido', 'cancelado']

/**
 * Exclusão da conta pelo próprio cliente (direito do art. 18 da LGPD):
 *  - sem pedidos: a conta e o endereço são apagados de vez;
 *  - com pedidos: os pedidos ficam (guarda legal de 5 anos e contabilidade da
 *    loja), mas nome, e-mail, telefone, endereço, senha e Google são apagados.
 *    A linha do usuário vira "Conta excluída", sem como entrar de novo.
 * Não exclui com pedido em andamento nem conta de administrador.
 */
export class ContaService {
  async excluir(usuario: Usuario): Promise<{ anonimizada: boolean }> {
    if (usuario.isAdmin) {
      throw new ErroConta('Contas de administrador não podem ser excluídas por aqui.')
    }

    return db.transaction(async (trx) => {
      const pedidos = await Pedido.query({ client: trx })
        .where('usuarioId', usuario.id)
        .select('status')
        .forUpdate()
      if (pedidos.some((p) => !STATUS_ENCERRADOS.includes(p.status))) {
        throw new ErroConta(
          'Você tem pedidos em andamento. Quando eles forem concluídos ou cancelados, a conta pode ser excluída.'
        )
      }

      usuario.useTransaction(trx)
      await trx.from('tokens_senha').where('usuario_id', usuario.id).delete()
      await trx.from('enderecos').where('usuario_id', usuario.id).delete()

      if (pedidos.length === 0) {
        await usuario.delete()
        return { anonimizada: false }
      }

      usuario.merge({
        nome: 'Conta excluída',
        email: `excluida-${usuario.id}@conta-excluida.invalid`,
        telefone: null,
        googleId: null,
        fotoPerfil: null,
        senha: randomBytes(32).toString('hex'),
        excluidoEm: DateTime.now(),
      })
      await usuario.save()
      return { anonimizada: true }
    })
  }
}
