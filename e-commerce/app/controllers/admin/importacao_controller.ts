import type { HttpContext } from '@adonisjs/core/http'
import fs from 'node:fs/promises'
import Categoria from '#models/categoria'
import Produto from '#models/produto'
import { ImagemService } from '#services/imagem_service'
import {
  ErroImportacao,
  ImportacaoService,
  baixarPlanilhaGoogle,
  interpretarPlanilha,
} from '#services/importacao_service'
import { ErroDownload } from '#utils/baixar_da_web'
import { decodificarTexto } from '#utils/csv'
import { querRemoverFundo } from '#utils/opcao_fundo'
import { AvisoEstoqueService } from '#services/aviso_estoque_service'
import {
  confirmarImportacaoValidator,
  fotoProdutoValidator,
  previaImportacaoValidator,
} from '#validators/importacao'

/**
 * Importar produtos de uma planilha (com pré-visualização) e completar as
 * fotos que faltam. Regras em ImportacaoService.
 */
export default class AdminImportacaoController {
  private importacao = new ImportacaoService()
  private imagens = new ImagemService()

  async create({ view }: HttpContext) {
    const categorias = await Categoria.query().orderBy('ordem')
    return view.render('pages/admin/importar', { categorias })
  }

  /**
   * Planilha modelo para preencher no Excel: ponto e vírgula e UTF-8 com BOM,
   * que é o que o Excel em português abre direto em colunas e com acentos.
   */
  async modelo({ response }: HttpContext) {
    const linhas = [
      'Categoria;Nome;Marca;Tipo;Sabor;Fase;Peso;Tamanho;Cor;Animal;Pix;Cartão;Estoque;Foto;Descrição',
      'Ração;;Golden;Mini Bits;Frango e arroz;Adulto;15 kg;;;Cachorro;170,00;172,00;10;;',
      'Ração;;Golden;Mini Bits;Frango e arroz;Filhote;15 kg;;;Cachorro;140,00;142,00;5;;',
      'Acessórios;Comedouro de alumínio;;;;;;P;;Cães e gatos;14,99;;8;;',
      'Acessórios;Comedouro de alumínio;;;;;;G;;Cães e gatos;39,90;;4;;',
      'Higiene;Tapete higiênico;Super Secão;;;;;;;Cachorro;59,90;62,90;12;;Pacote com 30 unidades',
    ]
    response.header('Content-Type', 'text/csv; charset=utf-8')
    response.header('Content-Disposition', 'attachment; filename="modelo-produtos-lipe-show.csv"')
    return '\uFEFF' + linhas.join('\r\n') + '\r\n'
  }

  async previa({ request, session, response, view }: HttpContext) {
    const dados = await request.validateUsing(previaImportacaoValidator)
    const categoria = dados.categoriaId ? await Categoria.find(dados.categoriaId) : null
    try {
      let csv: string
      if (dados.arquivo?.tmpPath) csv = decodificarTexto(await fs.readFile(dados.arquivo.tmpPath))
      else if (dados.link) csv = await baixarPlanilhaGoogle(dados.link)
      else throw new ErroImportacao('Cole o link da planilha ou escolha um arquivo CSV.')

      const categorias = await Categoria.all()
      const leitura = interpretarPlanilha(csv, { categoria, categorias })
      const planos = await this.importacao.planejar(leitura.produtos)
      return view.render('pages/admin/importar_previa', {
        planos,
        avisos: leitura.avisos,
        csv,
        categoria,
        atualizarEstoque: Boolean(dados.atualizarEstoque),
        contagem: {
          novos: planos.filter((p) => !p.existente).length,
          atualizar: planos.flatMap((p) => p.acoes).filter((a) => a.tipo === 'atualizar').length,
          criar: planos.flatMap((p) => p.acoes).filter((a) => a.tipo === 'criar').length,
          ignorar: planos.flatMap((p) => p.acoes).filter((a) => a.tipo === 'ignorar').length,
        },
      })
    } catch (erro) {
      if (!(erro instanceof ErroImportacao)) throw erro
      session.flashAll()
      session.flash('erro', erro.message)
      return response.redirect().toRoute('admin.produtos.importar')
    }
  }

