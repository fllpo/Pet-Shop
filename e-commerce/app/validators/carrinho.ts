import vine from '@vinejs/vine'
import { QUANTIDADE_MAXIMA_ITEM } from '#constants/catalogo'

export const adicionarCarrinhoValidator = vine.compile(
  vine.object({
    variacaoId: vine.string().uuid(),
    quantidade: vine.number().withoutDecimals().min(1).max(QUANTIDADE_MAXIMA_ITEM).optional(),
  })
)

export const atualizarCarrinhoValidator = vine.compile(
  vine.object({
    quantidade: vine.number().withoutDecimals().min(1).max(QUANTIDADE_MAXIMA_ITEM),
  })
)
