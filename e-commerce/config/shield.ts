import app from '@adonisjs/core/services/app'
import { defineConfig } from '@adonisjs/shield'

const shieldConfig = defineConfig({
  /**
   * Configure CSP policies for your app. Refer documentation
   * to learn more
   */
  /**
   * Content Security Policy: o navegador só executa scripts do próprio site.
   * Mesmo que um dia algum texto escape sem querer, um <script> injetado não roda.
   * Fora de produção, o HMR do Vite precisa de estilos inline e de WebSocket.
   */
  csp: {
    enabled: true,
    directives: {
      defaultSrc: [`'self'`],
      scriptSrc: [`'self'`, '@viteUrl'],
      styleSrc: [
        `'self'`,
        'https://fonts.googleapis.com',
        '@viteUrl',
        ...(app.inProduction ? [] : [`'unsafe-inline'`]),
      ],
      fontSrc: [`'self'`, 'https://fonts.gstatic.com'],
      // blob: é a prévia da foto escolhida no painel, antes do upload
      imgSrc: [`'self'`, 'data:', 'blob:'],
      // O cliente do Vite (só em desenvolvimento) usa um worker blob: para o HMR
      workerSrc: app.inProduction ? [`'self'`] : [`'self'`, 'blob:'],
      // ViaCEP preenche o endereço a partir do CEP
      connectSrc: [
        `'self'`,
        'https://viacep.com.br',
        '@viteUrl',
        ...(app.inProduction ? [] : ['ws:', 'wss:']),
      ],
      objectSrc: [`'none'`],
      baseUri: [`'self'`],
      formAction: [`'self'`],
      frameAncestors: [`'none'`],
    },
    reportOnly: false,
  },

  /**
   * Configure CSRF protection options. Refer documentation
   * to learn more
   */
  csrf: {
    enabled: true,
    exceptRoutes: [],
    enableXsrfCookie: false,
    methods: ['POST', 'PUT', 'PATCH', 'DELETE'],
  },

  /**
   * Control how your website should be embedded inside
   * iFrames
   */
  xFrame: {
    enabled: true,
    action: 'DENY',
  },

  /**
   * Force browser to always use HTTPS
   */
  hsts: {
    enabled: true,
    maxAge: '180 days',
  },

  /**
   * Disable browsers from sniffing the content type of a
   * response and always rely on the "content-type" header.
   */
  contentTypeSniffing: {
    enabled: true,
  },
})

export default shieldConfig
