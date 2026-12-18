import type { Session } from '@adonisjs/session'
import type { Group } from '@japa/runner/core'
import type { ApiResponse } from '@japa/api-client'
import Produto from '#models/produto'
import type ProdutoVariacao from '#models/produto_variacao'
import Usuario from '#models/usuario'
import db from '@adonisjs/lucid/services/db'
import mail from '@adonisjs/mail/services/main'
import limiter from '@adonisjs/limiter/services/main'
import testUtils from '@adonisjs/core/services/test_utils'
import { SecoesService } from '#services/secoes_service'
import { FORMAS_PAGAMENTO_SLUGS, type FormaPagamento } from '#constants/catalogo'

let contador = 0
const unico = () => `${Date.now()}-${++contador}`

/** Senha usada por todos os usuários criados nos testes */
export const SENHA_TESTE = 'senha-de-teste'

export async function criarUsuario(
  dados: Partial<{ isAdmin: boolean; nome: string; email: string }> = {}
) {
  return Usuario.create({
    nome: dados.nome ?? 'Cliente Teste',
    telefone: '21900000000',
    email: dados.email ?? `teste-${unico()}@example.com`,
    senha: SENHA_TESTE,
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
  dados: Partial<Pick<Produto, 'nome' | 'opcoes' | 'ativo' | 'pets' | 'categoriaId'>> = {},
  variacoes: DadosVariacao[] = [{}]
) {
  const produto = await Produto.create({
    nome: dados.nome ?? 'Produto Teste',
    slug: `produto-teste-${unico()}`,
    opcoes: dados.opcoes ?? [],
    detalhes: {},
    ativo: dados.ativo ?? true,
    pets: dados.pets ?? [],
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

/**
 * Prepara um grupo de testes que mexe no banco: cada teste roda numa
 * transação desfeita no fim, com e-mails falsos, limites de tentativa zerados
 * e o cache de configurações da loja limpo antes e depois.
 *   test.group('...', (group) => usarBancoDeTeste(group))
 */
export function usarBancoDeTeste(group: Group) {
  group.each.setup(async () => {
    SecoesService.limparCache()
    mail.fake()
    // Limites de tentativa (login, cadastro...) não passam de um teste para outro
    await limiter.clear()
    const rollback = await testUtils.db().withGlobalTransaction()
    return async () => {
      await rollback()
      mail.restore()
      SecoesService.limparCache()
    }
  })
}

/** Liga só as formas de pagamento informadas (o padrão da loja é sem cartão) */
export async function definirPagamentos(formas: FormaPagamento[]) {
  const desativadas = FORMAS_PAGAMENTO_SLUGS.filter((f) => !formas.includes(f))
  await db.rawQuery(
    `INSERT INTO configuracoes (chave, valor) VALUES ('formas_pagamento_desativadas', ?::jsonb)
     ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor`,
    [JSON.stringify(desativadas)]
  )
  SecoesService.limparCache()
}

/** Endereço válido para checkout e perfil */
export const ENDERECO_TESTE = {
  cep: '26260-000',
  logradouro: 'Rua de Teste',
  numero: '10',
  bairro: 'Cacuia',
  cidade: 'Nova Iguaçu',
  estado: 'RJ',
}

/**
 * Confere se o formulário voltou com erro no campo. No AdonisJS 7 os erros de
 * validação de formulário ficam só em `inputErrorsBag` (o `errors` deixou de
 * recebê-los), por isso o `assertHasValidationError` nativo não serve aqui.
 * Aceita também erros de subcampos: `endereco` casa com `endereco.cep`.
 */
export function assertErroNoCampo(resposta: ApiResponse, campo: string) {
  const erros: Record<string, unknown> = resposta.flashMessage('inputErrorsBag') ?? {}
  const campos = Object.keys(erros)
  resposta.assert!.isTrue(
    campos.some((nome) => nome === campo || nome.startsWith(`${campo}.`)),
    `esperava erro em "${campo}", veio: ${campos.join(', ') || 'nenhum'}`
  )
}

/** Monta o formulário do painel no formato que o navegador envia */
export function formularioProduto(
  dados: { nome: string; categoriaId?: number; opcoes?: string[] },
  variacoes: { valores?: string[]; preco: string; estoque: number; id?: string }[]
) {
  const campos: Record<string, string | number> = {
    nome: dados.nome,
    ativo: 1,
  }
  if (dados.categoriaId) campos.categoriaId = dados.categoriaId
  ;(dados.opcoes ?? []).forEach((o, i) => (campos[`opcoes[${i}]`] = o))
  variacoes.forEach((v, i) => {
    if (v.id) campos[`variacoes[${i}][id]`] = v.id
    campos[`variacoes[${i}][preco]`] = v.preco
    campos[`variacoes[${i}][estoque]`] = v.estoque
    campos[`variacoes[${i}][ativo]`] = 1
    ;(v.valores ?? []).forEach((valor, k) => (campos[`variacoes[${i}][valores][${k}]`] = valor))
  })
  return campos
}
