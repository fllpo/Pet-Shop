import vine from '@vinejs/vine'
import { camposEndereco } from '#validators/endereco'
import { FORMAS_PAGAMENTO, STATUS_PEDIDO_SLUGS, TIPOS_ENTREGA } from '#constants/catalogo'

const tiposEntrega = Object.keys(TIPOS_ENTREGA) as (keyof typeof TIPOS_ENTREGA)[]
const formasPagamento = Object.keys(FORMAS_PAGAMENTO) as (keyof typeof FORMAS_PAGAMENTO)[]

/** Checkout: o endereço só é exigido quando o cliente escolhe receber em casa */
export const checkoutValidator = vine.compile(
  vine.object({
    nome: vine.string().trim().minLength(3).maxLength(100),
    telefone: vine.string().trim().minLength(10).maxLength(20),
    tipoEntrega: vine.enum(tiposEntrega),
    formaPagamento: vine.enum(formasPagamento),
    observacoes: vine.string().trim().maxLength(500).optional(),
    endereco: vine.object(camposEndereco).optional().requiredWhen('tipoEntrega', '=', 'domicilio'),
  })
)

export const atualizarStatusValidator = vine.compile(
  vine.object({
    status: vine.enum(STATUS_PEDIDO_SLUGS),
    observacaoInterna: vine.string().trim().maxLength(1000).optional(),
    mensagem: vine.string().trim().maxLength(500).optional(),
    avisar: vine.boolean().optional(),
  })
)
