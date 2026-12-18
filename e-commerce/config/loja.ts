import env from '#start/env'

/**
 * Dados da loja exibidos no site e nos e-mails.
 * Preencha as variáveis LOJA_* no .env para trocar os valores de exemplo.
 */
const whatsapp = env.get('LOJA_WHATSAPP', '5521987461163')

const loja = {
  nome: 'Lipe Show',
  descricao: 'Ração, petiscos, higiene e acessórios para o seu pet.',
  whatsapp,
  whatsappFormatado: env.get('LOJA_WHATSAPP_FORMATADO', '(21) 98746-1163'),
  whatsappLink: `https://wa.me/${whatsapp}`,
  endereco: env.get('LOJA_ENDERECO', 'Av. Vereador Antonio Cunha, 1077, Cacuia. Nova Iguaçu, RJ.'),
  horario: 'Seg a sáb, 09h às 19h. Dom, 09h às 13h.',
  emailRemetente: env.get('LOJA_EMAIL', 'contato.fellipeoliveira@gmail.com'),
  /** Identificação do vendedor, exigida em loja virtual (Decreto 7.962/2013) */
  razaoSocial: env.get('LOJA_RAZAO_SOCIAL', ''),
  cnpj: env.get('LOJA_CNPJ', ''),
  /** Chave Pix que o cliente copia ao finalizar; o comprovante vai pelo WhatsApp */
  chavePix: env.get('LOJA_CHAVE_PIX') || '51fcc1fd-20aa-41fc-a309-5f9c5e3a6ccc',
  /** Data da última revisão dos Termos de Uso e da Política de Privacidade */
  documentosAtualizadosEm: '13 de dezembro de 2026',
  /** Máximo de parcelas sem juros no cartão */
  parcelas: 0,
  /** Compras abaixo deste valor pagam a taxa de entrega */
  freteGratisAPartirDe: 30,
  taxaEntrega: 10,
  /**
   * Entregas do dia (horário de Brasília): a partir de `entregaAvisoAPartirDe` o
   * site avisa do prazo; pedido com entrega feito depois de `entregaLimiteHoje`
   * é entregue no dia seguinte (app/utils/horario_entrega.ts).
   */
  entregaAvisoAPartirDe: '15:00',
  entregaLimiteHoje: '17:30',
}

export default loja
