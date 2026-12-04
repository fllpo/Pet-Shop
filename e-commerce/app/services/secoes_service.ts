import db from '@adonisjs/lucid/services/db'
import Categoria from '#models/categoria'
import {
  FORMAS_PAGAMENTO,
  FORMAS_PAGAMENTO_SLUGS,
  PETS,
  PET_SLUGS,
  type FormaPagamento,
  type Pet,
} from '#constants/catalogo'

export type PetVisivel = { slug: Pet; nome: string; icone: string }

export type Secoes = {
  /** Todas as categorias, visíveis ou não (painel) */
  categorias: Categoria[]
  categoriasVisiveis: Categoria[]
  petsVisiveis: PetVisivel[]
  petsOcultos: Pet[]
  categoriasOcultasIds: number[]
  /** Formas de pagamento oferecidas no checkout, na ordem de FORMAS_PAGAMENTO */
  formasPagamento: FormaPagamento[]
  /** "Pix ou na retirada", para textos da loja */
  textoPagamento: string
}

const CHAVE_PETS_OCULTOS = 'pets_ocultos'
const CHAVE_PAGAMENTOS_DESATIVADOS = 'formas_pagamento_desativadas'

function lista<T extends string>(valor: unknown, permitidos: T[]): T[] {
  return permitidos.filter((item) => Array.isArray(valor) && valor.includes(item))
}

function juntarComOu(itens: string[]) {
  return itens.length <= 1
    ? (itens[0] ?? '')
    : `${itens.slice(0, -1).join(', ')} ou ${itens.at(-1)}`
}

/**
 * Configurações da loja feitas no painel: quais seções (categorias e pets)
 * aparecem e quais formas de pagamento são aceitas. Lido em toda página
 * (menu), então fica guardado em memória e só é relido quando o painel salva.
 */
let cache: Promise<Secoes> | null = null

export class SecoesService {
  obter(): Promise<Secoes> {
    if (!cache) {
      cache = this.carregar().catch((erro) => {
        cache = null
        throw erro
      })
    }
    return cache
  }

  static limparCache() {
    cache = null
  }

  private async carregar(): Promise<Secoes> {
    const categorias = await Categoria.query().orderBy('ordem')
    const configs = await db
      .from('configuracoes')
      .whereIn('chave', [CHAVE_PETS_OCULTOS, CHAVE_PAGAMENTOS_DESATIVADOS])
    const valor = (chave: string) => configs.find((c) => c.chave === chave)?.valor ?? []

    const petsOcultos = lista(valor(CHAVE_PETS_OCULTOS), PET_SLUGS)
    const desativadas = lista(valor(CHAVE_PAGAMENTOS_DESATIVADOS), FORMAS_PAGAMENTO_SLUGS)
    let formasPagamento = FORMAS_PAGAMENTO_SLUGS.filter((f) => !desativadas.includes(f))
    // Nunca deixa a loja sem forma de pagamento
    if (!formasPagamento.length) formasPagamento = ['pix']

    return {
      categorias,
      categoriasVisiveis: categorias.filter((c) => c.visivel),
      categoriasOcultasIds: categorias.filter((c) => !c.visivel).map((c) => c.id),
      petsOcultos,
      petsVisiveis: PET_SLUGS.filter((slug) => !petsOcultos.includes(slug)).map((slug) => ({
        slug,
        ...PETS[slug],
      })),
      formasPagamento,
      textoPagamento: juntarComOu(formasPagamento.map((f) => FORMAS_PAGAMENTO[f].curto)),
    }
  }

  /**
   * Salva o que fica visível: ids das categorias, slugs dos pets e formas de
   * pagamento marcados. Sem `formasPagamento`, as formas atuais são mantidas.
   */
  async salvar(
    categoriasVisiveis: number[],
    petsVisiveis: Pet[],
    formasPagamento?: FormaPagamento[]
  ) {
    const petsOcultos = PET_SLUGS.filter((slug) => !petsVisiveis.includes(slug))

    await db.transaction(async (trx) => {
      await trx.from('categorias').update({ visivel: false, updated_at: new Date() })
      if (categoriasVisiveis.length) {
        await trx
          .from('categorias')
          .whereIn('id', categoriasVisiveis)
          .update({ visivel: true, updated_at: new Date() })
      }
      await trx.rawQuery(
        `INSERT INTO configuracoes (chave, valor, updated_at) VALUES (?, ?::jsonb, now())
         ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, updated_at = now()`,
        [CHAVE_PETS_OCULTOS, JSON.stringify(petsOcultos)]
      )
      if (formasPagamento) {
        const desativadas = FORMAS_PAGAMENTO_SLUGS.filter((f) => !formasPagamento.includes(f))
        await trx.rawQuery(
          `INSERT INTO configuracoes (chave, valor, updated_at) VALUES (?, ?::jsonb, now())
           ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, updated_at = now()`,
          [CHAVE_PAGAMENTOS_DESATIVADOS, JSON.stringify(desativadas)]
        )
      }
    })

    SecoesService.limparCache()
  }
}
