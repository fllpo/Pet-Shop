/**
 * Testes de segurança: cada grupo cobre um jeito comum de tentar burlar a loja
 * (digitar /admin, trocar o id na URL, mexer no preço ou na quantidade,
 * fingir pagamento, virar admin, injetar script) e as defesas da aplicação
 * (limite de tentativas, cabeçalhos HTTP, proxy confiável).
 */
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import Pedido from '#models/pedido'
import Produto from '#models/produto'
import Usuario from '#models/usuario'
import {
  SENHA_TESTE,
  assertErroNoCampo,
  criarProduto,
  criarUsuario,
  usarBancoDeTeste,
} from '#tests/helpers'

const UUID_QUALQUER = '00000000-0000-4000-8000-000000000000'
const dadosCliente = { nome: 'Cliente Seguro', telefone: '21999990000' }
const SCRIPT = '<script>alert("xss")</script>'

/** Fecha um pedido de retirada no Pix, com campos extras no formulário se preciso */
async function fecharPedido(
  client: ApiClient,
  usuario: Usuario,
  carrinho: Record<string, unknown>[],
  extras: Record<string, unknown> = {}
) {
  await client
    .post('/checkout')
    .form({ ...dadosCliente, tipoEntrega: 'retirada', formaPagamento: 'pix', ...extras })
    .withSession({ carrinho_v2: carrinho })
    .withCsrfToken()
    .loginAs(usuario)
    .redirects(0)
  return Pedido.query().where('usuarioId', usuario.id).first()
}

test.group('Segurança | acesso ao painel (/admin)', (group) => {
  usarBancoDeTeste(group)

  test('visitante que digita /admin vai para o login', async ({ client }) => {
    for (const url of ['/admin', '/admin/pedidos', '/admin/produtos/novo', '/admin/secoes']) {
      const resposta = await client.get(url).redirects(0)
      resposta.assertStatus(302)
      resposta.assertHeader('location', '/entrar')
    }
  })

  test('cliente logado recebe 404 em qualquer rota do painel', async ({ client, assert }) => {
    const cliente = await criarUsuario()
    const produto = await criarProduto()
    const pedido = await fecharPedido(client, cliente, [
      { variacaoId: produto.variacoes[0].id, quantidade: 1 },
    ])
    assert.exists(pedido)

    for (const url of [
      '/admin',
      '/admin/pedidos',
      `/admin/pedidos/${pedido!.id}`,
      '/admin/produtos',
      `/admin/produtos/${produto.id}`,
      '/admin/secoes',
    ]) {
      const resposta = await client.get(url).loginAs(cliente).redirects(0)
      assert.equal(resposta.status(), 404, `${url} deveria ser 404`)
    }

    // Ações de escrita também não passam
    const mudarStatus = await client
      .put(`/admin/pedidos/${pedido!.id}`)
      .form({ status: 'concluido' })
      .withCsrfToken()
      .loginAs(cliente)
    mudarStatus.assertStatus(404)
    const apagar = await client
      .delete(`/admin/produtos/${produto.id}`)
      .withCsrfToken()
      .loginAs(cliente)
    apagar.assertStatus(404)

    await pedido!.refresh()
    assert.equal(pedido!.status, 'aguardando')
    assert.isFalse(pedido!.pago)
    const produtoDepois = await Produto.findOrFail(produto.id)
    assert.isTrue(produtoDepois.ativo)
  })
})

