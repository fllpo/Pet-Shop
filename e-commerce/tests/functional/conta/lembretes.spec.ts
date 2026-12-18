import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import mail from '@adonisjs/mail/services/main'
import { DateTime } from 'luxon'
import Categoria from '#models/categoria'
import { EmailService } from '#services/email_service'
import { LembretesService, diasParaAcabar, pesoEmKg } from '#services/lembretes_service'
import { PedidoService } from '#services/pedido_service'
import { emHorarioDeEnvio } from '#services/agendador_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const emDias = (dias: number) => () => DateTime.now().plus({ days: dias })
const emHoras = (horas: number) => () => DateTime.now().plus({ hours: horas })

async function racao(nome: string, peso = '15 kg', pets: Array<'caes' | 'gatos'> = ['caes']) {
  const categoria = await Categoria.firstOrCreate(
    { slug: 'racao' },
    { nome: 'Ração', ordem: 1, visivel: true }
  )
  return criarProduto({ nome, pets, categoriaId: categoria.id, opcoes: ['Peso'] }, [
    { atributos: { Peso: peso }, estoque: 20 },
  ])
}

async function comprar(usuarioId: string, variacaoId: string, quantidade = 1) {
  const pedidos = new PedidoService()
  const pedido = await pedidos.criar(usuarioId, [{ variacaoId, quantidade }], {
    tipoEntrega: 'retirada',
    formaPagamento: 'pix',
  })
  await pedidos.atualizarStatus(pedido, 'concluido')
  return pedido
}

test.group('Lembretes | cálculo da recompra', () => {
  test('lê o peso e estima quando acaba', ({ assert }) => {
    assert.equal(pesoEmKg('Adulto · 15 kg'), 15)
    assert.equal(pesoEmKg('500 g'), 0.5)
    assert.equal(pesoEmKg('2,5kg'), 2.5)
    assert.isNull(pesoEmKg('Filhote'))

    assert.equal(diasParaAcabar(15, 1, ['caes']), 60)
    assert.equal(diasParaAcabar(10, 1, ['gatos']), 120, 'no máximo 120 dias')
    assert.equal(diasParaAcabar(1, 1, ['caes']), 10, 'no mínimo 10 dias')
    assert.equal(diasParaAcabar(null, 1, []), 30)
    assert.equal(diasParaAcabar(15, 1, ['gatos', 'caes']), 60, 'cães e gatos conta como cães')
  })

  test('só envia em horário comercial de Brasília', ({ assert }) => {
    const sp = (hora: number) => DateTime.fromObject({ hour: hora }, { zone: 'America/Sao_Paulo' })
    assert.isTrue(emHorarioDeEnvio(sp(10)))
    assert.isFalse(emHorarioDeEnvio(sp(3)))
    assert.isFalse(emHorarioDeEnvio(sp(22)))
  })
})

test.group('Lembretes | carrinho abandonado', (group) => {
  usarBancoDeTeste(group)

  test('guarda o carrinho de quem está logado e lembra uma vez', async ({ client, assert }) => {
    const { messages } = mail.fake()
    const usuario = await criarUsuario()
    const produto = await criarProduto({ nome: 'Coleira Esquecida Teste' })

    await client
      .post('/carrinho')
      .form({ variacaoId: produto.variacoes[0].id, quantidade: 2 })
      .withCsrfToken()
      .loginAs(usuario)
    const [copia] = await db.from('carrinhos').where('usuario_id', usuario.id)
    assert.deepEqual(copia.itens, [{ variacaoId: produto.variacoes[0].id, quantidade: 2 }])

    // Conta só os e-mails deste cliente: o banco de desenvolvimento pode ter outros carrinhos
    const paraEle = () => messages.sent((m) => m.hasTo(usuario.email))

    // Antes de 3 horas, nada
    await new LembretesService(new EmailService(), emHoras(1)).carrinhosAbandonados()
    assert.lengthOf(paraEle(), 0)

    const depois = new LembretesService(new EmailService(), emHoras(4))
    await depois.carrinhosAbandonados()
    messages.assertSent({ to: usuario.email, subject: 'Você esqueceu alguns itens no carrinho' })
    await depois.carrinhosAbandonados()
    assert.lengthOf(paraEle(), 1, 'o mesmo carrinho não recebe dois e-mails')
  })

  test('quem finalizou a compra ou desligou os lembretes não recebe', async ({ assert }) => {
    mail.fake()
    const comprou = await criarUsuario()
    const desligou = await criarUsuario()
    desligou.receberLembretes = false
    await desligou.save()
    const produto = await criarProduto()
    for (const usuario of [comprou, desligou]) {
      await db.table('carrinhos').insert({
        usuario_id: usuario.id,
        itens: JSON.stringify([{ variacaoId: produto.variacoes[0].id, quantidade: 1 }]),
        atualizado_em: DateTime.now().minus({ hours: 5 }).toJSDate(),
      })
    }
    await new PedidoService().criar(
      comprou.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    assert.equal(await new LembretesService().carrinhosAbandonados(), 0)
  })

  test('"Voltar ao carrinho" do e-mail recupera os itens', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    await db.table('carrinhos').insert({
      usuario_id: usuario.id,
      itens: JSON.stringify([{ variacaoId: produto.variacoes[0].id, quantidade: 3 }]),
    })
    const resposta = await client.get('/carrinho/recuperar').loginAs(usuario).redirects(0)
    resposta.assertHeader('location', '/carrinho')
    assert.deepEqual(resposta.session('carrinho_v2'), [
      { variacaoId: produto.variacoes[0].id, quantidade: 3 },
    ])
  })

  test('finalizar o pedido apaga a cópia do carrinho', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    const itens = [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }]
    await db.table('carrinhos').insert({ usuario_id: usuario.id, itens: JSON.stringify(itens) })
    await client
      .post('/checkout')
      .form({
        nome: 'Cliente',
        telefone: '21999990000',
        tipoEntrega: 'retirada',
        formaPagamento: 'pix',
      })
      .withSession({ carrinho_v2: itens })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    assert.lengthOf(await db.from('carrinhos').where('usuario_id', usuario.id), 0)
  })
})

