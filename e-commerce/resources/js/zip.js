/*
| Monta um arquivo .zip no navegador, sem biblioteca.
|
| Os arquivos vão "guardados" (sem compressão): PNG e JPEG já são comprimidos,
| então comprimir de novo quase não diminui nada e só gastaria tempo.
| Nomes repetidos ganham "-2", "-3"... para um não sobrescrever o outro.
*/
const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = TABELA_CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function dataDos(data) {
  const hora = (data.getHours() << 11) | (data.getMinutes() << 5) | (data.getSeconds() >> 1)
  const dia = ((data.getFullYear() - 1980) << 9) | ((data.getMonth() + 1) << 5) | data.getDate()
  return { hora, dia }
}

function nomeUnico(nome, usados) {
  let final = nome
  const ponto = nome.lastIndexOf('.')
  const base = ponto > 0 ? nome.slice(0, ponto) : nome
  const extensao = ponto > 0 ? nome.slice(ponto) : ''
  for (let n = 2; usados.has(final.toLowerCase()); n++) final = `${base}-${n}${extensao}`
  usados.add(final.toLowerCase())
  return final
}

/**
 * @param {{ nome: string, blob: Blob }[]} arquivos
 * @returns {Promise<Blob>}
 */
export async function criarZip(arquivos) {
  const partes = []
  const central = []
  const usados = new Set()
  const { hora, dia } = dataDos(new Date())
  let posicao = 0

  for (const arquivo of arquivos) {
    const nome = new TextEncoder().encode(nomeUnico(arquivo.nome, usados))
    const dados = new Uint8Array(await arquivo.blob.arrayBuffer())
    const crc = crc32(dados)

    // Cabeçalho local (bit 11 = nome em UTF-8)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true)
    local.setUint16(8, 0, true)
    local.setUint16(10, hora, true)
    local.setUint16(12, dia, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, dados.length, true)
    local.setUint32(22, dados.length, true)
    local.setUint16(26, nome.length, true)
    local.setUint16(28, 0, true)
    partes.push(local, nome, dados)

    const registro = new DataView(new ArrayBuffer(46))
    registro.setUint32(0, 0x02014b50, true)
    registro.setUint16(4, 20, true)
    registro.setUint16(6, 20, true)
    registro.setUint16(8, 0x0800, true)
    registro.setUint16(10, 0, true)
    registro.setUint16(12, hora, true)
    registro.setUint16(14, dia, true)
    registro.setUint32(16, crc, true)
    registro.setUint32(20, dados.length, true)
    registro.setUint32(24, dados.length, true)
    registro.setUint16(28, nome.length, true)
    registro.setUint32(42, posicao, true)
    central.push(registro, nome)

    posicao += 30 + nome.length + dados.length
  }

  const tamanhoCentral = central.reduce((soma, parte) => soma + parte.byteLength, 0)
  const fim = new DataView(new ArrayBuffer(22))
  fim.setUint32(0, 0x06054b50, true)
  fim.setUint16(8, arquivos.length, true)
  fim.setUint16(10, arquivos.length, true)
  fim.setUint32(12, tamanhoCentral, true)
  fim.setUint32(16, posicao, true)

  return new Blob([...partes, ...central, fim], { type: 'application/zip' })
}

/** Faz o navegador baixar um Blob com o nome dado. */
export function salvarArquivo(blob, nome) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = nome
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 4000)
}