test.group('Segurança | trocar o id na URL', (group) => {
  usarBancoDeTeste(group)

  test('não cancela nem abre a confirmação do pedido de outra pessoa', async ({
    client,
    assert,
  }) => {
    const dona = await criarUsuario()
    const intrusa = await criarUsuario()
    const produto = await criarProduto({}, [{ estoque: 5 }])
    const pedido = await fecharPedido(client, dona, [
      { variacaoId: produto.variacoes[0].id, quantidade: 2 },
    ])

    const cancelar = await client
      .post(`/conta/pedidos/${pedido!.id}/cancelar`)
      .withCsrfToken()
      .loginAs(intrusa)
      .redirects(0)
    cancelar.assertStatus(404)

    const recebido = await client
      .get(`/conta/pedidos/${pedido!.id}/recebido`)
      .loginAs(intrusa)
      .redirects(0)
    recebido.assertStatus(302)
    recebido.assertHeader('location', '/conta/pedidos')

    await pedido!.refresh()
    assert.equal(pedido!.status, 'aguardando')
    await produto.variacoes[0].refresh()
    assert.equal(produto.variacoes[0].estoque, 3, 'o estoque não volta por cancelamento alheio')
  })

  test('id que não é UUID nem chega ao banco', async ({ client }) => {
    const usuario = await criarUsuario()
    for (const url of ['/conta/pedidos/1', "/conta/pedidos/1' OR '1'='1"]) {
      const resposta = await client.get(url).loginAs(usuario).redirects(0)
      resposta.assertStatus(404)
    }
    const inexistente = await client.get(`/conta/pedidos/${UUID_QUALQUER}`).loginAs(usuario)
    inexistente.assertStatus(404)
  })
})

test.group('Segurança | segredos no navegador', (group) => {
  usarBancoDeTeste(group)

  test('nenhuma página entrega APP_KEY nem a senha do banco', async ({ client, assert }) => {
    const valor = (v: unknown) =>
      typeof v === 'string' ? v : ((v as { release?: () => string })?.release?.() ?? '')
    // Valores curtos demais poderiam aparecer por acaso (um preço, um número)
    const segredos = [valor(env.get('APP_KEY')), valor(env.get('DB_PASSWORD'))].filter(
      (s) => s.length >= 8
    )
    assert.isAbove(segredos.length, 0, 'APP_KEY deveria estar definida nos testes')

    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto()
    const paginas = [
      await client.get('/'),
      await client.get('/produtos'),
      await client.get('/entrar'),
      await client.get('/carrinho'),
      await client.get('/conta').loginAs(admin),
      await client.get('/admin/pedidos').loginAs(admin),
      await client.get(`/admin/produtos/${produto.id}`).loginAs(admin),
    ]
    for (const pagina of paginas) {
      const conteudo = pagina.text() + JSON.stringify(pagina.headers())
      for (const segredo of segredos) assert.notInclude(conteudo, segredo)
    }
  })
})

test.group('Segurança | preço, quantidade, pagamento e cupom', (group) => {
  usarBancoDeTeste(group)

  test('preço enviado pelo formulário ou gravado na sessão é ignorado', async ({
    client,
    assert,
  }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ preco: 100 }])
    const pedido = await fecharPedido(
      client,
      usuario,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 2, preco: 0.01, precoUnitario: 0.01 }],
      { 'preco': 1, 'total': 1, 'subtotal': 1, 'frete': -50, 'itens[0][preco]': 1 }
    )
    assert.exists(pedido)
    assert.equal(Number(pedido!.subtotal), 200)
    assert.equal(Number(pedido!.frete), 0)
    assert.equal(Number(pedido!.total), 200)
  })

  test('não adiciona quantidade negativa, zero, quebrada ou absurda', async ({
    client,
    assert,
  }) => {
    const produto = await criarProduto({}, [{ estoque: 10 }])
    const variacaoId = produto.variacoes[0].id

    for (const quantidade of [-1, 0, 1.5, 999999, 'abc']) {
      const resposta = await client
        .post('/carrinho')
        .form({ variacaoId, quantidade })
        .withCsrfToken()
        .redirects(0)
      assertErroNoCampo(resposta, 'quantidade')
      assert.isUndefined(resposta.session().carrinho_v2, `quantidade ${quantidade} entrou`)
    }

    for (const quantidade of [-1, 0, 2.5]) {
      const resposta = await client
        .put(`/carrinho/${variacaoId}`)
        .form({ quantidade })
        .withSession({ carrinho_v2: [{ variacaoId, quantidade: 1 }] })
        .withCsrfToken()
        .redirects(0)
      assertErroNoCampo(resposta, 'quantidade')
    }
  })

  test('quantidade negativa forjada na sessão não vira pedido', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ preco: 100, estoque: 5 }])
    const variacaoId = produto.variacoes[0].id
    const outro = await criarProduto({}, [{ preco: 50, estoque: 5 }])

    // Um item com -1 tentaria "abater" o valor do outro
    const pedido = await fecharPedido(client, usuario, [
      { variacaoId, quantidade: -1 },
      { variacaoId: outro.variacoes[0].id, quantidade: 1 },
    ])
    if (pedido) {
      assert.equal(Number(pedido.total), 50, 'só o item válido pode entrar')
    }
    await produto.variacoes[0].refresh()
    assert.equal(produto.variacoes[0].estoque, 5, 'estoque não pode subir com quantidade negativa')

    const soNegativo = await client
      .get('/checkout')
      .withSession({ carrinho_v2: [{ variacaoId, quantidade: -3 }] })
      .loginAs(usuario)
      .redirects(0)
    soNegativo.assertHeader('location', '/carrinho')
  })

  test('cliente não consegue se dar o Pix como pago', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    const pedido = await fecharPedido(
      client,
      usuario,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { pago: true, status: 'confirmado', is_pago: 'true' }
    )
    assert.exists(pedido)
    assert.isFalse(pedido!.pago)
    assert.equal(pedido!.status, 'aguardando')

    // E não há rota de cliente que mude o status
    const mudar = await client
      .put(`/admin/pedidos/${pedido!.id}`)
      .form({ status: 'confirmado' })
      .withCsrfToken()
      .loginAs(usuario)
    mudar.assertStatus(404)
    await pedido!.refresh()
    assert.isFalse(pedido!.pago)
  })

  test('campos de cupom ou desconto não mudam o total', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ preco: 80 }])
    const carrinho = [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }]
    const pedido = await fecharPedido(client, usuario, carrinho, {
      'cupom': 'DESCONTO100',
      'desconto': 80,
      'cupons[]': ['A', 'A', 'A'],
    })
    assert.equal(Number(pedido!.total), 80)
  })
})

