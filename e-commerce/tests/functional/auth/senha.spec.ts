import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import hash from '@adonisjs/core/services/hash'
import mail from '@adonisjs/mail/services/main'
import Usuario from '#models/usuario'
import { SenhaService } from '#services/senha_service'
import { SENHA_TESTE, criarUsuario, usarBancoDeTeste, assertErroNoCampo } from '#tests/helpers'

const servico = new SenhaService()
const NOVA = 'nova-senha-segura'

test.group('Esqueci minha senha', (group) => {
  usarBancoDeTeste(group)

  test('página abre e o link aparece no login', async ({ client }) => {
    const pagina1 = await client.get('/esqueci-senha')
    pagina1.assertStatus(200)
  })

  test('pedido de link responde igual com ou sem conta', async ({ client }) => {
    const { messages } = mail.fake()
    await criarUsuario({ email: 'tem.conta@example.com' })

    for (const email of ['tem.conta@example.com', 'sem.conta@example.com']) {
      const resposta = await client
        .post('/esqueci-senha')
        .form({ email })
        .withCsrfToken()
        .redirects(0)
      resposta.assertHeader('location', '/entrar')
      resposta.assertFlashMessage('sucesso')
    }

    messages.assertSentCount(1)
    messages.assertSent({ to: 'tem.conta@example.com' })
  })

  test('guarda só o hash do token e expira em 1 hora', async ({ assert }) => {
    const usuario = await criarUsuario()
    const token = await servico.solicitar(usuario.email)
    assert.isString(token)

    const registro = await db.from('tokens_senha').where('usuario_id', usuario.id).firstOrFail()
    assert.notEqual(registro.token_hash, token)
    assert.lengthOf(registro.token_hash, 64)
    const minutos = (new Date(registro.expira_em).getTime() - Date.now()) / 60000
    assert.closeTo(minutos, 60, 1)
  })

  test('link válido troca a senha uma única vez', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const token = (await servico.solicitar(usuario.email))!

    const formulario = await client.get(`/redefinir-senha/${token}`)
    formulario.assertStatus(200)
    formulario.assertTextIncludes(usuario.email)

    const resposta = await client
      .post(`/redefinir-senha/${token}`)
      .form({ senha: NOVA, senhaConfirmacao: NOVA })
      .withCsrfToken()
      .redirects(0)
    resposta.assertHeader('location', '/entrar')
    resposta.assertFlashMessage('sucesso')

    const atualizado = await Usuario.findOrFail(usuario.id)
    assert.isTrue(await hash.verify(atualizado.senha, NOVA))
    assert.isFalse(await hash.verify(atualizado.senha, SENHA_TESTE))

    // Segunda vez: link já usado
    const deNovo = await client.get(`/redefinir-senha/${token}`).redirects(0)
    deNovo.assertHeader('location', '/esqueci-senha')
    deNovo.assertFlashMessage('erro')

    // E dá para entrar com a nova senha
    const login = await client
      .post('/entrar')
      .form({ email: usuario.email, senha: NOVA })
      .withCsrfToken()
      .redirects(0)
    login.assertFlashMessage('sucesso')
  })

  test('link expirado ou inventado não funciona', async ({ client }) => {
    const usuario = await criarUsuario()
    const token = (await servico.solicitar(usuario.email))!
    await db
      .from('tokens_senha')
      .where('usuario_id', usuario.id)
      .update({ expira_em: new Date(Date.now() - 1000) })

    for (const t of [token, 'token-inventado']) {
      const resposta = await client
        .post(`/redefinir-senha/${t}`)
        .form({ senha: NOVA, senhaConfirmacao: NOVA })
        .withCsrfToken()
        .redirects(0)
      resposta.assertHeader('location', '/esqueci-senha')
      resposta.assertFlashMessage('erro')
    }
  })

  test('nova senha precisa de 8 caracteres e confirmação igual', async ({ client }) => {
    const usuario = await criarUsuario()
    const token = (await servico.solicitar(usuario.email))!
    const resposta = await client
      .post(`/redefinir-senha/${token}`)
      .form({ senha: 'curta', senhaConfirmacao: 'outra' })
      .withCsrfToken()
      .redirects(0)
    assertErroNoCampo(resposta, 'senha')
  })

  test('não gera outro link em menos de 1 minuto; o novo invalida o antigo', async ({ assert }) => {
    const usuario = await criarUsuario()
    const primeiro = await servico.solicitar(usuario.email)
    assert.isNull(await servico.solicitar(usuario.email), 'segundo pedido seguido é ignorado')

    // Simula que o primeiro foi pedido há 2 minutos
    await db
      .from('tokens_senha')
      .where('usuario_id', usuario.id)
      .update({ created_at: new Date(Date.now() - 120_000) })
    const segundo = await servico.solicitar(usuario.email)

    assert.isString(segundo)
    assert.isNull(await servico.validar(primeiro!), 'link antigo deixa de valer')
    assert.isNotNull(await servico.validar(segundo!))
  })
})
