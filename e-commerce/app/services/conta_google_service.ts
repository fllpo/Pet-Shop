import { randomBytes } from 'node:crypto'
import Usuario from '#models/usuario'
import { UsuarioService } from '#services/usuario_service'

/** O que usamos do perfil que o Google devolve */
export interface PerfilGoogle {
  id: string
  email: string | null
  nome: string | null
  emailVerificado: boolean
}

export class ErroContaGoogle extends Error {}

/**
 * Entrar com Google:
 *  - conta já vinculada (mesmo id do Google): entra;
 *  - e-mail já cadastrado: vincula o Google à conta e entra, mas só se o Google
 *    garantir que o e-mail é verificado. Sem isso, alguém poderia criar uma conta
 *    Google com o e-mail de outra pessoa e tomar a conta dela na loja;
 *  - e-mail novo: cria conta de cliente (nunca admin), com uma senha aleatória
 *    que ninguém conhece. Se quiser entrar com senha, usa "esqueci minha senha".
 */
export class ContaGoogleService {
  private usuarios = new UsuarioService()

  async entrar(perfil: PerfilGoogle): Promise<{ usuario: Usuario; novo: boolean }> {
    if (!perfil.id) throw new ErroContaGoogle('O Google não devolveu os dados da conta.')
    if (!perfil.email || !perfil.emailVerificado) {
      throw new ErroContaGoogle(
        'Seu e-mail no Google ainda não foi verificado. Verifique-o ou entre com e-mail e senha.'
      )
    }

    const vinculada = await Usuario.findBy('googleId', perfil.id)
    if (vinculada) return { usuario: vinculada, novo: false }

    const existente = await this.usuarios.buscarPorEmail(perfil.email)
    if (existente) {
      if (existente.googleId) {
        throw new ErroContaGoogle(
          'Esta conta já está ligada a outra conta do Google. Entre com e-mail e senha.'
        )
      }
      existente.googleId = perfil.id
      await existente.save()
      return { usuario: existente, novo: false }
    }

    const usuario = await Usuario.create({
      nome: this.nomeOuApelido(perfil),
      email: perfil.email.trim().toLowerCase(),
      telefone: null,
      googleId: perfil.id,
      senha: randomBytes(32).toString('hex'),
      isAdmin: false,
    })
    return { usuario, novo: true }
  }

  private nomeOuApelido(perfil: PerfilGoogle) {
    const nome = (perfil.nome ?? '').trim().slice(0, 100)
    return nome.length >= 2 ? nome : perfil.email!.split('@')[0].slice(0, 100)
  }
}
