import { test } from '@japa/runner'
import edge from 'edge.js'
import loja from '#config/loja'
import mail from '@adonisjs/mail/services/main'
import { EmailService } from '#services/email_service'
import { criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const pedido = {
  numero: 1001,
  cliente: { nome: 'Cliente Exemplo', email: 'cliente@exemplo.com' },
  pagamento: { forma: 'Pix', situacao: 'pendente' },
  pix: null,
  itens: [
    { nome: 'Ração Teste', variacao: 'Filhote', quantidade: 2, precoUnitario: 10, subtotal: 20 },
  ],
  subtotal: 20,
  frete: 0,
  desconto: 0,
  total: 20,
  entrega: { tipo: 'retirada', endereco: null },
  url: 'http://localhost:3333/conta/pedidos/1',
}

const casos: Record<string, Record<string, unknown>> = {
  boas_vindas: { cliente: pedido.cliente },
  pedido_confirmado: { pedido },
  pedido_atualizado: { pedido, status: 'separacao', mensagem: 'Separando!' },
  redefinir_senha: {
    cliente: pedido.cliente,
    url: 'http://localhost:3333/redefinir-senha/abc',
    validadeMinutos: 60,
  },
}

test.group('E-mails', () => {
  for (const [template, dados] of Object.entries(casos)) {
    for (const versao of ['', '_texto']) {
      test(`${template}${versao} renderiza`, async ({ assert }) => {
        const html = await edge.render(`emails/${template}${versao}`, {
          ...dados,
          loja,
          appUrl: 'http://localhost:3333',
        })
        assert.include(html, 'Cliente')
        assert.notInclude(html, 'undefined')
      })
    }
  }
})

test.group('E-mails - imagens', (group) => {
  usarBancoDeTeste(group)

  test('logo e mascote vão anexados no e-mail, sem depender do site', async ({ assert }) => {
    const { messages } = mail.fake()
    const usuario = await criarUsuario()
    await new EmailService().boasVindas(usuario)

    const [enviado] = messages.sent()
    const { message } = enviado.toJSON()
    const anexos = (message.attachments ?? []) as { filename?: string; cid?: string }[]

    assert.sameMembers(
      anexos.map((a) => a.filename),
      ['logo-horizontal-reverso.png', 'mascote.png']
    )
    for (const anexo of anexos) {
      assert.include(String(message.html), `cid:${anexo.cid}`)
    }
    assert.notInclude(String(message.html), 'localhost:3333/images')
  })
})
