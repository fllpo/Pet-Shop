import vine from '@vinejs/vine'

const telefone = vine
  .string()
  .trim()
  .regex(/^[\d\s()+-]{10,20}$/)

export const cadastroValidator = vine.compile(
  vine.object({
    nome: vine.string().trim().minLength(3).maxLength(100),
    telefone,
    email: vine.string().trim().email().maxLength(254),
    senha: vine
      .string()
      .minLength(8)
      .maxLength(100)
      .confirmed({ confirmationField: 'senhaConfirmacao' }),
  })
)

export const atualizarPerfilValidator = vine.compile(
  vine.object({
    nome: vine.string().trim().minLength(3).maxLength(100),
    telefone,
  })
)

export const loginValidator = vine.compile(
  vine.object({
    email: vine.string().trim().email().maxLength(254),
    senha: vine.string().minLength(1).maxLength(100),
  })
)

export const esqueciSenhaValidator = vine.compile(
  vine.object({
    email: vine.string().trim().email().maxLength(254),
  })
)

export const redefinirSenhaValidator = vine.compile(
  vine.object({
    senha: vine
      .string()
      .minLength(8)
      .maxLength(100)
      .confirmed({ confirmationField: 'senhaConfirmacao' }),
  })
)

/** Excluir conta: a pessoa digita EXCLUIR para confirmar (vale também para quem entra só pelo Google) */
export const excluirContaValidator = vine.compile(
  vine.object({
    confirmacao: vine.string().trim().toUpperCase().in(['EXCLUIR']),
  })
)