  async store({ request, session, response }: HttpContext) {
    const dados = await request.validateUsing(confirmarImportacaoValidator)
    const categoria = dados.categoriaId ? await Categoria.find(dados.categoriaId) : null
    let resultado
    try {
      const categorias = await Categoria.all()
      const leitura = interpretarPlanilha(dados.csv, { categoria, categorias })
      resultado = await this.importacao.aplicar(leitura.produtos, {
        categoria,
        atualizarEstoque: Boolean(dados.atualizarEstoque),
      })
    } catch (erro) {
      if (!(erro instanceof ErroImportacao)) throw erro
      session.flash('erro', erro.message)
      return response.redirect().toRoute('admin.produtos.importar')
    }

    // Fotos com link na planilha: baixadas uma a uma; uma falha não desfaz a importação
    const removerFundo = querRemoverFundo((campo) => request.input(campo))
    let fotosBaixadas = 0
    for (const { produtoId, url } of resultado.fotosParaBaixar) {
      try {
        const produto = await Produto.findOrFail(produtoId)
        produto.imagem = await this.imagens.salvarDeLink(url, 'produtos', undefined, {
          removerFundo,
        })
        await produto.save()
        fotosBaixadas++
      } catch (erro) {
        if (!(erro instanceof ErroDownload)) throw erro
      }
    }

    const { resumo } = resultado
    const partes = [
      `${resumo.produtosCriados} produto(s) novo(s)`,
      `${resumo.variacoesCriadas} variação(ões) criada(s)`,
      `${resumo.variacoesAtualizadas} atualizada(s)`,
    ]
    if (fotosBaixadas) partes.push(`${fotosBaixadas} foto(s) baixada(s)`)
    session.flash('sucesso', `Importação concluída: ${partes.join(', ')}.`)
    await new AvisoEstoqueService().enviarDisponiveis()
    const falhas = resultado.fotosParaBaixar.length - fotosBaixadas
    if (falhas) session.flash('aviso', `${falhas} foto(s) da planilha não puderam ser baixadas.`)
    return response.redirect().toRoute('admin.produtos.fotos')
  }

  /**
   * Produtos com variação à venda sem foto nenhuma (sem foto principal e sem
   * foto própria da variação), com atalho para buscar no Google Imagens. Quem
   * tem foto em todas as variações não aparece, mesmo sem a principal.
   */
  async fotos({ view }: HttpContext) {
    const produtos = await Produto.query()
      .whereNull('imagem')
      .where('ativo', true)
      .whereHas('variacoes', (v) => v.where('ativo', true).whereNull('imagem'))
      .preload('variacoes')
      .orderBy('nome')
    const itens = produtos.map((produto) => {
      const peso = produto.detalhes?.Peso ?? ''
      const termo = [produto.nome, peso].filter(Boolean).join(' ')
      return {
        produto,
        buscaGoogle: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(termo)}`,
      }
    })
    return view.render('pages/admin/fotos', { itens })
  }

  async salvarFoto({ params, request, session, response }: HttpContext) {
    const produto = await Produto.find(params.id)
    if (!produto) return response.redirect().toRoute('admin.produtos.fotos')
    const dados = await request.validateUsing(fotoProdutoValidator)

    try {
      const opcoes = { removerFundo: querRemoverFundo((campo) => request.input(campo)) }
      let nome: string
      if (dados.imagem) nome = await this.imagens.salvar(dados.imagem, 'produtos', opcoes)
      else if (dados.link)
        nome = await this.imagens.salvarDeLink(dados.link, 'produtos', undefined, opcoes)
      else throw new ErroDownload('Cole o link da imagem ou escolha um arquivo.')

      const anterior = produto.imagem
      produto.imagem = nome
      await produto.save()
      await this.imagens.remover(anterior, 'produtos')
      session.flash('sucesso', `Foto de ${produto.nome} salva.`)
    } catch (erro) {
      if (!(erro instanceof ErroDownload)) throw erro
      session.flash('erro', `${produto.nome}: ${erro.message}`)
    }
    return response.redirect().toRoute('admin.produtos.fotos')
  }
}
