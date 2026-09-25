import vine from '@vinejs/vine'

export const criarEnderecoValidator = vine.compile(
  vine.object({
    cep: vine.string().minLength(8).maxLength(9),
    logradouro: vine.string().minLength(3).maxLength(100),
    numero: vine.string().minLength(1),
    cidade: vine.string().minLength(2).maxLength(100),
    bairro: vine.string().minLength(2).maxLength(100),
    estado: vine.string().minLength(2).maxLength(2),
    complemento: vine.string().optional(),
  })
)
