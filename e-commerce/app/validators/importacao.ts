import vine from '@vinejs/vine'
import { OPCOES_UPLOAD_IMAGEM } from '#services/imagem_service'

/** Passo 1: de onde vem a planilha (link do Google ou arquivo CSV) */
export const previaImportacaoValidator = vine.compile(
  vine.object({
    link: vine.string().trim().url().maxLength(500).optional(),
    arquivo: vine.file({ size: '2mb', extnames: ['csv', 'txt'] }).optional(),
    categoriaId: vine.number().withoutDecimals().positive().optional(),
    atualizarEstoque: vine.boolean().optional(),
  })
)

/** Passo 2: confirma o que foi pré-visualizado (o CSV volta num campo escondido) */
export const confirmarImportacaoValidator = vine.compile(
  vine.object({
    csv: vine.string().maxLength(500_000),
    categoriaId: vine.number().withoutDecimals().positive().optional(),
    atualizarEstoque: vine.boolean().optional(),
  })
)

/** Foto de um produto: arquivo enviado ou link de uma imagem */
export const fotoProdutoValidator = vine.compile(
  vine.object({
    link: vine.string().trim().url().maxLength(2000).optional(),
    imagem: vine.file(OPCOES_UPLOAD_IMAGEM).optional(),
  })
)
