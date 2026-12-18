import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Produto from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'
import type Categoria from '#models/categoria'
import { lerCsv } from '#utils/csv'
import { slugify } from '#utils/formatacao'
import { baixarDaWeb, ErroDownload, type Dependencias } from '#utils/baixar_da_web'
import type { Pet } from '#constants/catalogo'

/**
 * Importação de produtos a partir de uma planilha (Google Sheets ou CSV).
 *
 * Formato esperado: uma linha de cabeçalho (pode haver um título antes) com
 * as colunas abaixo, em qualquer ordem. Só Marca (ou Nome) e Pix são obrigatórias.
 *   Categoria | Nome | Marca | Tipo | Pix | Cartão | Sabor | Fase | Animal | Peso | Tamanho | Cor
 *   | Estoque | Foto | Descrição
 * A coluna Categoria (nome ou slug) vale por linha; sem ela, vale a escolhida no painel.
 *
 * Cada linha é uma variação vendável. Linhas com o mesmo nome de produto viram
 * um produto só, e as colunas Fase, Sabor, Peso, Tamanho e Cor que mudam entre elas viram as
 * opções (ex.: Golden Mini Bits com Fase Adulto/Filhote). As que não mudam
 * viram detalhes fixos.
 *
 * Reimportar a mesma planilha atualiza preço e estoque: cada variação ganha um
 * SKU derivado do nome e das opções, e produtos que já existem (mesmo nome e pet) são
 * reaproveitados em vez de duplicados.
 *
 * A coluna Animal aceita mais de um pet ("Cães e gatos", "cachorro, gato"): o
 * produto aparece nos dois filtros. Reimportar só acrescenta pets, nunca tira.
 */

export const CAMPOS_VARIAVEIS = ['Fase', 'Sabor', 'Peso', 'Tamanho', 'Cor'] as const
type CampoVariavel = (typeof CAMPOS_VARIAVEIS)[number]

export type LinhaPlanilha = {
  /** Número da linha na planilha (para os avisos) */
  numero: number
  /** Só as opções do produto (ex.: { Fase: 'Filhote' }) */
  atributos: Record<string, string>
  preco: number
  precoCartao: number | null
  estoque: number | null
  foto: string | null
  sku: string
}

export type ProdutoPlanilha = {
  nome: string
  slug: string
  /** Da coluna Categoria; undefined = usar a escolhida no painel */
  categoriaId?: number | null
  marca: string | null
  /** [] = não é de um pet específico */
  pets: Pet[]
  descricao: string | null
  opcoes: string[]
  detalhes: Record<string, string>
  foto: string | null
  linhas: LinhaPlanilha[]
}

export type LeituraPlanilha = {
  produtos: ProdutoPlanilha[]
  avisos: string[]
  linhasLidas: number
}

export type AcaoVariacao =
  | { tipo: 'criar'; linha: LinhaPlanilha }
  | {
      tipo: 'atualizar'
      linha: LinhaPlanilha
      variacaoId: string
      antes: { preco: number; precoCartao: number | null; estoque: number }
    }
  | { tipo: 'ignorar'; linha: LinhaPlanilha; motivo: string }

export type PlanoProduto = {
  produto: ProdutoPlanilha
  existente: { id: string; nome: string; temFoto: boolean } | null
  acoes: AcaoVariacao[]
}

export type OpcoesImportacao = {
  categoria: Pick<Categoria, 'id' | 'slug'> | null
  /** Categorias cadastradas, para a coluna Categoria da planilha */
  categorias?: Array<Pick<Categoria, 'id' | 'slug' | 'nome'>>
  /** Atualiza o estoque de variações que já existem (as novas sempre usam a planilha) */
  atualizarEstoque: boolean
}

export class ErroImportacao extends Error {}

// ------------------------------------------------------------- leitura

