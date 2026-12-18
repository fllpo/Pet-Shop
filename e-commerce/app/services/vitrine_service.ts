import app from '@adonisjs/core/services/app'
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import env from '#start/env'
import loja from '#config/loja'
import Produto from '#models/produto'
import { SecoesService } from '#services/secoes_service'

/** Foto de compartilhamento: 1200x630, JPEG com fundo branco (WhatsApp, Facebook) */
const LARGURA_OG = 1200
const ALTURA_OG = 630
const NOME_FOTO = /^([a-z0-9-]{10,40})\.jpg$/

const escaparXml = (texto: string) =>
  texto.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!
  )

/**
 * O que o site mostra para fora dele: a prévia ao compartilhar um link
 * (Open Graph) e o feed de produtos do Google Shopping e do catálogo do
 * Instagram/Facebook/WhatsApp (o Meta lê o mesmo formato do Google).
 */
export class VitrineService {
  private secoes = new SecoesService()

  get appUrl() {
    return env.get('APP_URL').replace(/\/$/, '')
  }

  /** URL absoluta da foto de compartilhamento de um produto (ou a padrão da loja) */
  urlFotoCompartilhar(imagem: string | null | undefined) {
    const base =
      imagem && /^[a-z0-9-]{10,40}\.webp$/.test(imagem) ? imagem.replace(/\.webp$/, '') : null
    return `${this.appUrl}/og/${base ?? 'padrao'}.jpg`
  }

  /**
   * Gera (uma vez) e devolve o caminho do JPEG de compartilhamento. O nome é
   * conferido por regex: nunca vira um caminho fora da pasta de fotos.
   */
  async fotoCompartilhar(arquivo: string): Promise<string | null> {
    const achado = arquivo.match(NOME_FOTO)
    if (!achado && arquivo !== 'padrao.jpg') return null
    const pasta = app.makePath('public/images/uploads/og')
    const destino = path.join(pasta, arquivo)
    try {
      await fs.access(destino)
      return destino
    } catch {}

    const origem =
      arquivo === 'padrao.jpg'
        ? app.makePath('public/images/mascote.png')
        : app.makePath('public/images/uploads/produtos', `${achado![1]}.webp`)
    try {
      await fs.access(origem)
    } catch {
      return null
    }
    await fs.mkdir(pasta, { recursive: true })
    const foto = await sharp(origem)
      .resize(LARGURA_OG - 120, ALTURA_OG - 60, { fit: 'inside' })
      .toBuffer()
    await sharp({
      create: {
        width: LARGURA_OG,
        height: ALTURA_OG,
        channels: 3,
        background: '#ffffff',
      },
    })
      .composite([{ input: foto, gravity: 'center' }])
      .jpeg({ quality: 85 })
      .toFile(destino)
    return destino
  }

  /** Produtos visíveis na loja, com as variações ativas */
  private async produtosVisiveis() {
    const { categoriasOcultasIds, petsOcultos } = await this.secoes.obter()
    const query = Produto.query()
      .where('ativo', true)
      .whereHas('variacoes', (v) => v.where('ativo', true))
      .preload('variacoes', (v) => v.where('ativo', true))
      .preload('categoria')
      .orderBy('nome')
    if (categoriasOcultasIds.length) {
      query.where((q) =>
        q.whereNull('categoria_id').orWhereNotIn('categoria_id', categoriasOcultasIds)
      )
    }
    if (petsOcultos.length) {
      query.where((q) =>
        q
          .whereRaw('jsonb_array_length(pets) = 0')
          .orWhereRaw('NOT (pets <@ ?::jsonb)', [JSON.stringify(petsOcultos)])
      )
    }
    return query
  }

  /**
   * Feed RSS 2.0 com os campos do Google Merchant Center (g:). Cada variação é
   * um item; as do mesmo produto ficam no mesmo item_group_id.
   */
  async feedProdutos() {
    const produtos = await this.produtosVisiveis()
    const itens: string[] = []
    for (const produto of produtos) {
      const variacoes = produto.variacoes
      for (const v of variacoes) {
        const titulo = [produto.nome, v.descricao].filter(Boolean).join(' - ')
        const descricao =
          produto.descricao ||
          [produto.nome, produto.marca, produto.categoria?.nome, produto.petsNome]
            .filter(Boolean)
            .join(' · ')
        const temDesconto = v.precoAntigo && v.precoAntigo > v.preco
        const campos: Array<[string, string | number | null | undefined]> = [
          ['g:id', v.sku || v.id],
          ['g:item_group_id', variacoes.length > 1 ? produto.id : null],
          ['g:title', titulo.slice(0, 150)],
          ['g:description', descricao.slice(0, 5000)],
          [
            'g:link',
            `${this.appUrl}/produtos/${produto.slug}${variacoes.length > 1 ? `?v=${v.id}` : ''}`,
          ],
          ['g:image_link', this.urlFotoCompartilhar(v.imagem ?? produto.imagem)],
          ['g:availability', v.estoque > 0 ? 'in_stock' : 'out_of_stock'],
          ['g:price', `${(temDesconto ? v.precoAntigo! : v.preco).toFixed(2)} BRL`],
          ['g:sale_price', temDesconto ? `${v.preco.toFixed(2)} BRL` : null],
          ['g:brand', produto.marca || loja.nome],
          ['g:condition', 'new'],
          ['g:identifier_exists', 'no'],
          ['g:product_type', produto.categoria?.nome],
          ...Object.entries(v.atributos)
            .filter(([nome]) => ['Cor', 'Tamanho'].includes(nome))
            .map(([nome, valor]): [string, string] => [
              nome === 'Cor' ? 'g:color' : 'g:size',
              valor,
            ]),
        ]
        itens.push(
          '    <item>\n' +
            campos
              .filter(([, valor]) => valor !== null && valor !== undefined && valor !== '')
              .map(([tag, valor]) => `      <${tag}>${escaparXml(String(valor))}</${tag}>`)
              .join('\n') +
            '\n    </item>'
        )
      }
    }
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
      '  <channel>',
      `    <title>${escaparXml(loja.nome)}</title>`,
      `    <link>${escaparXml(this.appUrl)}</link>`,
      `    <description>${escaparXml(loja.descricao)}</description>`,
      ...itens,
      '  </channel>',
      '</rss>',
      '',
    ].join('\n')
  }
}
