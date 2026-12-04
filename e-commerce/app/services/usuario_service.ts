import Usuario from '#models/usuario'

export class UsuarioService {
  /** Busca ignorando maiúsculas (contas antigas podem ter e-mail com maiúsculas) */
  async buscarPorEmail(email: string) {
    return Usuario.query().whereRaw('lower(email) = ?', [email.trim().toLowerCase()]).first()
  }

  async criar(dados: { nome: string; telefone: string; email: string; senha: string }) {
    return Usuario.create({ ...dados, email: dados.email.trim().toLowerCase() })
  }
}
