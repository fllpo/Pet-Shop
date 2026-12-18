import { BaseSeeder } from '@adonisjs/lucid/seeders'
import db from '@adonisjs/lucid/services/db'
import Categoria from '#models/categoria'
import Produto from '#models/produto'
import { slugify } from '#utils/formatacao'
import type { Pet } from '#constants/catalogo'

type Variacao = {
  atributos?: Record<string, string>
  preco: number
  precoCartao?: number
  precoAntigo?: number
  estoque?: number
  imagem?: string
}

type Exemplo = {
  nome: string
  marca?: string
  categoria: string
  pet?: Pet
  imagem?: string
  descricao?: string
  opcoes?: string[]
  detalhes?: Record<string, string>
  destaque?: boolean
  variacoes: Variacao[]
}

/**
 * Catálogo de exemplo. Não duplica: produtos com o mesmo slug são ignorados.
 * Mostra os três formatos possíveis:
 *   - ração com variações de Fase e Peso (Finotrato Gold Filhote/Adulto)
 *   - acessório com Tamanho e Cor (coleira)
 *   - produto simples, com uma variação só
 */
const EXEMPLOS: Exemplo[] = [
  {
    nome: 'Ração Finotrato Gold',
    marca: 'Finotrato',
    categoria: 'racao',
    pet: 'caes',
    imagem: 'dzeejvkb6br9ki3n1qv5uz9i.webp',
    descricao: 'Ração super premium para cães, com proteínas selecionadas e sem corantes.',
    opcoes: ['Fase'],
    detalhes: { Peso: '15 kg' },
    destaque: true,
    variacoes: [
      {
        atributos: { Fase: 'Filhote' },
        preco: 202,
        precoCartao: 205,
        imagem: 'rvd3gygh269tkbgivcnqt4l3.webp',
      },
      { atributos: { Fase: 'Adulto' }, preco: 178, precoCartao: 180, precoAntigo: 189.9 },
    ],
  },
  {
    nome: 'Ração Golden Mini Bits',
    marca: 'Golden',
    categoria: 'racao',
    pet: 'caes',
    opcoes: ['Fase'],
    detalhes: { Sabor: 'Frango e Arroz', Peso: '15 kg' },
    variacoes: [
      { atributos: { Fase: 'Filhote' }, preco: 140, precoCartao: 142 },
      { atributos: { Fase: 'Adulto' }, preco: 170, precoCartao: 172 },
    ],
  },
  {
    nome: 'Ração Golden Especial',
    marca: 'Golden',
    categoria: 'racao',
    pet: 'caes',
    imagem: 'qh0zr4ojudkqa2r4spy2zocz.webp',
    detalhes: { Sabor: 'Carne e Frango', Fase: 'Adulto', Peso: '15 kg' },
    destaque: true,
    variacoes: [{ preco: 160, precoCartao: 163 }],
  },
  {
    nome: 'Ração Foster',
    marca: 'Foster',
    categoria: 'racao',
    pet: 'caes',
    imagem: 'xcn3ahp3lqrfryetvkwaz4bx.webp',
    detalhes: { Sabor: 'Carne', Fase: 'Adulto', Peso: '15 kg' },
    variacoes: [{ preco: 92, precoCartao: 94 }],
  },
  {
    nome: 'Ração Whiskas',
    marca: 'Whiskas',
    categoria: 'racao',
    pet: 'gatos',
    imagem: 'qcf0w5x0jfp4asijqonckjcy.webp',
    opcoes: ['Sabor'],
    detalhes: { Fase: 'Adulto', Peso: '10 kg' },
    destaque: true,
    variacoes: [
      { atributos: { Sabor: 'Peixe' }, preco: 170 },
      { atributos: { Sabor: 'Carne' }, preco: 170 },
    ],
  },
  {
    nome: 'Ração Multicat',
    marca: 'Multicat',
    categoria: 'racao',
    pet: 'gatos',
    imagem: 'a1t2ev0lq2tsmnbifchnlm9j.webp',
    opcoes: ['Linha'],
    detalhes: { Peso: '10 kg' },
    variacoes: [
      { atributos: { Linha: 'Mix' }, preco: 89.9, precoCartao: 92 },
      {
        atributos: { Linha: 'Castrado' },
        preco: 119,
        precoCartao: 123,
        imagem: 'dx59ye1aktqcvh53uhk7nba9.webp',
      },
    ],
  },
  {
    nome: 'Milho para aves',
    categoria: 'racao',
    pet: 'aves',
    imagem: 'auuxoilaprhlmuaxhwbqupuf.webp',
    opcoes: ['Tipo'],
    detalhes: { Peso: '15 kg' },
    variacoes: [
      { atributos: { Tipo: 'Grão' }, preco: 45 },
      { atributos: { Tipo: 'Picado' }, preco: 49 },
    ],
  },
  {
    nome: 'Ração para coelhos',
    categoria: 'racao',
    pet: 'roedores',
    imagem: 'ladzi8wkilikt3hycon1dng5.webp',
    detalhes: { Peso: '20 kg' },
    variacoes: [{ preco: 89 }],
  },
  {
    nome: 'Coleira Ajustável Nylon',
    marca: 'Lipe Show',
    categoria: 'acessorios',
    pet: 'caes',
    descricao: 'Coleira de nylon com fivela de engate rápido e argola para guia. Lavável.',
    opcoes: ['Tamanho', 'Cor'],
    detalhes: { Material: 'Nylon' },
    destaque: true,
    variacoes: [
      { atributos: { Tamanho: 'P', Cor: 'Azul' }, preco: 24.9, estoque: 8 },
      { atributos: { Tamanho: 'P', Cor: 'Laranja' }, preco: 24.9, estoque: 6 },
      { atributos: { Tamanho: 'M', Cor: 'Azul' }, preco: 29.9, estoque: 10 },
      { atributos: { Tamanho: 'M', Cor: 'Laranja' }, preco: 29.9, estoque: 3 },
      { atributos: { Tamanho: 'G', Cor: 'Azul' }, preco: 34.9, estoque: 5 },
      { atributos: { Tamanho: 'G', Cor: 'Laranja' }, preco: 34.9, estoque: 0 },
    ],
  },
  {
    nome: 'Petisco Bifinho de Carne',
    marca: 'Keldog',
    categoria: 'petiscos',
    pet: 'caes',
    opcoes: ['Peso'],
    variacoes: [
      { atributos: { Peso: '65 g' }, preco: 6.9 },
      { atributos: { Peso: '500 g' }, preco: 39.9, precoAntigo: 44.9 },
    ],
  },
]

