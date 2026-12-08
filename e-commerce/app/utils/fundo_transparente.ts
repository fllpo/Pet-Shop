import sharp, { type Sharp } from 'sharp'

/** A partir deste tom (0-255, nos três canais) um pixel conta como "branco de fundo" */
const LIMIAR_BRANCO = 248
/** Tons claros na borda do produto ganham transparência parcial (evita contorno branco) */
const LIMIAR_BORDA = 200

/**
 * Troca o fundo branco de uma foto de produto por transparência.
 *
 * Só some o branco que está ligado à borda da imagem (preenchimento a partir
 * dos cantos), então partes brancas dentro do produto, como o rótulo de um
 * saco de ração, continuam como estão.
 */
export async function removerFundoBranco(imagem: Sharp): Promise<Sharp> {
  const { data, info } = await imagem.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: largura, height: altura } = info
  const total = largura * altura

  const ehFundo = (i: number) => {
    const o = i * 4
    if (data[o + 3] === 0) return true
    return data[o] >= LIMIAR_BRANCO && data[o + 1] >= LIMIAR_BRANCO && data[o + 2] >= LIMIAR_BRANCO
  }

  // Preenchimento a partir de todos os pixels da borda
  const fundo = new Uint8Array(total)
  const pilha = new Int32Array(total)
  let topo = 0
  const empilhar = (i: number) => {
    if (!fundo[i] && ehFundo(i)) {
      fundo[i] = 1
      pilha[topo++] = i
    }
  }
  for (let x = 0; x < largura; x++) {
    empilhar(x)
    empilhar((altura - 1) * largura + x)
  }
  for (let y = 0; y < altura; y++) {
    empilhar(y * largura)
    empilhar(y * largura + largura - 1)
  }
  while (topo > 0) {
    const i = pilha[--topo]
    const x = i % largura
    if (x > 0) empilhar(i - 1)
    if (x < largura - 1) empilhar(i + 1)
    if (i >= largura) empilhar(i - largura)
    if (i < total - largura) empilhar(i + largura)
  }

  for (let i = 0; i < total; i++) {
    const o = i * 4
    if (fundo[i]) {
      data[o + 3] = 0
      continue
    }
    // Pixel do produto encostado no fundo: quanto mais claro, mais transparente
    const x = i % largura
    const vizinhoDoFundo =
      (x > 0 && fundo[i - 1]) ||
      (x < largura - 1 && fundo[i + 1]) ||
      (i >= largura && fundo[i - largura]) ||
      (i < total - largura && fundo[i + largura])
    if (!vizinhoDoFundo) continue
    const claro = Math.min(data[o], data[o + 1], data[o + 2])
    if (claro > LIMIAR_BORDA) {
      const alfa = Math.round(((255 - claro) / (255 - LIMIAR_BORDA)) * 255)
      data[o + 3] = Math.min(data[o + 3], alfa)
    }
  }

  return sharp(data, { raw: { width: largura, height: altura, channels: 4 } })
}
