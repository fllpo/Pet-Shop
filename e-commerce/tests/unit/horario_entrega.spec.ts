import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { avisoEntrega, horarioCurto, situacaoEntrega } from '#utils/horario_entrega'

/** Horário em Brasília, num dia qualquer */
const as = (hora: number, minuto = 0) =>
  DateTime.fromObject(
    { year: 2026, month: 12, day: 18, hour: hora, minute: minuto },
    { zone: 'America/Sao_Paulo' }
  )

test.group('Horário das entregas', () => {
  test('aviso a partir das 15h e dia seguinte depois das 17h30', ({ assert }) => {
    assert.equal(situacaoEntrega(as(9)), 'normal')
    assert.equal(situacaoEntrega(as(14, 59)), 'normal')
    assert.equal(situacaoEntrega(as(15)), 'ultimas_horas')
    assert.equal(situacaoEntrega(as(17, 29)), 'ultimas_horas')
    assert.equal(situacaoEntrega(as(17, 30)), 'dia_seguinte')
    assert.equal(situacaoEntrega(as(23, 50)), 'dia_seguinte')
    // Servidor em UTC: 18h UTC são 15h em Brasília
    assert.equal(situacaoEntrega(as(15).toUTC()), 'ultimas_horas')
  })

  test('textos do aviso', ({ assert }) => {
    assert.isNull(avisoEntrega('normal'))
    assert.include(avisoEntrega('ultimas_horas')!, 'até as 17h30')
    assert.include(avisoEntrega('dia_seguinte')!, 'entregues no dia seguinte')
    assert.equal(horarioCurto('15:00'), '15h')
    assert.equal(horarioCurto('17:30'), '17h30')
  })
})
