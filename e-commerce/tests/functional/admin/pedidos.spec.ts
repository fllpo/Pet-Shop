import { test } from '@japa/runner'
import mail from '@adonisjs/mail/services/main'
import { PedidoService } from '#services/pedido_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const pedidos = new PedidoService()

test.group('Painel - pedidos', (group) => {
  usarBancoDeTeste(group)

  async function novoPedido() {
    const cliente = await criarUsuario({ nome: 'Cliente Do Pedido' })
    const produto = await criarProduto()
    const pedido = await pedidos.criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    return { cliente, pedido }
  }

  test('lista, filtra e abre o pedido', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const { pedido } = await novoPedido()

    const lista = await client.get('/admin/pedidos').loginAs(admin)
    lista.assertStatus(200)
    lista.assertTextIncludes(`#${pedido.numero}`)

    const filtrada = await client.get('/admin/pedidos').qs({ status: 'aguardando' }).loginAs(admin)
    filtrada.assertTextIncludes(`#${pedido.numero}`)

    const detalhe = await client.get(`/admin/pedidos/${pedido.id}`).loginAs(admin)
    detalhe.assertStatus(200)
    detalhe.assertTextIncludes('Cliente Do Pedido')
  })

  test('muda a etapa e avisa o cliente por e-mail', async ({ client, assert }) => {
    const { messages } = mail.fake()
    const admin = await criarUsuario({ isAdmin: true })
    const { cliente, pedido } = await novoPedido()

    const resposta = await client
      .put(`/admin/pedidos/${pedido.id}`)
      .form({ status: 'separacao', avisar: 1, mensagem: 'Já estamos separando!' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertStatus(302)

    await pedido.refresh()
    assert.equal(pedido.status, 'separacao')
    assert.isTrue(pedido.pago, 'Pix confirmado conta como pago')
    messages.assertSent({ to: cliente.email })
  })

  test('sem "avisar", não envia e-mail', async ({ client }) => {
    const { messages } = mail.fake()
    const admin = await criarUsuario({ isAdmin: true })
    const { pedido } = await novoPedido()

    await client
      .put(`/admin/pedidos/${pedido.id}`)
      .form({ status: 'confirmado', observacaoInterna: 'Conferido' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    messages.assertNoneSent()
  })
})

test.group('Painel - mensagens de WhatsApp do pedido', (group) => {
  usarBancoDeTeste(group)

  test('mostra a mensagem do status atual, com a chave Pix enquanto não pagou', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario({ nome: 'Joana Teste' })
    const produto = await criarProduto({ nome: 'Ração Zap' })
    const pedido = await pedidos.criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 2 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )

    const pagina = await client.get(`/admin/pedidos/${pedido.id}`).loginAs(admin)
    const html = pagina.text()
    assert.include(html, 'data-mensagens-whatsapp')
    assert.include(html, 'Enviar: Aguardando pagamento')
    assert.include(html, 'https://wa.me/5521900000000?text=')
    assert.include(html, 'Olá, Joana!')
    assert.include(html, '2x Ração Zap')
    // Retirada: tem "Pronto para retirada" e não tem "Saiu para entrega"
    assert.include(html, 'link-sutil">Pronto para retirada<')
    assert.notInclude(html, 'link-sutil">Saiu para entrega<')
  })

  test('cliente sem telefone: sem mensagens', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    cliente.telefone = null
    await cliente.save()
    const produto = await criarProduto()
    const pedido = await pedidos.criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    const pagina = await client.get(`/admin/pedidos/${pedido.id}`).loginAs(admin)
    assert.notInclude(pagina.text(), 'data-mensagens-whatsapp')
    assert.include(pagina.text(), 'Sem telefone cadastrado')
  })
})
