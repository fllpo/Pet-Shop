/**
 * Funções pequenas de texto e números usadas no back-end e nas views.
 */

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 189.9 -> "R$ 189,90" */
export function brl(valor: number | string | null | undefined) {
  return moeda.format(Number(valor ?? 0)).replace(/[\u00a0\u202f]/g, ' ')
}

/** "Ração Gold Filhote" -> "racao-gold-filhote" */
export function slugify(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 170)
}

/** Aceita "189,90", "1.189,90" ou "189.90" e devolve número (ou null se vazio) */
export function paraDecimal(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  if (typeof valor === 'number') return valor
  const texto = String(valor)
    .trim()
    .replace(/\s|R\$/g, '')
  const normalizado = texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto
  const numero = Number(normalizado)
  return Number.isFinite(numero) ? numero : Number.NaN
}

/** "25/10, 14:32" */
export function dataCurta(data: { toFormat: (f: string) => string } | null | undefined) {
  return data ? data.toFormat("dd/MM', 'HH:mm") : ''
}

/** Só os dígitos, para links de WhatsApp */
export function soDigitos(texto: string | null | undefined) {
  return (texto ?? '').replace(/\D/g, '')
}

/** Link do WhatsApp para um telefone brasileiro, com mensagem opcional */
export function linkWhatsapp(telefone: string | null | undefined, mensagem?: string) {
  let numero = soDigitos(telefone)
  if (numero && numero.length <= 11) numero = `55${numero}`
  const texto = mensagem ? `?text=${encodeURIComponent(mensagem)}` : ''
  return `https://wa.me/${numero}${texto}`
}

/** Remove campos vazios da query string (selects "Todas" enviam "") */
export function semVazios(qs: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(qs).filter(([, v]) => v !== '' && v !== null))
}

/** Query string sem o parâmetro de página (o paginator adiciona o seu) */
export function semPagina(qs: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(qs).filter(([chave]) => chave !== 'page'))
}
