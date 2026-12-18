import limiter from '@adonisjs/limiter/services/main'
import { errors } from '@adonisjs/limiter'

export const ThrottleException = errors.ThrottleException
type ErroLimite = InstanceType<typeof errors.ThrottleException>

/**
 * Limites contra força bruta e abuso. As chaves levam o IP do cliente, que só
 * é o real atrás do nginx porque `trustProxy` está configurado em config/app.ts.
 */
export const limites = {
  /**
   * Login: use com `.penalize()`, assim só as senhas erradas contam.
   * Por e-mail+IP (adivinhar a senha de uma conta) e por IP (testar uma
   * lista de contas).
   */
  login: (ip: string, email: string) =>
    limiter.multi([
      {
        key: `login:${ip}:${email.toLowerCase()}`,
        requests: 5,
        duration: '1 min',
        blockDuration: '15 mins',
      },
      { key: `login:${ip}`, requests: 30, duration: '15 mins', blockDuration: '15 mins' },
    ]),

  /** Contas novas por IP. Lança ThrottleException quando passa do limite */
  cadastro: (ip: string) =>
    limiter.use({ requests: 5, duration: '1 hour' }).consume(`cadastro:${ip}`),

  /** Pedidos de link de senha por IP (o SenhaService ainda limita por conta) */
  esqueciSenha: (ip: string) =>
    limiter.use({ requests: 5, duration: '15 mins' }).consume(`esqueci:${ip}`),

  /** "Avise-me quando chegar" por IP (evita encher a caixa de alguém de pedidos) */
  aviseMe: (ip: string) =>
    limiter.use({ requests: 10, duration: '1 hour' }).consume(`aviseme:${ip}`),
}

/** Mensagem com o tempo de espera, para o flash */
export function mensagemLimite(erro: ErroLimite) {
  const minutos = Math.max(1, Math.ceil(erro.response.availableIn / 60))
  return `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`
}
