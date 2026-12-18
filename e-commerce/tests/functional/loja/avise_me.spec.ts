import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import mail from '@adonisjs/mail/services/main'
import { AvisoEstoqueService } from '#services/aviso_estoque_service'
import { criarProduto, criarUsuario, formularioProduto, usarBancoDeTeste } from '#tests/helpers'

test.group('Avise-me quando chegar', (group) => {
  usarBancoDeTeste(group)

  test('produto esgotado mostra o formulário e guarda o pedido', async ({ client, assert }) => {
    const produto = await criarProduto({ nome: 'Areia Esgotada Teste' }, [{ estoque: 0 }])
    const pagina = await client.get(`/produtos/${produto.slug}`)
    pagina.assertTextIncludes('Avise-me quando chegar')

    const resposta = await client
      .post('/avise-me')
      .form({ variacaoId: produto.variacoes[0].id, email: 'Visitante@Example.com' })
      .withCsrfToken()
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertFlashMessage('sucesso')
    const avisos = await db.from('avisos_estoque').where('variacao_id', produto.variacoes[0].id)
    assert.lengthOf(avisos, 1)
    assert.equal(avisos[0].email, 'visitante@example.com')

    // Pedir de novo não duplica
    await client
      .post('/avise-me')
      .form({ variacaoId: produto.variacoes[0].id, email: 'visitante@example.com' })
      .withCsrfToken()
    const depois = await db.from('avisos_estoque').where('variacao_id', produto.variacoes[0].id)
    assert.lengthOf(depois, 1)
  })

  test('produto com estoque não aceita aviso', async ({ client, assert }) => {
    const produto = await criarProduto({}, [{ estoque: 3 }])
    const resposta = await client
      .post('/avise-me')
      .form({ variacaoId: produto.variacoes[0].id, email: 'a@example.com' })
      .withCsrfToken()
      .redirects(0)
    resposta.assertFlashMessage('erro')
    assert.lengthOf(await db.from('avisos_estoque'), 0)
  })

  test('repor o estoque no painel envia o e-mail uma vez e apaga o pedido', async ({
    client,
    assert,
  }) => {
    const { messages } = mail.fake()
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Ração Reposta Teste' }, [{ estoque: 0 }])
    const variacao = produto.variacoes[0]
    await new AvisoEstoqueService().registrar(variacao.id, 'espera@example.com', null)

    // Sem estoque ainda: nada sai
    assert.equal(await new AvisoEstoqueService().enviarDisponiveis(), 0)

    await client
      .put(`/admin/produtos/${produto.id}`)
      .form(
        formularioProduto({ nome: 'Ração Reposta Teste' }, [
          { id: variacao.id, preco: '100,00', estoque: 5 },
        ])
      )
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)

    messages.assertSent({ to: 'espera@example.com' })
    assert.lengthOf(await db.from('avisos_estoque'), 0)
    assert.equal(await new AvisoEstoqueService().enviarDisponiveis(), 0)
  })
})
