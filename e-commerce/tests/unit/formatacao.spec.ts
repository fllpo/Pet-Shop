import { test } from '@japa/runner'
import {
  brl,
  linkWhatsapp,
  paraDecimal,
  semPagina,
  semVazios,
  slugify,
  soDigitos,
} from '#utils/formatacao'

test.group('Formatação', () => {
  test('brl formata em reais com espaço comum', ({ assert }) => {
    assert.equal(brl(189.9), 'R$ 189,90')
    assert.equal(brl('1129.9'), 'R$ 1.129,90')
    assert.equal(brl(null), 'R$ 0,00')
  })

  test('slugify tira acentos e símbolos', ({ assert }) => {
    assert.equal(slugify('Ração Gold Filhote'), 'racao-gold-filhote')
    assert.equal(slugify('  Coleira  P/M — Azul!  '), 'coleira-p-m-azul')
    assert.isAtMost(slugify('a'.repeat(300)).length, 170)
  })

  test('paraDecimal entende o formato brasileiro', ({ assert }) => {
    assert.equal(paraDecimal('189,90'), 189.9)
    assert.equal(paraDecimal('1.129,90'), 1129.9)
    assert.equal(paraDecimal('189.90'), 189.9)
    assert.equal(paraDecimal('R$ 15,00'), 15)
    assert.equal(paraDecimal(42), 42)
    assert.isNull(paraDecimal(''))
    assert.isNaN(paraDecimal('abc'))
  })

  test('links de WhatsApp recebem o 55 do Brasil', ({ assert }) => {
    assert.equal(soDigitos('(21) 98746-1163'), '21987461163')
    assert.equal(linkWhatsapp('(21) 98746-1163'), 'https://wa.me/5521987461163')
    assert.equal(linkWhatsapp('5521987461163', 'Oi!'), 'https://wa.me/5521987461163?text=Oi!')
  })

  test('limpa query strings de filtros', ({ assert }) => {
    assert.deepEqual(semVazios({ q: 'gold', categoria: '', pet: null, page: 2 }), {
      q: 'gold',
      page: 2,
    })
    assert.deepEqual(semPagina({ q: 'gold', page: 2 }), { q: 'gold' })
  })
})
