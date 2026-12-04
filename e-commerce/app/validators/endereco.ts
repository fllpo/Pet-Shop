import vine from '@vinejs/vine'

export const camposEndereco = {
  cep: vine
    .string()
    .trim()
    .regex(/^\d{5}-?\d{3}$/),
  logradouro: vine.string().trim().minLength(3).maxLength(100),
  numero: vine.string().trim().minLength(1).maxLength(20),
  bairro: vine.string().trim().minLength(2).maxLength(100),
  cidade: vine.string().trim().minLength(2).maxLength(100),
  estado: vine
    .string()
    .trim()
    .fixedLength(2)
    .transform((v) => v.toUpperCase()),
  complemento: vine.string().trim().maxLength(100).optional(),
}

export const enderecoValidator = vine.compile(vine.object(camposEndereco))