const COLUNAS: Record<string, (cabecalho: string) => boolean> = {
  nome: (c) => c === 'nome' || c === 'produto' || c === 'nome do produto',
  marca: (c) => c === 'marca',
  tipo: (c) => c === 'tipo' || c === 'linha' || c === 'modelo',
  preco: (c) => c === 'pix' || c.startsWith('preco') || c === 'valor' || c === 'a vista',
  precoCartao: (c) => c.startsWith('cartao') || c === 'preco no cartao',
  Sabor: (c) => c === 'sabor',
  Fase: (c) => c === 'fase' || c === 'idade',
  pet: (c) => c === 'animal' || c === 'pet' || c === 'especie',
  Peso: (c) => c.startsWith('peso'),
  Tamanho: (c) => c.startsWith('tamanho'),
  Cor: (c) => c === 'cor',
  categoria: (c) => c === 'categoria',
  estoque: (c) => c.includes('estoque') || c.startsWith('quantidade') || c === 'qtd',
  foto: (c) => c.includes('foto') || c.includes('imagem'),
  descricao: (c) => c.startsWith('descricao'),
}

const PETS_POR_NOME: Array<[RegExp, Pet]> = [
  [/^(cachorro|cachorros|cao|caes|dog)$/, 'caes'],
  [/^(gato|gatos|cat)$/, 'gatos'],
  [/^(galinha|galinhas|ave|aves|passaro|passaros|calopsita|periquito|frango)$/, 'aves'],
  [/^(peixe|peixes)$/, 'peixes'],
  [/^(coelho|coelhos|roedor|roedores|hamster|porquinho da india)$/, 'roedores'],
]

/** Valores de Animal que não apontam um pet: o produto fica sem pet, sem aviso */
const SEM_PET = /^(todos|varios|geral|-)$/

/** Separa "Cães e gatos", "cachorro, gato", "cães/gatos" em partes */
const SEPARADOR_PETS = /\s*(?:,|;|\/|\+|&|\be\b)\s*/

/** minúsculo, sem acento e sem espaços sobrando, para comparar */
export function normalizar(texto: string | null | undefined) {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function limpar(texto: string | undefined) {
  return (texto ?? '').replace(/\s+/g, ' ').trim()
}

function primeiraMaiuscula(texto: string) {
  return texto ? texto[0].toUpperCase() + texto.slice(1) : texto
}

/** "R$ 1.234,56" -> 1234.56; vazio -> null; texto sem número -> NaN */
export function lerPreco(texto: string | undefined): number | null {
  const limpo = limpar(texto).replace(/r\$\s*/i, '')
  if (!limpo) return null
  const numero = limpo.includes(',')
    ? Number(limpo.replace(/\./g, '').replace(',', '.'))
    : Number(limpo)
  return Number.isFinite(numero) ? Math.round(numero * 100) / 100 : Number.NaN
}

/** "10" -> "10 kg"; "15kg" -> "15 kg"; "500g" -> "500 g" */
export function lerPeso(texto: string | undefined) {
  const limpo = limpar(texto)
  if (!limpo) return ''
  const partes = limpo.match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)$/)
  if (!partes) return limpo
  return `${partes[1]} ${partes[2] ? partes[2].toLowerCase() : 'kg'}`
}

export function lerPet(texto: string | undefined): Pet | null {
  const nome = normalizar(texto)
  return PETS_POR_NOME.find(([padrao]) => padrao.test(nome))?.[1] ?? null
}

/**
 * "Cães e gatos" -> ["caes", "gatos"]. `desconhecidos` lista as partes que não
 * são um pet conhecido (para o aviso).
 */
export function lerPets(texto: string | undefined) {
  const pets: Pet[] = []
  const desconhecidos: string[] = []
  const normalizado = normalizar(texto)
  if (!normalizado || SEM_PET.test(normalizado)) return { pets, desconhecidos }
  for (const parte of normalizado.split(SEPARADOR_PETS).filter(Boolean)) {
    const pet = lerPet(parte)
    if (!pet) desconhecidos.push(parte)
    else if (!pets.includes(pet)) pets.push(pet)
  }
  return { pets, desconhecidos }
}

