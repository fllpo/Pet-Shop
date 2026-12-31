import vine from '@vinejs/vine'
import { FORMAS_BALCAO_SLUGS, QUANTIDADE_MAXIMA_ITEM } from '#constants/catalogo'

/** Busca do balcão: nome, marca ou código (leitor de código de barras) */
export const buscaBalcaoValidator = vine.compile(
  vine.object({ q: vine.string().trim().minLength(1).maxLength(100) })
)

export const adicionarBalcaoValidator = vine.compile(
  vine.object({
    variacaoId: vine.string().uuid(),
    quantidade: vine.number().withoutDecimals().min(1).max(QUANTIDADE_MAXIMA_ITEM).optional(),
  })
)

/** Quantidade 0 tira o item. Preço vazio volta ao preço do cadastro. */
export const alterarBalcaoValidator = vine.compile(
  vine.object({
    quantidade: vine.number().withoutDecimals().min(0).max(QUANTIDADE_MAXIMA_ITEM),
    preco: vine.string().trim().maxLength(20).optional(),
  })
)

export const registrarBalcaoValidator = vine.compile(
  vine.object({
    formaPagamento: vine.enum(FORMAS_BALCAO_SLUGS),
    observacao: vine.string().trim().maxLength(300).optional(),
  })
)
