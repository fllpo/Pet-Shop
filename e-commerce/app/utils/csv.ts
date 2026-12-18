/**
 * Texto de um arquivo enviado. O Excel em português salva "CSV (separado por
 * vírgulas)" em Windows-1252, não em UTF-8: sem isso, "Ração" viraria "Ra��o".
 */
export function decodificarTexto(conteudo: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(conteudo)
  } catch {
    return new TextDecoder('windows-1252').decode(conteudo)
  }
}

/**
 * Lê um CSV (RFC 4180): campos entre aspas podem ter separador, aspas dobradas
 * ("") e quebras de linha. O separador é detectado na primeira linha: vírgula
 * (Google Sheets), ponto e vírgula (Excel em português) ou tab.
 */
export function lerCsv(texto: string): string[][] {
  const conteudo = texto.replace(/^\uFEFF/, '')
  const separador = detectarSeparador(conteudo)
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let entreAspas = false

  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo[i]
    if (entreAspas) {
      if (c === '"' && conteudo[i + 1] === '"') {
        campo += '"'
        i++
      } else if (c === '"') {
        entreAspas = false
      } else {
        campo += c
      }
    } else if (c === '"') {
      entreAspas = true
    } else if (c === separador) {
      linha.push(campo)
      campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && conteudo[i + 1] === '\n') i++
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else {
      campo += c
    }
  }
  if (campo !== '' || linha.length) {
    linha.push(campo)
    linhas.push(linha)
  }
  return linhas
}

function detectarSeparador(texto: string) {
  const primeira = texto.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '')
  const contagem = [',', ';', '\t'].map((s) => [s, primeira.split(s).length] as const)
  return contagem.sort((a, b) => b[1] - a[1])[0][0]
}
