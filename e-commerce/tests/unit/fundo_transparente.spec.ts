import { test } from '@japa/runner'
import sharp from 'sharp'
import { removerFundoBranco } from '#utils/fundo_transparente'

/** Imagem 40x40 branca com um quadrado vermelho e um "rótulo" branco dentro dele */
async function imagemDeTeste() {
  const quadrado = await sharp({
    create: { width: 20, height: 20, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 6, height: 6, channels: 3, background: { r: 255, g: 255, b: 255 } },
        })
          .png()
          .toBuffer(),
        left: 7,
        top: 7,
      },
    ])
    .png()
    .toBuffer()

  return sharp({
    create: { width: 40, height: 40, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .composite([{ input: quadrado, left: 10, top: 10 }])
    .png()
    .toBuffer()
}

test.group('Fundo transparente', () => {
  test('apaga o branco ligado à borda e mantém o branco de dentro do produto', async ({
    assert,
  }) => {
    const resultado = await removerFundoBranco(sharp(await imagemDeTeste()))
    const { data, info } = await resultado.raw().toBuffer({ resolveWithObject: true })
    const alfa = (x: number, y: number) => data[(y * info.width + x) * 4 + 3]

    assert.equal(alfa(0, 0), 0, 'canto vira transparente')
    assert.equal(alfa(39, 20), 0, 'borda vira transparente')
    assert.equal(alfa(20, 12), 255, 'produto continua opaco')
    assert.equal(alfa(20, 20), 255, 'branco dentro do produto continua')
  })
})