export default class extends BaseSeeder {
  async run() {
    const todas = await Categoria.all()
    const categorias = new Map(todas.map((c) => [c.slug, c.id]))
    // Rações de exemplo só entram num banco vazio (bancos antigos já têm as migradas)
    const temRacoes = !!(await Produto.query()
      .where('categoria_id', categorias.get('racao') ?? 0)
      .first())

    await db.transaction(async (trx) => {
      for (const exemplo of EXEMPLOS) {
        if (exemplo.categoria === 'racao' && temRacoes) continue
        const slug = slugify(exemplo.nome)
        if (await Produto.query({ client: trx }).where('slug', slug).first()) continue

        const produto = await Produto.create(
          {
            nome: exemplo.nome,
            slug,
            marca: exemplo.marca ?? null,
            categoriaId: categorias.get(exemplo.categoria) ?? null,
            pets: exemplo.pet ? [exemplo.pet] : [],
            descricao: exemplo.descricao ?? null,
            imagem: exemplo.imagem ?? null,
            opcoes: exemplo.opcoes ?? [],
            detalhes: exemplo.detalhes ?? {},
            ativo: true,
            destaque: exemplo.destaque ?? false,
          },
          { client: trx }
        )

        await produto.related('variacoes').createMany(
          exemplo.variacoes.map((v, ordem) => ({
            atributos: v.atributos ?? {},
            preco: v.preco,
            precoCartao: v.precoCartao ?? null,
            precoAntigo: v.precoAntigo ?? null,
            estoque: v.estoque ?? 50,
            imagem: v.imagem ?? null,
            ativo: true,
            ordem,
          }))
        )
      }
    })
  }
}
