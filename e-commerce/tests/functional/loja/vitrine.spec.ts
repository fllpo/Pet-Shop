import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import fs from 'node:fs/promises'
import sharp from 'sharp'
import mail from '@adonisjs/mail/services/main'
import { NotificacaoService } from '#services/notificacao_service'
import { EmailService } from '#services/email_service'
import { PedidoService } from '#services/pedido_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Vitrine | prévia de links e feed de produtos', (group) => {
  usarBancoDeTeste(group)

  test('página do produto tem a prévia do WhatsApp com foto e preço', async ({ client }) => {
    const produto = await criarProduto({ nome: 'Caminha Prévia Teste' }, [{ preco: 89.9 }])
    const resposta = await client.get(`/produtos/${produto.slug}`)
    resposta.assertTextIncludes('property="og:title" content="Caminha Prévia Teste"')
    resposta.assertTextIncludes('property="og:image" content="http')
    resposta.assertTextIncludes('/og/padrao.jpg')
    resposta.assertTextIncludes('property="product:price:amount" content="89.90"')
  })

  test('foto de compartilhamento vira JPEG 1200x630; nomes estranhos dão 404', async ({
    client,
    assert,
  }) => {
    const padrao = await client.get('/og/padrao.jpg')
    padrao.assertStatus(200)
    const caminho = app.makePath('public/images/uploads/og/padrao.jpg')
    const meta = await sharp(await fs.readFile(caminho)).metadata()
    assert.equal(meta.format, 'jpeg')
    assert.equal(meta.width, 1200)
    assert.equal(meta.height, 630)

    for (const nome of ['..%2F..%2F.env', 'nao-existe-1234567890.jpg', 'x.png']) {
      const resposta = await client.get(`/og/${nome}`)
      resposta.assertStatus(404)
    }
  })

  test('feed traz cada variação com preço, estoque e link; escondidos ficam fora', async ({
    client,
    assert,
  }) => {
    await criarProduto({ nome: 'Ração Feed & Teste', opcoes: ['Peso'] }, [
      { atributos: { Peso: '1 kg' }, preco: 30, estoque: 5 },
      { atributos: { Peso: '15 kg' }, preco: 150, precoAntigo: 170, estoque: 0 },
    ])
    await criarProduto({ nome: 'Produto Feed Oculto', ativo: false })

    const resposta = await client.get('/feeds/produtos.xml')
    resposta.assertStatus(200)
    resposta.assertHeader('content-type', 'application/xml; charset=utf-8')
    const xml = resposta.text()
    assert.include(xml, '<g:title>Ração Feed &amp; Teste - 1 kg</g:title>')
    assert.include(xml, '<g:price>30.00 BRL</g:price>')
    assert.include(xml, '<g:price>170.00 BRL</g:price>')
    assert.include(xml, '<g:sale_price>150.00 BRL</g:sale_price>')
    assert.include(xml, '<g:availability>out_of_stock</g:availability>')
    assert.notInclude(xml, 'Produto Feed Oculto')
  })
})

test.group('Vitrine | aviso de pedido novo para a loja', (group) => {
  usarBancoDeTeste(group)

  test('e-mail para a loja e mensagem no Telegram', async ({ assert, cleanup }) => {
    const { messages } = mail.fake()
    env.set('LOJA_EMAIL_PEDIDOS', 'equipe@example.com')
    env.set('TELEGRAM_BOT_TOKEN', '123:abc')
    env.set('TELEGRAM_CHAT_ID', '999')
    cleanup(() => {
      env.set('LOJA_EMAIL_PEDIDOS', '')
      env.set('TELEGRAM_BOT_TOKEN', '')
      env.set('TELEGRAM_CHAT_ID', '')
    })

    const cliente = await criarUsuario({ nome: 'Maria Cliente' })
    const produto = await criarProduto({ nome: 'Ração Aviso Teste' })
    const pedido = await new PedidoService().criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 2 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )

    const enviados: Array<{ url: string; corpo: any }> = []
    const notificacoes = new NotificacaoService(new EmailService(), async (url, init) => {
      enviados.push({ url, corpo: JSON.parse(String(init.body)) })
      return new Response('{}', { status: 200 })
    })
    await notificacoes.pedidoNovo(pedido, cliente)

    messages.assertSent({ to: 'equipe@example.com' })
    assert.lengthOf(enviados, 1)
    assert.equal(enviados[0].url, 'https://api.telegram.org/bot123:abc/sendMessage')
    assert.equal(enviados[0].corpo.chat_id, '999')
    assert.include(enviados[0].corpo.text, `#${pedido.numero}`)
    assert.include(enviados[0].corpo.text, '2x Ração Aviso Teste')
    assert.include(enviados[0].corpo.text, 'Maria Cliente')
  })

  test('sem Telegram configurado, só o e-mail', async ({ assert }) => {
    mail.fake()
    const cliente = await criarUsuario()
    const produto = await criarProduto()
    const pedido = await new PedidoService().criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    let chamou = false
    await new NotificacaoService(new EmailService(), async () => {
      chamou = true
      return new Response()
    }).pedidoNovo(pedido, cliente)
    assert.isFalse(chamou)
  })
})
