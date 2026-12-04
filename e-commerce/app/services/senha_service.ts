import { createHash, randomBytes } from 'node:crypto'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import Usuario from '#models/usuario'
import { UsuarioService } from '#services/usuario_service'
import { EmailService } from '#services/email_service'

/** Por quanto tempo o link de redefinição vale */
export const VALIDADE_LINK_MINUTOS = 60
/** Intervalo mínimo entre dois pedidos de link para a mesma conta */
const INTERVALO_MINIMO_SEGUNDOS = 60

export class ErroSenha extends Error {}

const hashDoToken = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * "Esqueci minha senha": gera um link de uso único por e-mail e troca a senha.
 * A resposta para quem pede o link é sempre a mesma, exista ou não a conta,
 * para não revelar quais e-mails estão cadastrados.
 */
export class SenhaService {
  private usuarios = new UsuarioService()
  private emails = new EmailService()

  /** Envia o link se a conta existir. Devolve o token (útil nos testes) ou null. */
  async solicitar(email: string): Promise<string | null> {
    const usuario = await this.usuarios.buscarPorEmail(email)
    if (!usuario) return null

    const recente = await db
      .from('tokens_senha')
      .where('usuario_id', usuario.id)
      .whereNull('usado_em')
      .where(
        'created_at',
        '>',
        DateTime.now().minus({ seconds: INTERVALO_MINIMO_SEGUNDOS }).toJSDate()
      )
      .first()
    if (recente) return null

    const token = randomBytes(32).toString('base64url')
    await db.transaction(async (trx) => {
      // Só o link mais novo vale
      await trx.from('tokens_senha').where('usuario_id', usuario.id).whereNull('usado_em').delete()
      await trx.table('tokens_senha').insert({
        usuario_id: usuario.id,
        token_hash: hashDoToken(token),
        expira_em: DateTime.now().plus({ minutes: VALIDADE_LINK_MINUTOS }).toJSDate(),
      })
    })

    await this.emails.redefinirSenha(usuario, token, VALIDADE_LINK_MINUTOS)
    return token
  }

  /** Conta dona de um token ainda válido (não usado e não expirado), ou null */
  async validar(token: string): Promise<Usuario | null> {
    if (!token || token.length > 100) return null
    const registro = await db
      .from('tokens_senha')
      .where('token_hash', hashDoToken(token))
      .whereNull('usado_em')
      .where('expira_em', '>', new Date())
      .first()
    if (!registro) return null
    return Usuario.find(registro.usuario_id)
  }

  /** Troca a senha e invalida o link (e qualquer outro pendente da conta) */
  async redefinir(token: string, novaSenha: string): Promise<Usuario> {
    const usuario = await this.validar(token)
    if (!usuario) {
      throw new ErroSenha('Este link expirou ou já foi usado. Peça um novo.')
    }

    await db.transaction(async (trx) => {
      usuario.useTransaction(trx)
      usuario.senha = novaSenha
      await usuario.save()
      await trx
        .from('tokens_senha')
        .where('usuario_id', usuario.id)
        .whereNull('usado_em')
        .update({ usado_em: new Date() })
    })

    return usuario
  }
}
