/**
 * "Remover fundo branco" dos formulários de foto (components/opcao_fundo.edge).
 * O formulário manda `opcaoFundo=1` junto com a caixa `removerFundo`: assim
 * dá para saber que a caixa foi desmarcada (caixa desmarcada não é enviada).
 * Sem a opção no formulário, vale o padrão da loja: remover.
 */
export function querRemoverFundo(entrada: (campo: string) => unknown) {
  if (!entrada('opcaoFundo')) return true
  const valor = entrada('removerFundo')
  return valor === '1' || valor === 'on' || valor === 'true' || valor === true || valor === 1
}