test.group('Segurança | dados da conta', (group) => {
  usarBancoDeTeste(group)

  test('perfil não aceita virar admin nem trocar e-mail ou senha', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const emailOriginal = usuario.email
    const senhaOriginal = usuario.senha

    await client
      .put('/conta')
      .form({
        nome: 'Nome Novo',
        telefone: '21988887777',
        isAdmin: true,
        is_admin: 'true',
        email: 'outro@example.com',
        senha: 'nova-senha-123',
      })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)

    await usuario.refresh()
    assert.equal(usuario.nome, 'Nome Novo')
    assert.isFalse(usuario.isAdmin)
    assert.equal(usuario.email, emailOriginal)
    assert.equal(usuario.senha, senhaOriginal)
  })
})

test.group('Segurança | script no nome e em campos de texto', (group) => {
  usarBancoDeTeste(group)

  test('nome com <script> sai escapado na conta e no painel', async ({ client, assert }) => {
    const cliente = await criarUsuario({ nome: SCRIPT })
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto()
    const pedido = await fecharPedido(
      client,
      cliente,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { nome: SCRIPT, observacoes: `${SCRIPT}<img src=x onerror=alert(1)>` }
    )
    assert.exists(pedido)

    const paginas = [
      await client.get('/conta').loginAs(cliente),
      await client.get(`/conta/pedidos/${pedido!.id}`).loginAs(cliente),
      await client.get('/admin/pedidos').loginAs(admin),
      await client.get(`/admin/pedidos/${pedido!.id}`).loginAs(admin),
    ]
    for (const pagina of paginas) {
      pagina.assertStatus(200)
      assert.notInclude(pagina.text(), SCRIPT)
      assert.notInclude(pagina.text(), '<img src=x')
    }
    // O texto aparece, só que como texto
    assert.include(paginas[3].text(), '&lt;script&gt;')
  })
})

