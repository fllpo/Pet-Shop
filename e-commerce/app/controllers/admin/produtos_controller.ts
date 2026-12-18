import type { HttpContext } from '@adonisjs/core/http'
import { semPagina, semVazios } from '#utils/formatacao'
import type { Infer } from '@vinejs/vine/types'
import { errors as errosVine } from '@vinejs/vine'
import { normalizar } from '#services/importacao_service'
import { ProdutoService, type DadosProduto } from '#services/produto_service'
import { OPCOES_UPLOAD_IMAGEM } from '#services/imagem_service'
import { produtoValidator, filtrosAdminProdutosValidator } from '#validators/produto'
import { AvisoEstoqueService } from '#services/aviso_estoque_service'
import { ExportacaoService } from '#services/exportacao_service'
import { querRemoverFundo } from '#utils/opcao_fundo'
import { ErroDownload } from '#utils/baixar_da_web'
import type Produto from '#models/produto'

/** Nome amigável de cada campo da tabela de variações */
const CAMPOS_VARIACAO: Record<string, string> = {
  preco: 'o preço Pix está num formato inválido (use 189,90)',
  preco_cartao: 'o preço no cartão está num formato inválido (use 189,90)',
  preco_antigo: 'o preço "De" está num formato inválido (use 189,90)',
  estoque: 'o estoque precisa ser um número inteiro (ex.: 10)',
  sku: 'o código pode ter até 60 caracteres',
  valores: 'o valor da opção pode ter até 60 caracteres',
}

/** "variacoes.1.preco" -> "Variação 2: o preço Pix está num formato inválido (use 189,90)." */
export function mensagemDeErro(campo: string) {
  const variacao = campo.match(/^variacoes\.(\d+)\.(\w+)/)
  if (variacao) {
    const texto = CAMPOS_VARIACAO[variacao[2]] ?? 'confira os campos'
    return `Variação ${Number(variacao[1]) + 1}: ${texto}.`
  }
  if (campo === 'variacoes') return 'Cadastre pelo menos uma variação com preço.'
  if (campo.startsWith('opcoes')) return 'O nome de cada opção pode ter até 30 caracteres.'
  if (campo.startsWith('detalhes'))
    return 'Informações fixas: nome até 40 e valor até 120 caracteres.'
  return 'Confira os campos destacados.'
}

type Formulario = Infer<typeof produtoValidator>

export default class AdminProdutosController {
  private produtos = new ProdutoService()

  /** Planilha (CSV para o Excel) com os produtos dos filtros atuais da lista */
  async exportar({ request, response }: HttpContext) {
    const filtros = await filtrosAdminProdutosValidator
      .validate(semVazios(request.qs()))
      .catch(() => ({}) as Record<string, undefined>)
    const produtos = await this.produtos.todosAdmin({
      q: filtros.q ?? undefined,
      categoria: filtros.categoria ?? undefined,
      situacao: filtros.situacao ?? undefined,
    })
    const data = new Date().toISOString().slice(0, 10)
    response.header('Content-Type', 'text/csv; charset=utf-8')
    response.header('Content-Disposition', `attachment; filename="produtos-lipe-show-${data}.csv"`)
    return new ExportacaoService().planilhaProdutos(produtos)
  }

  async index({ request, view }: HttpContext) {
    const filtros = await filtrosAdminProdutosValidator
      .validate(semVazios(request.qs()))
      .catch(() => ({}) as Record<string, undefined>)
    const [produtos, estatisticas, categorias] = await Promise.all([
      this.produtos.listarAdmin({
        q: filtros.q ?? undefined,
        categoria: filtros.categoria ?? undefined,
        situacao: filtros.situacao ?? undefined,
        pagina: filtros.page,
      }),
      this.produtos.estatisticasAdmin(),
      this.produtos.categorias(),
    ])
    produtos.baseUrl('/admin/produtos').queryString(semPagina(request.qs()))

    return view.render('pages/admin/produtos', { produtos, estatisticas, categorias, filtros })
  }

  async create(ctx: HttpContext) {
    return this.formulario(ctx, null)
  }

  async edit(ctx: HttpContext) {
    const produto = await this.produtos.buscarParaEdicao(ctx.params.id)
    if (!produto) return ctx.response.redirect().toRoute('admin.produtos.index')
    return this.formulario(ctx, produto)
  }

