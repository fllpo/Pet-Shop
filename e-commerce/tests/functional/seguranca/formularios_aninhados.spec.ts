import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { PedidoService } from '#services/pedido_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

/**
 * Formulário dentro de formulário não existe em HTML: o navegador ignora o
 * <form> de dentro e o </form> dele fecha o de fora. Os botões que vêm depois
 * ficam fora do formulário e deixam de enviar. Foi assim que "Salvar produto"
 * parou de funcionar quando a prévia do cartão ganhou o coração de favorito.
 */
function formsAninhados(html: string) {
  const semComentarios = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<template[\s\S]*?<\/template>/g, '')
  const problemas: string[] = []
  let aberto: string | null = null
  for (const [tag, fechando, atributos] of semComentarios.matchAll(/<(\/?)form\b([^>]*)>/gi)) {
    if (!fechando) {
      if (aberto) problemas.push(`${tag} dentro de ${aberto}`)
      aberto = `<form${atributos.slice(0, 80)}>`
    } else {
      aberto = null
    }
  }
  return problemas
}

test.group('HTML | nenhum formulário dentro de outro', (group) => {
  usarBancoDeTeste(group)

  test('páginas da loja, da conta e do painel', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    // Uma variação com estoque: o cartão tem o "+" (form) e o coração (form)
    const simples = await criarProduto({ nome: 'Produto Forms Simples' })
    const outro = await criarProduto({ nome: 'Produto Forms Outro' })
    await db.table('favoritos').insert({ usuario_id: cliente.id, produto_id: simples.id })
    const pedido = await new PedidoService().criar(
      cliente.id,
      [
        { variacaoId: simples.variacoes[0].id, quantidade: 1 },
        { variacaoId: outro.variacoes[0].id, quantidade: 1 },
      ],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    const carrinho = [{ variacaoId: simples.variacoes[0].id, quantidade: 1 }]

    const paginas: Array<[string, () => Promise<{ text(): string }>]> = [
      ['editar produto', () => client.get(`/admin/produtos/${simples.id}`).loginAs(admin)],
      ['novo produto', () => client.get('/admin/produtos/novo').loginAs(admin)],
      ['lista do painel', () => client.get('/admin/produtos').loginAs(admin)],
      ['pedido no painel', () => client.get(`/admin/pedidos/${pedido.id}`).loginAs(admin)],
      [
        'venda no balcão',
        () =>
          client
            .get('/admin/balcao')
            .qs({ q: 'Produto Teste' })
            .withSession({
              balcao_v1: [{ variacaoId: simples.variacoes[0].id, quantidade: 1, preco: null }],
            })
            .loginAs(admin),
      ],
      ['início', () => client.get('/').loginAs(cliente)],
      ['catálogo', () => client.get('/produtos').loginAs(cliente)],
      ['produto', () => client.get(`/produtos/${simples.slug}`).loginAs(cliente)],
      [
        'carrinho',
        () => client.get('/carrinho').withSession({ carrinho_v2: carrinho }).loginAs(cliente),
      ],
      [
        'checkout',
        () => client.get('/checkout').withSession({ carrinho_v2: carrinho }).loginAs(cliente),
      ],
      ['favoritos', () => client.get('/conta/favoritos').loginAs(cliente)],
      ['meu pedido', () => client.get(`/conta/pedidos/${pedido.id}`).loginAs(cliente)],
      ['minha conta', () => client.get('/conta').loginAs(cliente)],
    ]
    const problemas: string[] = []
    for (const [nome, abrir] of paginas) {
      const resposta = await abrir()
      for (const p of formsAninhados(resposta.text())) problemas.push(`${nome}: ${p}`)
    }
    assert.deepEqual(problemas, [])
  })

  test('"Salvar produto" fica dentro do formulário do produto', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Produto Botão Salvar' })
    const pagina = await client.get(`/admin/produtos/${produto.id}`).loginAs(admin)
    const html = pagina.text()
    const inicio = html.indexOf('id="form-produto"')
    const fim = html.indexOf('</form>', inicio)
    assert.include(html.slice(inicio, fim), 'Salvar produto')
  })
})