export function skuDe(nome: string, atributos: Record<string, string>) {
  return slugify([nome, ...Object.values(atributos)].join(' ')).slice(0, 60)
}

/** Lê o texto CSV e agrupa as linhas em produtos com variações */
export function interpretarPlanilha(
  csv: string,
  opcoes: Pick<OpcoesImportacao, 'categoria' | 'categorias'>
): LeituraPlanilha {
  const tabela = lerCsv(csv)
  const avisos: string[] = []

  // O cabeçalho é a primeira linha que tem Marca (ou Nome) e um preço
  const indiceCabecalho = tabela.findIndex((linha) => {
    const cabecalhos = linha.map(normalizar)
    return (
      cabecalhos.some((c) => COLUNAS.marca(c) || COLUNAS.nome(c)) &&
      cabecalhos.some((c) => COLUNAS.preco(c))
    )
  })
  if (indiceCabecalho === -1) {
    throw new ErroImportacao(
      'Não encontrei o cabeçalho da planilha. Ela precisa ter as colunas Marca (ou Nome) e Pix (ou Preço).'
    )
  }

  const cabecalhos = tabela[indiceCabecalho].map(normalizar)
  const coluna: Partial<Record<keyof typeof COLUNAS, number>> = {}
  for (const [campo, reconhece] of Object.entries(COLUNAS)) {
    const indice = cabecalhos.findIndex((c) => c && reconhece(c))
    if (indice !== -1) coluna[campo] = indice
  }

  const categorias = opcoes.categorias ?? []
  const grupos = new Map<string, { produto: ProdutoPlanilha; campos: Record<string, string>[] }>()
  let linhasLidas = 0

  tabela.slice(indiceCabecalho + 1).forEach((celulas, i) => {
    const numero = indiceCabecalho + i + 2
    const valor = (campo: keyof typeof COLUNAS) =>
      coluna[campo] === undefined ? '' : limpar(celulas[coluna[campo]!])
    if (celulas.every((c) => !limpar(c))) return

    const marca = valor('marca')
    const tipo = valor('tipo')
    const nomeColuna = valor('nome')
    if (!nomeColuna && !marca) {
      avisos.push(`Linha ${numero}: sem Marca nem Nome, ignorada.`)
      return
    }
    linhasLidas++

    const preco = lerPreco(valor('preco'))
    if (preco === null || Number.isNaN(preco) || preco <= 0) {
      avisos.push(
        `Linha ${numero} (${nomeColuna || marca}): preço do Pix inválido ou vazio, ignorada.`
      )
      return
    }
    let precoCartao = lerPreco(valor('precoCartao'))
    if (precoCartao !== null && (Number.isNaN(precoCartao) || precoCartao <= 0)) {
      avisos.push(`Linha ${numero}: preço no cartão inválido, ficou sem preço no cartão.`)
      precoCartao = null
    }

    const textoEstoque = valor('estoque')
    let estoque: number | null = null
    if (textoEstoque) {
      estoque = Number(textoEstoque.replace(/\D/g, ''))
      if (!Number.isInteger(estoque)) estoque = null
    }

    // Categoria da linha (coluna Categoria) ou a escolhida no painel
    let categoria: Pick<Categoria, 'id' | 'slug'> | null = opcoes.categoria
    let categoriaId: number | null | undefined
    if (valor('categoria')) {
      const achada = categorias.find(
        (c) =>
          normalizar(c.nome) === normalizar(valor('categoria')) ||
          c.slug === slugify(valor('categoria'))
      )
      if (!achada) {
        avisos.push(
          `Linha ${numero}: categoria "${valor('categoria')}" não existe na loja, o produto fica sem categoria.`
        )
      }
      categoria = achada ?? null
      categoriaId = achada?.id ?? null
    }
    const prefixo = categoria?.slug === 'racao' ? 'Ração' : ''

    const { pets, desconhecidos } = lerPets(valor('pet'))
    if (desconhecidos.length) {
      avisos.push(
        `Linha ${numero}: animal "${valor('pet')}" não reconhecido${pets.length ? ' em parte' : ''}, ${pets.length ? 'ficou só com os conhecidos' : 'ficou sem pet'}.`
      )
    }

    const tipoNoNome = tipo && normalizar(tipo) !== 'comum' ? ` ${tipo}` : ''
    // "Ração Golden para Gato": diferencia da linha de cães quando o tipo está vazio
    const paraGato =
      prefixo && !tipo && pets.length === 1 && pets[0] === 'gatos' ? ' para Gato' : ''
    const nome = limpar(
      nomeColuna || [prefixo, marca].filter(Boolean).join(' ') + tipoNoNome + paraGato
    )
    const slug = slugify(nome)

    const campos: Record<CampoVariavel, string> = {
      Fase: primeiraMaiuscula(valor('Fase')),
      Sabor: primeiraMaiuscula(valor('Sabor')),
      Peso: lerPeso(valor('Peso')),
      Tamanho: valor('Tamanho'),
      Cor: primeiraMaiuscula(valor('Cor')),
    }

    let grupo = grupos.get(slug)
    if (!grupo) {
      grupo = {
        produto: {
          nome,
          slug,
          categoriaId,
          marca: marca || null,
          pets: [],
          descricao: valor('descricao') || null,
          opcoes: [],
          detalhes: {},
          foto: null,
          linhas: [],
        },
        campos: [],
      }
      grupos.set(slug, grupo)
    }
    // Linhas do mesmo produto somam os pets
    for (const pet of pets) if (!grupo.produto.pets.includes(pet)) grupo.produto.pets.push(pet)
    const foto = valor('foto')
    if (foto && !/^https?:\/\//i.test(foto)) {
      avisos.push(`Linha ${numero}: a coluna Foto precisa ser um link (http...), ignorada.`)
    }
    grupo.produto.linhas.push({
      numero,
      atributos: {},
      preco,
      precoCartao,
      estoque,
      foto: /^https?:\/\//i.test(foto) ? foto : null,
      sku: '',
    })
    grupo.campos.push(campos)
  })

  const produtos: ProdutoPlanilha[] = []
  for (const { produto, campos } of grupos.values()) {
    // Opções = campos que mudam dentro do produto; detalhes = campos fixos
    for (const campo of CAMPOS_VARIAVEIS) {
      const valores = new Set(campos.map((c) => normalizar(c[campo])))
      if (valores.size > 1) produto.opcoes.push(campo)
      else if (campos[0][campo]) produto.detalhes[campo] = campos[0][campo]
    }

    const vistos = new Set<string>()
    produto.linhas = produto.linhas.filter((linha, i) => {
      linha.atributos = Object.fromEntries(
        produto.opcoes.map((opcao) => [opcao, campos[i][opcao as CampoVariavel] || '-'])
      )
      linha.sku = skuDe(produto.nome, linha.atributos)
      if (vistos.has(linha.sku)) {
        avisos.push(
          `Linha ${linha.numero} (${produto.nome}): repete outra linha do mesmo produto, ignorada.`
        )
        return false
      }
      vistos.add(linha.sku)
      return true
    })
    produto.foto = produto.linhas.find((l) => l.foto)?.foto ?? null
    produtos.push(produto)
  }

  if (!produtos.length) throw new ErroImportacao('Nenhuma linha válida na planilha.')
  return { produtos, avisos, linhasLidas }
}