test.group('Lembretes | recompra de ração', (group) => {
  usarBancoDeTeste(group)

  test('avisa perto do fim da ração e só uma vez', async ({ assert }) => {
    const { messages } = mail.fake()
    const cliente = await criarUsuario()
    const produto = await racao('Ração Lembrete Teste', '15 kg', ['caes'])
    await comprar(cliente.id, produto.variacoes[0].id)

    // 15 kg para cães ~ 60 dias; o lembrete sai com 85% (51 dias)
    assert.equal(await new LembretesService(new EmailService(), emDias(40)).recompra(), 0)
    const servico = new LembretesService(new EmailService(), emDias(52))
    assert.equal(await servico.recompra(), 1)
    messages.assertSent({ to: cliente.email, subject: 'A ração do seu pet deve estar acabando' })
    assert.equal(await servico.recompra(), 0)
  })

  test('pedido já recomprado não gera lembrete: um e-mail por cliente', async ({ assert }) => {
    const { messages } = mail.fake()
    const cliente = await criarUsuario()
    const produto = await racao('Ração Recomprada Teste', '3 kg', ['gatos'])
    const antigo = await comprar(cliente.id, produto.variacoes[0].id)
    await comprar(cliente.id, produto.variacoes[0].id)

    assert.equal(await new LembretesService(new EmailService(), emDias(100)).recompra(), 1)
    assert.lengthOf(messages.sent(), 1)
    await antigo.refresh()
    assert.isNotNull(antigo.lembreteRecompraEm, 'o pedido antigo fica tratado sem e-mail')
  })

  test('produto que não é ração não gera lembrete', async ({ assert }) => {
    mail.fake()
    const cliente = await criarUsuario()
    const coleira = await criarProduto({ nome: 'Coleira Sem Lembrete' })
    await comprar(cliente.id, coleira.variacoes[0].id)
    assert.equal(await new LembretesService(new EmailService(), emDias(100)).recompra(), 0)
  })
})

test.group('Lembretes | descadastro', (group) => {
  usarBancoDeTeste(group)

  test('link assinado do e-mail desliga os lembretes; link adulterado não', async ({
    client,
    assert,
  }) => {
    const usuario = await criarUsuario()
    const link = new EmailService().linkDescadastro(usuario.id)
    const caminho = link.replace(/^https?:\/\/[^/]+/, '')

    const adulterado = await client.get(caminho.replace(/signature=[^&]+/, 'signature=abc'))
    adulterado.assertStatus(404)
    await usuario.refresh()
    assert.isTrue(usuario.receberLembretes)

    const resposta = await client.get(caminho)
    resposta.assertStatus(200)
    resposta.assertTextIncludes('lembretes desligados')
    await usuario.refresh()
    assert.isFalse(usuario.receberLembretes)
  })

  test('cliente liga e desliga em Minha conta', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    await client.put('/conta/lembretes').form({}).withCsrfToken().loginAs(usuario)
    await usuario.refresh()
    assert.isFalse(usuario.receberLembretes)
    await client
      .put('/conta/lembretes')
      .form({ receberLembretes: 1 })
      .withCsrfToken()
      .loginAs(usuario)
    await usuario.refresh()
    assert.isTrue(usuario.receberLembretes)
  })
})
