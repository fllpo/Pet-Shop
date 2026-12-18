import logger from '@adonisjs/core/services/logger'
import env from '#start/env'

/** Uma foto sugerida: a miniatura para mostrar e o link da imagem grande */
export type FotoSugerida = {
  miniatura: string
  url: string
  titulo: string
  origem: string
  largura: number | null
  altura: number | null
}

type Enviar = (url: string, init: RequestInit) => Promise<Response>

export class ErroBuscaImagens extends Error {}

/** Resultados guardados por 6 horas: a mesma busca não gasta crédito de novo */
const VALIDADE_CACHE = 6 * 60 * 60 * 1000
const cache = new Map<string, { quando: number; fotos: FotoSugerida[] }>()

const ehLink = (texto: unknown): texto is string =>
  typeof texto === 'string' && /^https:\/\/[^\s]+$/i.test(texto)

/**
 * Sugestões de foto para o cadastro de produtos (painel).
 *
 * Usa o serviço que tiver chave no .env:
 *   BUSCA_IMAGENS_SERPER_KEY   serper.dev: resultados do Google Imagens
 *   BUSCA_IMAGENS_BRAVE_KEY    api.search.brave.com: busca de imagens do Brave
 * Sem chave, o painel oferece o atalho para o Google Imagens e o campo para
 * colar o link da foto.
 */
export class BuscaImagensService {
  constructor(private enviar: Enviar = (url, init) => fetch(url, init)) {}

  get provedor(): 'serper' | 'brave' | null {
    if (env.get('BUSCA_IMAGENS_SERPER_KEY')) return 'serper'
    if (env.get('BUSCA_IMAGENS_BRAVE_KEY')) return 'brave'
    return null
  }

  static limparCache() {
    cache.clear()
  }

  async buscar(termo: string, limite = 12): Promise<FotoSugerida[]> {
    const provedor = this.provedor
    const busca = termo.trim().replace(/\s+/g, ' ').slice(0, 150)
    if (!provedor || busca.length < 2) return []

    const chave = `${provedor}:${busca.toLowerCase()}`
    const guardado = cache.get(chave)
    if (guardado && Date.now() - guardado.quando < VALIDADE_CACHE)
      return guardado.fotos.slice(0, limite)

    let fotos: FotoSugerida[]
    try {
      fotos = provedor === 'serper' ? await this.serper(busca) : await this.brave(busca)
    } catch (erro) {
      logger.error({ err: erro, provedor }, 'Falha na busca de imagens')
      throw new ErroBuscaImagens('A busca de imagens não respondeu. Tente de novo em instantes.')
    }

    // Só fotos de verdade: links https, sem GIF/SVG e com tamanho razoável
    const boas = fotos.filter(
      (f) =>
        ehLink(f.url) &&
        ehLink(f.miniatura) &&
        !/\.(gif|svg)(\?|$)/i.test(f.url) &&
        (f.largura === null || f.largura >= 250)
    )
    const unicas = [...new Map(boas.map((f) => [f.url, f])).values()]
    if (cache.size > 300) cache.clear()
    cache.set(chave, { quando: Date.now(), fotos: unicas })
    return unicas.slice(0, limite)
  }

  private async lerJson(resposta: Response) {
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`)
    return resposta.json() as Promise<any>
  }

  private async serper(busca: string): Promise<FotoSugerida[]> {
    const dados = await this.lerJson(
      await this.enviar('https://google.serper.dev/images', {
        method: 'POST',
        headers: {
          'X-API-KEY': env.get('BUSCA_IMAGENS_SERPER_KEY')!,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ q: busca, gl: 'br', hl: 'pt-br', num: 20 }),
        signal: AbortSignal.timeout(10_000),
      })
    )
    return (Array.isArray(dados?.images) ? dados.images : []).map((i: any) => ({
      miniatura: i.thumbnailUrl ?? i.imageUrl,
      url: i.imageUrl,
      titulo: String(i.title ?? ''),
      origem: String(i.domain ?? i.source ?? ''),
      largura: Number(i.imageWidth) || null,
      altura: Number(i.imageHeight) || null,
    }))
  }

  private async brave(busca: string): Promise<FotoSugerida[]> {
    const parametros = new URLSearchParams({
      q: busca,
      country: 'BR',
      search_lang: 'pt-br',
      count: '20',
      safesearch: 'strict',
    })
    const dados = await this.lerJson(
      await this.enviar(`https://api.search.brave.com/res/v1/images/search?${parametros}`, {
        headers: {
          'Accept': 'application/json',
          'X-Subscription-Token': env.get('BUSCA_IMAGENS_BRAVE_KEY')!,
        },
        signal: AbortSignal.timeout(10_000),
      })
    )
    return (Array.isArray(dados?.results) ? dados.results : []).map((r: any) => ({
      miniatura: r.thumbnail?.src ?? r.properties?.url,
      url: r.properties?.url ?? r.thumbnail?.src,
      titulo: String(r.title ?? ''),
      origem: String(r.source ?? ''),
      largura: Number(r.properties?.width) || null,
      altura: Number(r.properties?.height) || null,
    }))
  }
}