  private async formulario({ view, session }: HttpContext, produto: Produto | null) {
    const categorias = await this.produtos.categorias()

    // Depois de um erro de validação, o editor volta com o que foi digitado
    const antigo = session.flashMessages.get('variacoes') as any[] | undefined
    const opcoesAntigas = session.flashMessages.get('opcoes') as (string | null)[] | undefined
    const opcoes = opcoesAntigas
      ? opcoesAntigas.filter((o): o is string => !!o)
      : (produto?.opcoes ?? [])

    const variacoes = antigo
      ? antigo.map((v) => ({
          id: v.id ?? '',
          sku: v.sku ?? '',
          valores: v.valores ?? [],
          preco: v.preco ?? '',
          precoCartao: v.preco_cartao ?? '',
          precoAntigo: v.preco_antigo ?? '',
          estoque: v.estoque ?? 0,
          ativo: !!v.ativo,
          imagemLink: v.imagem_link ?? '',
        }))
      : (produto?.variacoes ?? []).map((v) => ({
          id: v.id,
          sku: v.sku ?? '',
          atributos: v.atributos,
          valores: opcoes.map((o) => v.atributos[o] ?? ''),
          preco: v.preco,
          precoCartao: v.precoCartao ?? '',
          precoAntigo: v.precoAntigo ?? '',
          estoque: v.estoque,
          ativo: v.ativo,
          imagemUrl: v.imagemUrl,
        }))

    const detalhes = Object.entries(produto?.detalhes ?? {}).map(([nome, valor]) => ({
      nome,
      valor,
    }))

    // Erros de validação das variações, para o editor destacar os campos
    const bag = (session.flashMessages.get('inputErrorsBag') ?? {}) as Record<string, string[]>
    const erros = Object.fromEntries(
      Object.entries(bag).filter(([campo]) => campo.startsWith('variacoes.'))
    )

    return view.render('pages/admin/produto_form', {
      produto,
      categorias,
      opcoes,
      detalhes,
      editor: { opcoes, variacoes, erros },
    })
  }

  async store(ctx: HttpContext) {
    const dados = await this.lerFormulario(ctx)
    if (!dados) return ctx.response.redirect().back()

    const produto = await this.salvar(ctx, null, dados)
    if (!produto) return ctx.response.redirect().back()
    ctx.session.flash('sucesso', `${produto.nome} cadastrado.`)
    return ctx.response.redirect().toRoute('admin.produtos.edit', { id: produto.id })
  }

  async update(ctx: HttpContext) {
    const produto = await this.produtos.buscarParaEdicao(ctx.params.id)
    if (!produto) return ctx.response.redirect().toRoute('admin.produtos.index')

    const dados = await this.lerFormulario(ctx)
    if (!dados) return ctx.response.redirect().back()

    if (!(await this.salvar(ctx, produto, dados))) return ctx.response.redirect().back()
    ctx.session.flash('sucesso', 'Alterações salvas.')
    // Estoque reposto: quem pediu "Avise-me" recebe o e-mail agora
    await new AvisoEstoqueService().enviarDisponiveis()
    return ctx.response.redirect().toRoute('admin.produtos.edit', { id: produto.id })
  }

  /** Traduz erros do banco (código repetido, categoria inexistente) em mensagem */
  private async salvar({ session }: HttpContext, produto: Produto | null, dados: DadosProduto) {
    try {
      return await this.produtos.salvar(produto, dados)
    } catch (error: any) {
      // Foto escolhida por link que não deu para baixar: nada é salvo
      if (error instanceof ErroDownload) {
        session.flashAll()
        session.flash('erro', `Não deu para baixar a foto escolhida: ${error.message}`)
        return null
      }
      const mensagens: Record<string, string> = {
        '23505': 'Já existe uma variação com um desses códigos (SKU).',
        '23503': 'Categoria inválida.',
      }
      if (!mensagens[error?.code]) throw error
      session.flashAll()
      session.flash('erro', mensagens[error.code])
      return null
    }
  }

  async destroy({ params, session, response }: HttpContext) {
    const produto = await this.produtos.buscarParaEdicao(params.id)
    if (!produto) return response.redirect().toRoute('admin.produtos.index')

    const resultado = await this.produtos.excluir(produto)
    session.flash(
      resultado === 'excluido' ? 'sucesso' : 'aviso',
      resultado === 'excluido'
        ? `${produto.nome} excluído.`
        : `${produto.nome} já tem pedidos, então foi apenas escondido da loja.`
    )
    return response.redirect().toRoute('admin.produtos.index')
  }

