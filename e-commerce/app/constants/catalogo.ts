/**
 * Valores fixos do catálogo e dos pedidos, usados em validações, filtros e views.
 */

export const PETS = {
  caes: { nome: 'Cães', icone: 'c-caes' },
  gatos: { nome: 'Gatos', icone: 'c-gatos' },
  aves: { nome: 'Aves', icone: 'c-aves' },
  peixes: { nome: 'Peixes', icone: 'c-peixes' },
  roedores: { nome: 'Roedores', icone: 'c-roedores' },
} as const

export type Pet = keyof typeof PETS
export const PET_SLUGS = Object.keys(PETS) as Pet[]

/** Ilustração usada para cada categoria no menu (quando não for de pet) */
export const ICONES_CATEGORIA: Record<string, string> = {
  racao: 'c-caes',
  petiscos: 'c-petiscos',
  higiene: 'c-higiene',
  farmacia: 'c-farmacia',
  acessorios: 'c-caes',
  brinquedos: 'c-gatos',
}

export const STATUS_PEDIDO = {
  aguardando: { nome: 'Aguardando pagamento', icone: 'i-clock' },
  confirmado: { nome: 'Confirmado', icone: 'i-check' },
  separacao: { nome: 'Em separação', icone: 'i-box' },
  pronto: { nome: 'Pronto para retirada', icone: 'i-store' },
  entrega: { nome: 'Saiu para entrega', icone: 'i-truck' },
  concluido: { nome: 'Concluído', icone: 'i-check' },
  cancelado: { nome: 'Cancelado', icone: 'i-x' },
} as const

export type StatusPedido = keyof typeof STATUS_PEDIDO
export const STATUS_PEDIDO_SLUGS = Object.keys(STATUS_PEDIDO) as StatusPedido[]

/** Etapas mostradas na linha do tempo do pedido */
export const ETAPAS_PEDIDO: StatusPedido[] = ['confirmado', 'separacao', 'pronto', 'concluido']

export const TIPOS_ENTREGA = {
  retirada: { nome: 'Retirar na loja', icone: 'i-store' },
  domicilio: { nome: 'Receber em casa', icone: 'i-truck' },
} as const

export type TipoEntrega = keyof typeof TIPOS_ENTREGA

/**
 * Formas de pagamento e com qual tipo de entrega cada uma vale:
 *   Receber em casa:  Pix ou pagar na entrega (dinheiro ou cartão)
 *   Retirar na loja:  Pix ou pagar na loja
 * O cartão com preço de cartão (`cartao`) vale para os dois, mas vem desligado.
 */
export const FORMAS_PAGAMENTO = {
  pix: {
    nome: 'Pix',
    curto: 'Pix',
    icone: 'i-pix',
    descricao: 'Ao finalizar, copie a chave Pix e mande o comprovante pelo WhatsApp.',
    entregas: ['domicilio', 'retirada'],
  },
  entrega: {
    nome: 'Pagar na entrega',
    curto: 'na entrega',
    icone: 'i-truck',
    descricao: 'Dinheiro ou cartão quando o pedido chegar.',
    entregas: ['domicilio'],
  },
  retirada: {
    nome: 'Pagar na loja',
    curto: 'na loja',
    icone: 'i-store',
    descricao: 'Dinheiro, débito ou crédito na retirada.',
    entregas: ['retirada'],
  },
  cartao: {
    nome: 'Cartão de crédito',
    curto: 'cartão',
    icone: 'i-card',
    descricao: 'Na entrega ou na retirada, em até 3x sem juros.',
    entregas: ['domicilio', 'retirada'],
  },
} as const satisfies Record<
  string,
  {
    nome: string
    curto: string
    icone: string
    descricao: string
    entregas: readonly TipoEntrega[]
  }
>

export type FormaPagamento = keyof typeof FORMAS_PAGAMENTO
export const FORMAS_PAGAMENTO_SLUGS = Object.keys(FORMAS_PAGAMENTO) as FormaPagamento[]

/** A forma de pagamento vale para este tipo de entrega? */
export function pagamentoAceitaEntrega(forma: FormaPagamento, entrega: TipoEntrega) {
  return (FORMAS_PAGAMENTO[forma].entregas as readonly TipoEntrega[]).includes(entrega)
}

/** Formas de pagamento da venda no balcão (/admin/balcao) */
export const FORMAS_BALCAO = {
  dinheiro: { nome: 'Dinheiro' },
  pix: { nome: 'Pix' },
  debito: { nome: 'Débito' },
  credito: { nome: 'Crédito' },
} as const

export type FormaBalcao = keyof typeof FORMAS_BALCAO
export const FORMAS_BALCAO_SLUGS = Object.keys(FORMAS_BALCAO) as FormaBalcao[]

/** Quantidade máxima de um mesmo item no carrinho */
export const QUANTIDADE_MAXIMA_ITEM = 99

/** Abaixo deste estoque o painel mostra "Estoque baixo" */
export const ESTOQUE_BAIXO = 5

export const PRODUTOS_POR_PAGINA = 12
