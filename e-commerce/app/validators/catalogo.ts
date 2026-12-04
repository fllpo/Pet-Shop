import vine from '@vinejs/vine'
import { PET_SLUGS, STATUS_PEDIDO_SLUGS } from '#constants/catalogo'

/** Filtros da query string do catálogo; valores inválidos são ignorados no controller */
export const filtrosCatalogoValidator = vine.compile(
  vine.object({
    q: vine.string().trim().maxLength(100).nullable().optional(),
    categoria: vine.string().trim().maxLength(60).nullable().optional(),
    pet: vine.enum(PET_SLUGS).nullable().optional(),
    ofertas: vine.boolean().optional(),
    ordem: vine
      .enum(['relevancia', 'menor_preco', 'maior_preco', 'novidades'] as const)
      .nullable()
      .optional(),
    page: vine.number().withoutDecimals().min(1).max(10000).optional(),
  })
)

export const filtrosPedidosAdminValidator = vine.compile(
  vine.object({
    status: vine.enum(STATUS_PEDIDO_SLUGS).nullable().optional(),
    q: vine.string().trim().maxLength(100).nullable().optional(),
    page: vine.number().withoutDecimals().min(1).optional(),
  })
)