  /**
   * Valida o formulário e converte para o formato do service.
   * Retorna null (com mensagem na sessão) se algo estiver inconsistente.
   */
  private async lerFormulario({ request, session }: HttpContext): Promise<DadosProduto | null> {
    const falhar = (mensagem: string) => {
      session.flashAll()
      session.flash('erro', mensagem)
      return null
    }

    let form: Formulario
    try {
      form = await request.validateUsing(produtoValidator)
    } catch (erro) {
      if (!(erro instanceof errosVine.E_VALIDATION_ERROR)) throw erro
      // Mensagem que diz qual variação e qual campo, e os campos marcados na tabela
      const mensagens = erro.messages as Array<{ field: string; message: string }>
      const bag: Record<string, string[]> = {}
      for (const m of mensagens) (bag[m.field] ??= []).push(m.message)
      session.flash('inputErrorsBag', bag)
      return falhar(mensagemDeErro(mensagens[0]?.field ?? ''))
    }
    const opcoes = (form.opcoes ?? []).filter((o): o is string => !!o)

    if (new Set(opcoes.map((o) => o.toLowerCase())).size !== opcoes.length) {
      return falhar('Os nomes das opções não podem se repetir.')
    }

    const imagem = request.file('imagem', OPCOES_UPLOAD_IMAGEM)
    if (imagem && !imagem.isValid)
      return falhar('Foto do produto inválida (JPG, PNG ou WEBP até 4 MB).')

    // Combinação de valores (sem diferenciar maiúsculas e espaços) -> linha onde apareceu
    const combinacoes = new Map<string, { linha: number; atributos: Record<string, string> }>()
    const variacoes: DadosProduto['variacoes'] = []

    for (const [i, v] of form.variacoes.entries()) {
      const atributos: Record<string, string> = {}
      for (const [k, opcao] of opcoes.entries()) {
        const valor = v.valores?.[k]
        if (!valor) return falhar(`Preencha "${opcao}" na variação ${i + 1}.`)
        atributos[opcao] = valor
      }

      const chave = JSON.stringify(
        Object.fromEntries(Object.entries(atributos).map(([o, valor]) => [o, normalizar(valor)]))
      )
      const primeira = combinacoes.get(chave)
      if (primeira) {
        const repetida = primeira.linha
        // Marca os valores das duas linhas iguais na tabela
        const bag: Record<string, string[]> = {}
        for (const linha of [repetida, i]) {
          opcoes.forEach(
            (_, k) => (bag[`variacoes.${linha}.valores.${k}`] = ['Igual a outra variação'])
          )
        }
        session.flash('inputErrorsBag', bag)
        const iguais = Object.entries(primeira.atributos)
          .map(([o, valor]) => `${o}: ${valor}`)
          .join(', ')
        return falhar(
          `As variações ${repetida + 1} e ${i + 1} estão iguais (${iguais || 'sem opção'}), e o cliente não teria como escolher entre elas. ` +
            `Mude um dos valores ou acrescente uma opção que as diferencie, como Peso ou Sabor. Se forem produtos diferentes, cadastre cada um separado.`
        )
      }
      combinacoes.set(chave, { linha: i, atributos })

      if (v.preco <= 0) return falhar(`O preço da variação ${i + 1} precisa ser maior que zero.`)

      const foto = request.file(`variacoes.${i}.imagem`, OPCOES_UPLOAD_IMAGEM)
      if (foto && !foto.isValid) return falhar(`Foto da variação ${i + 1} inválida.`)

      variacoes.push({
        id: v.id ?? null,
        sku: v.sku ?? null,
        atributos,
        preco: v.preco,
        precoCartao: v.preco_cartao ?? null,
        precoAntigo: v.preco_antigo ?? null,
        estoque: v.estoque,
        ativo: v.ativo ?? false,
        imagem: foto,
        removerImagem: v.remover_imagem ?? false,
        imagemLink: v.imagem_link ?? null,
      })
    }

    if (!opcoes.length && variacoes.length > 1) {
      return falhar('Para ter mais de uma variação, dê um nome à opção (ex.: Tamanho, Cor, Peso).')
    }

    const detalhes: Record<string, string> = {}
    for (const d of form.detalhes ?? []) {
      if (d.nome && d.valor) detalhes[d.nome] = d.valor
    }

    return {
      nome: form.nome,
      marca: form.marca ?? null,
      categoriaId: form.categoriaId ?? null,
      pets: [...new Set(form.pets ?? [])],
      descricao: form.descricao ?? null,
      opcoes,
      detalhes,
      ativo: form.ativo ?? false,
      destaque: form.destaque ?? false,
      imagem,
      imagemLink: form.imagemLink ?? null,
      removerFundo: querRemoverFundo((campo) => request.input(campo)),
      variacoes,
    }
  }
}
