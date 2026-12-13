import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import { GoogleDriver } from '@adonisjs/ally/drivers/google'
import mail from '@adonisjs/mail/services/main'
import env from '#start/env'
import Usuario from '#models/usuario'
import { criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const STATE = 'state-de-teste'

type PerfilFalso = {
  id: string
  email: string | null
  name?: string | null
  emailVerificationState?: 'verified' | 'unverified'
}

/**
 * Troca só a conversa com o Google (código -> token -> perfil) por um perfil
 * fixo. Todo o resto (state, regras de conta, sessão) roda de verdade.
 */
function simularGoogle(perfil: PerfilFalso) {
  GoogleDriver.prototype.user = async function () {
    return {
      name: 'Pessoa do Google',
      emailVerificationState: 'verified',
      nickName: '',
      avatarUrl: null,
      original: {},
      token: { token: 'x', type: 'bearer' },
      ...perfil,
    } as any
  }
}

/** Volta do Google com o `state` igual ao do cookie, como no fluxo real */
function voltarDoGoogle(client: ApiClient, extras = '') {
  return client
    .get(`/entrar/google/retorno?code=codigo-falso&state=${STATE}${extras}`)
    .withEncryptedCookie('google_oauth_state', STATE)
    .redirects(0)
}

test.group('Login com Google', (group) => {
  usarBancoDeTeste(group)
  const userOriginal = GoogleDriver.prototype.user

  group.each.setup(() => {
    env.set('GOOGLE_CLIENT_ID', 'cliente-de-teste.apps.googleusercontent.com')
    env.set('GOOGLE_CLIENT_SECRET', 'segredo-de-teste')
    return () => {
      GoogleDriver.prototype.user = userOriginal
      env.set('GOOGLE_CLIENT_ID', '')
      env.set('GOOGLE_CLIENT_SECRET', '')
    }
  })

  test('botão só aparece com o Google configurado', async ({ client, assert }) => {
    const ligado = await client.get('/entrar')
    ligado.assertTextIncludes('href="/entrar/google"')
    const cadastro = await client.get('/cadastro')
    cadastro.assertTextIncludes('Criar conta com Google')

    env.set('GOOGLE_CLIENT_ID', '')
    const desligado = await client.get('/entrar')
    assert.notInclude(desligado.text(), '/entrar/google')

    const rota = await client.get('/entrar/google').redirects(0)
    rota.assertHeader('location', '/entrar')
    rota.assertFlashMessage('erro')
  })

  test('manda para o Google com state e a URL de retorno da loja', async ({ client, assert }) => {
    const resposta = await client.get('/entrar/google').redirects(0)
    resposta.assertStatus(302)
    const destino = new URL(String(resposta.header('location')))
    assert.equal(destino.origin, 'https://accounts.google.com')
    assert.isAbove((destino.searchParams.get('state') ?? '').length, 10)
    assert.match(destino.searchParams.get('redirect_uri') ?? '', /\/entrar\/google\/retorno$/)
    assert.include(destino.searchParams.get('scope') ?? '', 'email')
    resposta.assertCookie('google_oauth_state')
  })

  test('cria conta de cliente para e-mail novo', async ({ client, assert }) => {
    const { messages } = mail.fake()
    simularGoogle({ id: 'google-123', email: 'Nova.Pessoa@Gmail.com', name: 'Nova Pessoa' })

    const resposta = await voltarDoGoogle(client)
    resposta.assertHeader('location', '/')
    resposta.assertFlashMessage('sucesso')

    const usuario = await Usuario.findByOrFail('email', 'nova.pessoa@gmail.com')
    assert.equal(usuario.googleId, 'google-123')
    assert.equal(usuario.nome, 'Nova Pessoa')
    assert.isFalse(usuario.isAdmin, 'login com Google nunca cria administrador')
    assert.isNull(usuario.telefone)
    assert.isTrue(usuario.senha.startsWith('$scrypt'), 'senha aleatória guardada só como hash')
    messages.assertSent({ to: 'nova.pessoa@gmail.com' })
  })

  test('vincula o Google a uma conta que já existe com o mesmo e-mail', async ({
    client,
    assert,
  }) => {
    const existente = await criarUsuario({ email: 'cliente.antigo@example.com' })
    simularGoogle({ id: 'google-456', email: 'CLIENTE.ANTIGO@example.com' })

    const resposta = await voltarDoGoogle(client)
    resposta.assertHeader('location', '/')

    await existente.refresh()
    assert.equal(existente.googleId, 'google-456')
    const contas = await Usuario.query().whereRaw('lower(email) = ?', [
      'cliente.antigo@example.com',
    ])
    assert.lengthOf(contas, 1, 'não cria conta duplicada')
  })

  test('entra pela conta vinculada mesmo se o e-mail mudou no Google', async ({ client }) => {
    const usuario = await criarUsuario()
    usuario.googleId = 'google-789'
    await usuario.save()
    simularGoogle({ id: 'google-789', email: 'outro-email@gmail.com' })

    const resposta = await voltarDoGoogle(client)
    resposta.assertHeader('location', '/')
    resposta.assertFlashMessage('sucesso')
  })

  test('e-mail não verificado no Google não entra nem toma conta', async ({ client, assert }) => {
    const vitima = await criarUsuario({ email: 'vitima@example.com' })
    simularGoogle({
      id: 'google-atacante',
      email: 'vitima@example.com',
      emailVerificationState: 'unverified',
    })

    const resposta = await voltarDoGoogle(client)
    resposta.assertHeader('location', '/entrar')
    resposta.assertFlashMessage('erro')
    await vitima.refresh()
    assert.isNull(vitima.googleId)
  })

  test('conta já ligada a outro Google não é religada', async ({ client, assert }) => {
    const usuario = await criarUsuario({ email: 'ligada@example.com' })
    usuario.googleId = 'google-original'
    await usuario.save()
    simularGoogle({ id: 'google-intruso', email: 'ligada@example.com' })

    const resposta = await voltarDoGoogle(client)
    resposta.assertHeader('location', '/entrar')
    resposta.assertFlashMessage('erro')
    await usuario.refresh()
    assert.equal(usuario.googleId, 'google-original')
  })

  test('retorno com state diferente do cookie é recusado', async ({ client, assert }) => {
    simularGoogle({ id: 'google-csrf', email: 'csrf@gmail.com' })

    const semCookie = await client
      .get(`/entrar/google/retorno?code=codigo-falso&state=${STATE}`)
      .redirects(0)
    semCookie.assertHeader('location', '/entrar')
    semCookie.assertFlashMessage('erro')

    const outroState = await client
      .get('/entrar/google/retorno?code=codigo-falso&state=forjado')
      .withEncryptedCookie('google_oauth_state', STATE)
      .redirects(0)
    outroState.assertHeader('location', '/entrar')

    assert.isNull(await Usuario.findBy('email', 'csrf@gmail.com'))
  })

  test('cancelar na tela do Google volta para o login', async ({ client }) => {
    const resposta = await voltarDoGoogle(client, '&error=access_denied')
    resposta.assertHeader('location', '/entrar')
    resposta.assertFlashMessage('info')
  })

  test('falha ao falar com o Google mostra erro amigável', async ({ client }) => {
    GoogleDriver.prototype.user = async function () {
      throw new Error('rede fora')
    }
    const resposta = await voltarDoGoogle(client)
    resposta.assertHeader('location', '/entrar')
    resposta.assertFlashMessage('erro')
  })
})
