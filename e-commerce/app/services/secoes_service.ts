import db from '@adonisjs/lucid/services/db'
import Categoria from '#models/categoria'
import { PETS, PET_SLUGS, type Pet } from '#constants/catalogo'

export type PetVisivel = { slug: Pet; nome: string; icone: string }

export type Secoes = {
  /** Todas as categorias, visíveis ou não (painel) */
  categorias: Categoria[]
  categoriasVisiveis: Categoria[]
  petsVisiveis: PetVisivel[]
  petsOcultos: Pet[]
  categoriasOcultasIds: number[]
}

const CHAVE_PETS_OCULTOS = 'pets_ocultos'

/**
 * Quais seções (categorias e pets) aparecem na loja. Lido em toda página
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
    const config = await db.from('configuracoes').where('chave', CHAVE_PETS_OCULTOS).first()

    const salvos: unknown = config?.valor ?? []
    const petsOcultos = PET_SLUGS.filter((slug) => Array.isArray(salvos) && salvos.includes(slug))

    return {
      categorias,
      categoriasVisiveis: categorias.filter((c) => c.visivel),
      categoriasOcultasIds: categorias.filter((c) => !c.visivel).map((c) => c.id),
      petsOcultos,
      petsVisiveis: PET_SLUGS.filter((slug) => !petsOcultos.includes(slug)).map((slug) => ({
        slug,
        ...PETS[slug],
      })),
    }
  }

  /** Salva o que fica visível: ids das categorias e slugs dos pets marcados */
  async salvar(categoriasVisiveis: number[], petsVisiveis: Pet[]) {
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
    })

    SecoesService.limparCache()
  }
}
