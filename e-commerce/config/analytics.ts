import env from '#start/env'

/**
 * Estatísticas (Google Analytics 4) e anúncios (Pixel da Meta). Desligados sem
 * as variáveis. Ligados, só carregam no navegador de quem aceitar no aviso de
 * cookies (LGPD): resources/js/analytics.js.
 */
const analytics = {
  /** Lidos a cada uso: só aceita ids no formato certo (G-XXXX e só números) */
  get googleId() {
    const id = env.get('GOOGLE_ANALYTICS_ID')?.trim()
    return id && /^G-[A-Z0-9]+$/i.test(id) ? id : null
  },
  get metaPixelId() {
    const id = env.get('META_PIXEL_ID')?.trim()
    return id && /^\d+$/.test(id) ? id : null
  },
  get ativo() {
    return Boolean(this.googleId || this.metaPixelId)
  },
}

/** Domínios que o CSP precisa liberar para cada ferramenta ligada */
export function dominiosAnalytics() {
  const scripts: string[] = []
  const conexoes: string[] = []
  const imagens: string[] = []
  if (analytics.googleId) {
    scripts.push('https://www.googletagmanager.com')
    conexoes.push(
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://www.googletagmanager.com'
    )
    imagens.push('https://*.google-analytics.com', 'https://www.googletagmanager.com')
  }
  if (analytics.metaPixelId) {
    scripts.push('https://connect.facebook.net')
    conexoes.push('https://www.facebook.com', 'https://connect.facebook.net')
    imagens.push('https://www.facebook.com')
  }
  return { scripts, conexoes, imagens }
}

/** Cookie com a escolha do visitante: "aceito" ou "recusado" */
export const COOKIE_CONSENTIMENTO = 'consentimento_cookies'

export default analytics
