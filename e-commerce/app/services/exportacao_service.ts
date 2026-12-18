import env from '#start/env'
import { PETS } from '#constants/catalogo'
import { CAMPOS_VARIAVEIS } from '#services/importacao_service'
import type Produto from '#models/produto'

/**
 * Planilha dos produtos (CSV para o Excel: ponto e vírgula e UTF-8 com BOM).
 * Uma linha por variação, nas mesmas colunas da planilha de importação, então
 * dá para editar preço e estoque e importar de volta. As colunas a mais
 * (Valor riscado, Código, Na loja, Link, Outras informações) são só para
 * consulta: a importação as ignora.
 */
const COLUNAS = [
  'Categoria',
  'Nome',
  'Marca',
  'Animal',
  ...CAMPOS_VARIAVEIS,
  'Outras informações',
  'Pix',
  'Cartão',
  'Valor riscado',
  'Estoque',
  'Código',
  'Na loja',
  'Foto',
  'Descrição',
  'Link',
] as const

/** Campo de CSV: entre aspas quando tem separador, aspas ou quebra de linha */
function celula(valor: string | number | null | undefined) {
  const texto = valor === null || valor === undefined ? '' : String(valor)
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

/** 189.9 -> "189,90" (o Excel em português lê como número) */
function dinheiro(valor: number | null | undefined) {
  return valor === null || valor === undefined ? '' : valor.toFixed(2).replace('.', ',')
}

export class ExportacaoService {
  planilhaProdutos(produtos: Produto[]) {
    const appUrl = env.get('APP_URL').replace(/\/$/, '')
    const absoluta = (url: string | null) =>
      !url || url.startsWith('/images/mascote') ? '' : url.startsWith('http') ? url : appUrl + url

    const linhas: string[] = [COLUNAS.join(';')]
    for (const produto of produtos) {
      const animal = produto.pets
        .map((pet) => PETS[pet]?.nome)
        .filter(Boolean)
        .join(' e ')
      // Opções e detalhes que a importação não conhece vão só para consulta
      const conhecidos = new Set<string>(CAMPOS_VARIAVEIS)
      for (const variacao of produto.variacoes) {
        const valores: Record<string, string> = { ...produto.detalhes, ...variacao.atributos }
        const outras = Object.entries(valores)
          .filter(([nome]) => !conhecidos.has(nome))
          .map(([nome, valor]) => `${nome}: ${valor}`)
          .join('; ')
        const linha: Record<(typeof COLUNAS)[number], string | number | null> = {
          'Categoria': produto.categoria?.nome ?? '',
          'Nome': produto.nome,
          'Marca': produto.marca,
          'Animal': animal,
          'Fase': valores.Fase ?? '',
          'Sabor': valores.Sabor ?? '',
          'Peso': valores.Peso ?? '',
          'Tamanho': valores.Tamanho ?? '',
          'Cor': valores.Cor ?? '',
          'Outras informações': outras,
          'Pix': dinheiro(variacao.preco),
          'Cartão': dinheiro(variacao.precoCartao),
          'Valor riscado': dinheiro(variacao.precoAntigo),
          'Estoque': variacao.estoque,
          'Código': variacao.sku,
          'Na loja': produto.ativo && variacao.ativo ? 'Sim' : 'Não',
          'Foto': absoluta(variacao.imagemUrl ?? (produto.imagem ? produto.imagemUrl : null)),
          'Descrição': produto.descricao,
          'Link': `${appUrl}/produtos/${produto.slug}`,
        }
        linhas.push(COLUNAS.map((coluna) => celula(linha[coluna])).join(';'))
      }
    }
    return '﻿' + linhas.join('\r\n') + '\r\n'
  }
}
