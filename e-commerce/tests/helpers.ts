import type { Session } from '@adonisjs/session'
import Produto from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'
import Usuario from '#models/usuario'

let contador = 0
const unico = () => `${Date.now()}-${++contador}`

export async function criarUsuario(dados: Partial<{ isAdmin: boolean; nome: string }> = {}) {
  return Usuario.create({
    nome: dados.nome ?? 'Cliente Teste',
    telefone: '21900000000',
    email: `teste-${unico()}@example.com`,
    senha: 'senha-de-teste',
    isAdmin: dados.isAdmin ?? false,
  })
}

type DadosVariacao = Partial<
  Pick<ProdutoVariacao, 'preco' | 'precoCartao' | 'precoAntigo' | 'estoque' | 'ativo'>
> & {
  atributos?: Record<string, string>
}

/** Produto com as variações informadas (padrão: uma variação simples) */
export async function criarProduto(
  dados: Partial<Pick<Produto, 'nome' | 'opcoes' | 'ativo' | 'pet' | 'categoriaId'>> = {},
  variacoes: DadosVariacao[] = [{}]
) {
  const produto = await Produto.create({
    nome: dados.nome ?? 'Produto Teste',
    slug: `produto-teste-${unico()}`,
    opcoes: dados.opcoes ?? [],
    detalhes: {},
    ativo: dados.ativo ?? true,
    pet: dados.pet ?? null,
    categoriaId: dados.categoriaId ?? null,
    destaque: false,
  })
  await produto.related('variacoes').createMany(
    variacoes.map((v, ordem) => ({
      atributos: v.atributos ?? {},
      preco: v.preco ?? 100,
      precoCartao: v.precoCartao ?? null,
      precoAntigo: v.precoAntigo ?? null,
      estoque: v.estoque ?? 10,
      ativo: v.ativo ?? true,
      ordem,
    }))
  )
  await produto.load('variacoes')
  return produto
}

/** Sessão em memória para testar services que guardam dados na sessão */
export function sessaoFalsa() {
  const dados: Record<string, unknown> = {}
  return {
    get: (chave: string, padrao?: unknown) => dados[chave] ?? padrao,
    put: (chave: string, valor: unknown) => {
      dados[chave] = valor
    },
    forget: (chave: string) => {
      delete dados[chave]
    },
  } as unknown as Session
}
