import app from '@adonisjs/core/services/app'
import { defineConfig } from '@adonisjs/core/http'
import env from '#start/env'

/**
 * The configuration settings used by the HTTP server
 */
/**
 * Em produção o app fica atrás do nginx (rede interna do Docker). Confiar
 * nesses endereços faz `request.ip()` e `request.protocol()` usarem o
 * X-Forwarded-* que o nginx envia, ou seja, o IP real do cliente. Sem isso,
 * todo mundo teria o IP do nginx e os limites de tentativa valeriam para todos.
 * Endereços públicos nunca são confiados, então o cabeçalho não pode ser forjado
 * de fora.
 */
const REDE_INTERNA = /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^::1$/

export const http = defineConfig({
  generateRequestId: true,
  allowMethodSpoofing: true,
  trustProxy: (endereco: string) => REDE_INTERNA.test(endereco),

  /**
   * Enabling async local storage will let you access HTTP context
   * from anywhere inside your application.
   */
  useAsyncLocalStorage: false,

  /**
   * Manage cookies configuration. The settings for the session id cookie are
   * defined inside the "config/session.ts" file.
   */
  cookie: {
    domain: '',
    path: '/',
    maxAge: '2h',
    httpOnly: true,
    // Só por HTTPS quando o site estiver em HTTPS (igual ao cookie de sessão em
    // config/session.ts). Com http://IP o navegador recusa cookie "secure" e
    // nada é gravado: o aviso de cookies voltava em toda página.
    secure: app.inProduction && env.get('APP_URL').startsWith('https://'),
    sameSite: 'lax',
  },
})