/**
 * Baixa uma planilha do Google Sheets como CSV. Ela precisa estar compartilhada
 * como "qualquer pessoa com o link pode ver". A aba usada é a do link (gid).
 */
export async function baixarPlanilhaGoogle(link: string, dependencias?: Dependencias) {
  const id = link.match(/\/spreadsheets\/d\/([\w-]{20,})/)?.[1]
  if (!id) {
    throw new ErroImportacao(
      'Cole o link de uma planilha do Google (docs.google.com/spreadsheets/...).'
    )
  }
  const gid = link.match(/[#&?]gid=(\d+)/)?.[1]
  const url = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}`
  try {
    const { conteudo } = await baixarDaWeb(
      url,
      {
        limiteBytes: 2 * 1024 * 1024,
        tipos: ['text/csv', 'text/plain', 'application/octet-stream'],
        tempoMs: 15_000,
      },
      dependencias
    )
    return conteudo.toString('utf8')
  } catch (erro) {
    if (!(erro instanceof ErroDownload)) throw erro
    throw new ErroImportacao(
      'Não consegui abrir a planilha. No Google Sheets, use Compartilhar > "Qualquer pessoa com o link" e tente de novo.'
    )
  }
}

// ------------------------------------------------------- planejamento

export class ImportacaoService {
  /**
   * Compara a planilha com o catálogo e diz o que vai acontecer com cada
   * linha (criar, atualizar ou ignorar), sem gravar nada.
   */
  async planejar(
    produtos: ProdutoPlanilha[],
    trx?: TransactionClientContract
  ): Promise<PlanoProduto[]> {
    const planos: PlanoProduto[] = []
    for (const produto of produtos) {
      const existente = await this.encontrarProduto(produto, trx)
      if (!existente) {
        planos.push({
          produto,
          existente: null,
          acoes: produto.linhas.map((linha) => ({ tipo: 'criar', linha })),
        })
        continue
      }

      const variacoes = existente.variacoes
      const usadas = new Set<string>()
      const acoes: AcaoVariacao[] = produto.linhas.map((linha) => {
        const variacao =
          variacoes.find((v) => v.sku === linha.sku) ??
          variacoes.find(
            (v) =>
              !v.sku &&
              !usadas.has(v.id) &&
              (produto.opcoes.length
                ? produto.opcoes.every(
                    (o) => normalizar(v.atributos?.[o]) === normalizar(linha.atributos[o])
                  )
                : variacoes.length === 1 ||
                  // Uma linha só na planilha, mas no painel o produto tem opções
                  // (ex.: Sabor Mix/Peixe): acha a variação pelos detalhes da linha
                  (existente.opcoes.length > 0 &&
                    existente.opcoes.every(
                      (o) =>
                        produto.detalhes[o] !== undefined &&
                        normalizar(v.atributos?.[o]) === normalizar(produto.detalhes[o])
                    )))
          )
        if (variacao) {
          usadas.add(variacao.id)
          return {
            tipo: 'atualizar',
            linha,
            variacaoId: variacao.id,
            antes: {
              preco: Number(variacao.preco),
              precoCartao: variacao.precoCartao === null ? null : Number(variacao.precoCartao),
              estoque: variacao.estoque,
            },
          }
        }
        const mesmasOpcoes =
          existente.opcoes.length === produto.opcoes.length &&
          produto.opcoes.every((o) => existente.opcoes.includes(o))
        return mesmasOpcoes && produto.opcoes.length
          ? { tipo: 'criar', linha }
          : {
              tipo: 'ignorar',
              linha,
              motivo: `"${existente.nome}" já existe com outras opções; ajuste pelo painel.`,
            }
      })
      planos.push({
        produto,
        existente: { id: existente.id, nome: existente.nome, temFoto: Boolean(existente.imagem) },
        acoes,
      })
    }
    return planos
  }

  /**
   * Pelo SKU de alguma variação ou, na primeira importação, pelo mesmo nome
   * (sem diferenciar maiúsculas), preferindo o do mesmo pet. O slug não serve:
   * produtos cadastrados antes podem ter o pet no slug (racao-foster-caes).
   */
  private async encontrarProduto(produto: ProdutoPlanilha, trx?: TransactionClientContract) {
    const porSku = await ProdutoVariacao.query({ client: trx })
      .whereIn(
        'sku',
        produto.linhas.map((l) => l.sku)
      )
      .first()
    if (porSku) {
      return Produto.query({ client: trx })
        .preload('variacoes')
        .where('id', porSku.produtoId)
        .first()
    }
    const mesmoNome = await Produto.query({ client: trx })
      .preload('variacoes')
      .whereRaw('lower(nome) = ?', [produto.nome.toLowerCase()])
    const mesmosPets = (p: Produto) =>
      p.pets.length === produto.pets.length && p.pets.every((pet) => produto.pets.includes(pet))
    return (
      mesmoNome.find(mesmosPets) ??
      mesmoNome.find((p) => p.pets.some((pet) => produto.pets.includes(pet))) ??
      (mesmoNome.length === 1 ? mesmoNome[0] : null)
    )
  }

  // ------------------------------------------------------------ gravação

  /**
   * Grava o plano numa transação. Devolve os produtos que ficaram sem foto e
   * têm um link de foto na planilha, para baixar depois (fora da transação).
   */
  async aplicar(produtos: ProdutoPlanilha[], opcoes: OpcoesImportacao) {
    const resumo = {
      produtosCriados: 0,
      variacoesCriadas: 0,
      variacoesAtualizadas: 0,
      ignoradas: 0,
    }
    const fotosParaBaixar: Array<{ produtoId: string; url: string }> = []

    await db.transaction(async (trx) => {
      const planos = await this.planejar(produtos, trx)
      for (const plano of planos) {
        const produto = plano.existente
          ? await Produto.findOrFail(plano.existente.id, { client: trx })
          : await this.criarProduto(plano.produto, opcoes, trx)
        if (!plano.existente) resumo.produtosCriados++

        // Ex.: cadastrado só para cães, a planilha diz "Cães e gatos"
        const petsNovos = plano.produto.pets.filter((pet) => !produto.pets.includes(pet))
        if (plano.existente && petsNovos.length) {
          produto.pets = [...produto.pets, ...petsNovos]
          await produto.save()
        }

        let ordem = await ProdutoVariacao.query({ client: trx })
          .where('produtoId', produto.id)
          .count('* as total')
          .then((r) => Number(r[0].$extras.total))

        for (const acao of plano.acoes) {
          if (acao.tipo === 'ignorar') {
            resumo.ignoradas++
            continue
          }
          const { linha } = acao
          if (acao.tipo === 'atualizar') {
            const variacao = await ProdutoVariacao.findOrFail(acao.variacaoId, { client: trx })
            variacao.merge({ preco: linha.preco, precoCartao: linha.precoCartao, sku: linha.sku })
            if (opcoes.atualizarEstoque && linha.estoque !== null) variacao.estoque = linha.estoque
            await variacao.save()
            resumo.variacoesAtualizadas++
          } else {
            await ProdutoVariacao.create(
              {
                produtoId: produto.id,
                sku: linha.sku,
                atributos: linha.atributos,
                preco: linha.preco,
                precoCartao: linha.precoCartao,
                precoAntigo: null,
                estoque: linha.estoque ?? 0,
                ativo: true,
                ordem: ordem++,
              },
              { client: trx }
            )
            resumo.variacoesCriadas++
          }
        }

        if (!produto.imagem && plano.produto.foto) {
          fotosParaBaixar.push({ produtoId: produto.id, url: plano.produto.foto })
        }
      }
    })

    return { resumo, fotosParaBaixar }
  }

  private async criarProduto(
    dados: ProdutoPlanilha,
    opcoes: OpcoesImportacao,
    trx: TransactionClientContract
  ) {
    let slug = dados.slug || 'produto'
    for (let n = 2; await Produto.query({ client: trx }).where('slug', slug).first(); n++) {
      slug = `${dados.slug}-${n}`
    }
    return Produto.create(
      {
        nome: dados.nome,
        slug,
        marca: dados.marca,
        categoriaId:
          dados.categoriaId === undefined ? (opcoes.categoria?.id ?? null) : dados.categoriaId,
        pets: dados.pets,
        descricao: dados.descricao,
        opcoes: dados.opcoes,
        detalhes: dados.detalhes,
        ativo: true,
        destaque: false,
      },
      { client: trx }
    )
  }
}