test.group('Segurança | limite de tentativas', (group) => {
  usarBancoDeTeste(group)

  test('depois de 5 senhas erradas, nem a senha certa entra por um tempo', async ({
    client,
    assert,
  }) => {
    const usuario = await criarUsuario()
    for (let i = 0; i < 5; i++) {
      const errada = await client
        .post('/entrar')
        .form({ email: usuario.email, senha: 'senha-errada' })
        .withCsrfToken()
        .redirects(0)
      errada.assertHeader('location', '/entrar')
    }

    const certa = await client
      .post('/entrar')
      .form({ email: usuario.email, senha: SENHA_TESTE })
      .withCsrfToken()
      .redirects(0)
    certa.assertHeader('location', '/entrar')
    assert.include(String(certa.flashMessage('erro')), 'Muitas tentativas')
  })

  test('login certo não conta como tentativa', async ({ client }) => {
    const usuario = await criarUsuario()
    for (let i = 0; i < 7; i++) {
      const resposta = await client
        .post('/entrar')
        .form({ email: usuario.email, senha: SENHA_TESTE })
        .withCsrfToken()
        .redirects(0)
      resposta.assertStatus(302)
      resposta.assertFlashMissing('erro')
    }
  })

  test('esqueci minha senha aceita 5 pedidos e depois espera', async ({ client, assert }) => {
    for (let i = 0; i < 5; i++) {
      const resposta = await client
        .post('/esqueci-senha')
        .form({ email: `qualquer-${i}@example.com` })
        .withCsrfToken()
        .redirects(0)
      resposta.assertFlashMissing('erro')
    }
    const sexto = await client
      .post('/esqueci-senha')
      .form({ email: 'mais-um@example.com' })
      .withCsrfToken()
      .redirects(0)
    assert.include(String(sexto.flashMessage('erro')), 'Muitas tentativas')
  })

  test('cadastro aceita 5 contas por IP e depois espera', async ({ client, assert }) => {
    const cadastrar = (i: number) =>
      client
        .post('/cadastro')
        .form({
          nome: 'Conta em Massa',
          telefone: '21999990000',
          email: `massa-${i}@example.com`,
          senha: 'senha-forte-123',
          senhaConfirmacao: 'senha-forte-123',
        })
        .withCsrfToken()
        .redirects(0)

    for (let i = 0; i < 5; i++) {
      const resposta = await cadastrar(i)
      resposta.assertFlashMissing('erro')
    }
    const sexta = await cadastrar(5)
    assert.include(String(sexta.flashMessage('erro')), 'Muitas tentativas')
    assert.isNull(await Usuario.findBy('email', 'massa-5@example.com'))
  })
})

test.group('Segurança | cabeçalhos e redirecionamentos', (group) => {
  usarBancoDeTeste(group)

  test('páginas saem com CSP, anti-iframe e nosniff', async ({ client, assert }) => {
    const resposta = await client.get('/')
    const csp = String(resposta.header('content-security-policy') ?? '')
    assert.include(csp, "default-src 'self'")
    assert.include(csp, "object-src 'none'")
    assert.include(csp, "frame-ancestors 'none'")
    assert.notInclude(csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '', 'unsafe')
    resposta.assertHeader('x-frame-options', 'DENY')
    resposta.assertHeader('x-content-type-options', 'nosniff')
  })

  test('páginas logadas não ficam em cache do navegador', async ({ client }) => {
    const usuario = await criarUsuario()
    const resposta = await client.get('/conta').loginAs(usuario)
    resposta.assertStatus(200)
    resposta.assertHeader('cache-control', 'no-store')
  })

  test('voltar nunca leva para outro site (Referer forjado)', async ({ client, assert }) => {
    const resposta = await client
      .post('/carrinho')
      .header('referer', 'https://site-malicioso.example/pegadinha')
      .form({ variacaoId: 'nao-e-uuid' })
      .withCsrfToken()
      .redirects(0)
    resposta.assertStatus(302)
    const destino = String(resposta.header('location'))
    assert.isTrue(destino.startsWith('/'), `redirecionou para ${destino}`)
    assert.notInclude(destino, 'site-malicioso')
  })
})

test.group('Segurança | proxy confiável', () => {
  test('só endereços da rede interna podem informar o IP do cliente', ({ assert }) => {
    const confiar = app.config.get<(endereco: string) => boolean>('app.http.trustProxy')
    for (const interno of [
      '127.0.0.1',
      '::1',
      '10.0.0.5',
      '172.18.0.3',
      '192.168.1.10',
      '::ffff:172.20.0.2',
    ]) {
      assert.isTrue(confiar(interno), interno)
    }
    for (const externo of ['8.8.8.8', '172.32.0.1', '200.10.10.10', '::ffff:8.8.8.8', '11.0.0.1']) {
      assert.isFalse(confiar(externo), externo)
    }
  })
})
