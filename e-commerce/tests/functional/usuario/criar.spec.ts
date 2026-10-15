import { test } from '@japa/runner'

import Usuario from '#models/usuario'
import hash from '@adonisjs/core/services/hash'

test.group('Criar usuário', () => {
  test('Testa se a senha é hasheada quando usuário é criado', async ({ assert }) => {
    const usuario = new Usuario()
    usuario.nome = 'Fulano'
    usuario.telefone = '123'
    usuario.email = 'email@email.com'
    usuario.senha = 'segredo'

    await usuario.save()

    assert.isTrue(hash.isValidHash(usuario.senha))
    assert.isTrue(await hash.verify(usuario.senha, 'segredo'))

    await usuario.delete()
  })
})
