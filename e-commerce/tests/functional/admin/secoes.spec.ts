import { test } from '@japa/runner'
import Categoria from '#models/categoria'
import { SecoesService } from '#services/secoes_service'
import { criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Painel - seções da loja', (group) => {
  usarBancoDeTeste(group)

  test('administrador escolhe o que aparece na loja', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const pagina = await client.get('/admin/secoes').loginAs(admin)
    pagina.assertStatus(200)
    pagina.assertTextIncludes('Configurações da loja')

    const petiscos = await Categoria.findByOrFail('slug', 'petiscos')
    const resposta = await client
      .put('/admin/secoes')
      .form({ 'categorias[]': [String(petiscos.id)], 'pets[]': ['caes', 'gatos'] })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertStatus(302)

    const secoes = await new SecoesService().obter()
    assert.deepEqual(
      secoes.categoriasVisiveis.map((c) => c.slug),
      ['petiscos']
    )
    assert.deepEqual(
      secoes.petsVisiveis.map((p) => p.slug),
      ['caes', 'gatos']
    )

    const home = await client.get('/')
    home.assertTextIncludes('/categorias/petiscos')
    assert.notInclude(home.text(), 'pet=aves')
  })

  test('liga e desliga formas de pagamento, sem deixar nenhuma', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const base = { 'pets[]': ['caes'], 'comPagamentos': 1 }

    const nenhuma = await client
      .put('/admin/secoes')
      .form(base)
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    nenhuma.assertFlashMessage('erro', 'Deixe pelo menos uma forma de pagamento ligada.')

    await client
      .put('/admin/secoes')
      .form({ ...base, 'pagamentos[]': ['pix', 'cartao'] })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    SecoesService.limparCache()
    const secoes = await new SecoesService().obter()
    assert.deepEqual(secoes.formasPagamento, ['pix', 'cartao'])
    assert.equal(secoes.textoPagamento, 'Pix ou cartão')

    // Sem Pix nem "Pagar na loja", a retirada ficaria sem pagamento
    const semRetirada = await client
      .put('/admin/secoes')
      .form({ ...base, 'pagamentos[]': ['entrega'] })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    semRetirada.assertFlashMessage(
      'erro',
      '"Retirar na loja" ficaria sem forma de pagamento. Deixe o Pix ou outra opção ligada.'
    )
  })

  test('cartão vem desligado por padrão', async ({ assert }) => {
    const { formasPagamento } = await new SecoesService().obter()
    assert.notInclude(formasPagamento, 'cartao')
  })
})
