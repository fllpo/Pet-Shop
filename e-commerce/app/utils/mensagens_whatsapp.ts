import loja from '#config/loja'
import type Pedido from '#models/pedido'
import { STATUS_PEDIDO, type StatusPedido } from '#constants/catalogo'
import { brl, linkWhatsapp } from '#utils/formatacao'

/**
 * Mensagens prontas de WhatsApp para o cliente, uma por status do pedido
 * (painel, pages/admin/pedido.edge). O botão abre o WhatsApp do cliente com o
 * texto já escrito; a equipe só confere e envia.
 *
 * A mensagem do status atual vem primeiro (é a que a equipe quer mandar logo
 * depois de mudar o status). Requer `pedido.usuario` e `pedido.itens` carregados.
 */
export type MensagemWhatsapp = {
  status: StatusPedido
  titulo: string
  texto: string
  link: string
  atual: boolean
}

function resumoItens(pedido: Pedido) {
  const itens = pedido.itens ?? []
  const linhas = itens
    .slice(0, 5)
    .map(
      (i) =>
        `• ${i.quantidade}x ${i.produtoNome}${i.variacaoDescricao ? ` (${i.variacaoDescricao})` : ''}`
    )
  if (itens.length > 5)
    linhas.push(`• e mais ${itens.length - 5} ${itens.length - 5 === 1 ? 'item' : 'itens'}`)
  return linhas.join('\n')
}

function textos(pedido: Pedido): Partial<Record<StatusPedido, string>> {
  const nome = pedido.usuario?.primeiroNome || 'tudo bem'
  const ola = `Olá, ${nome}! Aqui é do ${loja.nome} 🐾`
  const num = `#${pedido.numero}`
  const total = brl(pedido.total)
  const emCasa = pedido.tipoEntrega === 'domicilio'

  let pagamento = ''
  if (!pedido.pago) {
    if (pedido.formaPagamento === 'pix') {
      pagamento = `\n\nO pagamento é por Pix (${total}). Chave: ${loja.chavePix}\nQuando pagar, é só mandar o comprovante aqui.`
    } else if (pedido.formaPagamento === 'entrega') {
      pagamento = `\n\nO pagamento (${total}) é na entrega, em dinheiro ou cartão. Se precisar de troco, me avisa para quanto.`
    } else if (pedido.formaPagamento === 'retirada') {
      pagamento = `\n\nO pagamento (${total}) é na loja, na hora da retirada.`
    }
  }

  const mensagens: Partial<Record<StatusPedido, string>> = {
    aguardando:
      pedido.formaPagamento === 'pix' && !pedido.pago
        ? `${ola}\n\nRecebemos o seu pedido ${num}:\n${resumoItens(pedido)}\n\nPara confirmar, falta só o Pix de ${total}. Chave: ${loja.chavePix}\nDepois é só mandar o comprovante aqui que a gente já separa.`
        : `${ola}\n\nRecebemos o seu pedido ${num}:\n${resumoItens(pedido)}\n\nJá vamos separar e te aviso por aqui.${pagamento}`,
    confirmado: `${ola}\n\nO seu pedido ${num} está confirmado${pedido.pago && pedido.formaPagamento === 'pix' ? ' e o pagamento foi recebido' : ''}. Já vamos separar tudo!${pagamento}`,
    separacao: `${ola}\n\nEstamos separando o seu pedido ${num} agora.${emCasa ? ' Assim que sair para entrega eu te aviso.' : ' Quando estiver pronto para retirar eu te aviso.'}`,
    concluido: `${ola}\n\nObrigado pela compra! O pedido ${num} foi concluído. Qualquer coisa, é só chamar por aqui. Até a próxima! 🐶🐱`,
    cancelado: `${ola}\n\nO seu pedido ${num} foi cancelado. Se foi engano ou quiser ajuda para fazer de novo, é só responder esta mensagem.`,
  }
  if (emCasa) {
    const endereco = pedido.enderecoLogradouro
      ? ` para ${pedido.enderecoLogradouro}, ${pedido.enderecoNumero}${pedido.enderecoBairro ? ` (${pedido.enderecoBairro})` : ''}`
      : ''
    mensagens.entrega = `${ola}\n\nO seu pedido ${num} saiu para entrega${endereco}! Chega em breve.${pagamento}`
  } else {
    mensagens.pronto = `${ola}\n\nO seu pedido ${num} está pronto para retirada!\n📍 ${loja.endereco}\n🕘 ${loja.horario}${pagamento}`
  }
  return mensagens
}

export function mensagensWhatsapp(pedido: Pedido): MensagemWhatsapp[] {
  const telefone = pedido.usuario?.telefone
  if (!telefone) return []
  const lista = Object.entries(textos(pedido)).map(([status, texto]) => ({
    status: status as StatusPedido,
    titulo: STATUS_PEDIDO[status as StatusPedido].nome,
    texto: texto!,
    link: linkWhatsapp(telefone, texto),
    atual: status === pedido.status,
  }))
  return [...lista.filter((m) => m.atual), ...lista.filter((m) => !m.atual)]
}
