import vine from '@vinejs/vine'
import { PET_SLUGS } from '#constants/catalogo'
import { paraDecimal } from '#utils/formatacao'

/** Aceita "189,90", "1.189,90" ou "189.90" e converte para número */
const PRECO = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$|^\d+(\.\d{1,2})?$/
/** "R$ 1.189,90" e " 189,90 " também valem: tira o R$ e os espaços antes de conferir */
const limparPreco = (valor: unknown) =>
  typeof valor === 'string' ? valor.replace(/R\$/gi, '').replace(/\s+/g, '') : valor
const preco = () =>
  vine
    .string()
    .parse(limparPreco)
    .regex(PRECO)
    .transform((v) => paraDecimal(v) as number)

/**
 * Formulário de produto do painel. Campos vazios chegam como null
 * (convertEmptyStringsToNull), por isso as listas aceitam null e o
 * controller remove as posições vazias.
 */
export const produtoValidator = vine.compile(
  vine.object({
    nome: vine.string().trim().minLength(3).maxLength(150),
    marca: vine.string().trim().maxLength(80).nullable().optional(),
    categoriaId: vine.number().withoutDecimals().positive().nullable().optional(),
    pets: vine.array(vine.enum(PET_SLUGS)).maxLength(PET_SLUGS.length).optional(),
    descricao: vine.string().trim().maxLength(5000).nullable().optional(),
    opcoes: vine.array(vine.string().trim().maxLength(30).nullable()).maxLength(3).optional(),
    detalhes: vine
      .array(
        vine.object({
          nome: vine.string().trim().maxLength(40).nullable().optional(),
          valor: vine.string().trim().maxLength(120).nullable().optional(),
        })
      )
      .maxLength(20)
      .optional(),
    ativo: vine.boolean().optional(),
    destaque: vine.boolean().optional(),
    imagemLink: vine.string().trim().url().maxLength(2000).nullable().optional(),
    variacoes: vine
      .array(
        vine.object({
          id: vine.string().uuid().nullable().optional(),
          sku: vine.string().trim().maxLength(60).nullable().optional(),
          valores: vine
            .array(vine.string().trim().maxLength(60).nullable())
            .maxLength(3)
            .optional(),
          preco: preco(),
          preco_cartao: preco().nullable().optional(),
          preco_antigo: preco().nullable().optional(),
          estoque: vine.number().withoutDecimals().min(0).max(100000),
          ativo: vine.boolean().optional(),
          remover_imagem: vine.boolean().optional(),
          // Foto escolhida nas sugestões (ou colada): baixada ao salvar
          imagem_link: vine.string().trim().url().maxLength(2000).nullable().optional(),
        })
      )
      .minLength(1)
      .maxLength(100),
  })
)

export const filtrosAdminProdutosValidator = vine.compile(
  vine.object({
    q: vine.string().trim().maxLength(100).nullable().optional(),
    categoria: vine.string().trim().maxLength(60).nullable().optional(),
    situacao: vine
      .enum(['visiveis', 'ocultos', 'estoque_baixo', 'sem_estoque'] as const)
      .nullable()
      .optional(),
    page: vine.number().withoutDecimals().min(1).optional(),
  })
)
