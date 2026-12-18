import app from '@adonisjs/core/services/app'
import { defineConfig } from '@adonisjs/shield'
import { dominiosAnalytics } from '#config/analytics'

// Google Analytics e Pixel da Meta, só quando configurados (config/analytics.ts)
const externos = dominiosAnalytics()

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
      scriptSrc: [`'self'`, '@viteUrl', ...externos.scripts],
      styleSrc: [`'self'`, '@viteUrl', ...(app.inProduction ? [] : [`'unsafe-inline'`])],
      // Fontes servidas pelo próprio site (@fontsource), sem Google Fonts
      fontSrc: [`'self'`, '@viteUrl'],
      // blob: é a prévia da foto escolhida no painel, antes do upload
      imgSrc: [`'self'`, 'data:', 'blob:', ...externos.imagens],
      // O cliente do Vite (só em desenvolvimento) usa um worker blob: para o HMR
      workerSrc: app.inProduction ? [`'self'`] : [`'self'`, 'blob:'],
      // ViaCEP preenche o endereço a partir do CEP
      connectSrc: [
        `'self'`,
        'https://viacep.com.br',
        '@viteUrl',
        ...externos.conexoes,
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
