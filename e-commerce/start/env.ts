/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  APP_KEY: Env.schema.string(),
  APP_URL: Env.schema.string(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.string(),

  /*
  |----------------------------------------------------------
  | Variables for configuring session package
  |----------------------------------------------------------
  */
  SESSION_DRIVER: Env.schema.enum(['cookie', 'memory'] as const),

  /*
  |----------------------------------------------------------
  | Variables for configuring database connection
  |----------------------------------------------------------
  */
  DB_HOST: Env.schema.string({ format: 'host' }),
  DB_PORT: Env.schema.number(),
  DB_USER: Env.schema.string(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the mail package
  |----------------------------------------------------------
  */
  SMTP_HOST: Env.schema.string(),
  SMTP_PORT: Env.schema.string(),
  SMTP_USERNAME: Env.schema.string.optional(),
  SMTP_PASSWORD: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Dados da loja (config/loja.ts)
  |----------------------------------------------------------
  */
  APP_NAME: Env.schema.string.optional(),
  LOJA_WHATSAPP: Env.schema.string.optional(),
  LOJA_WHATSAPP_FORMATADO: Env.schema.string.optional(),
  LOJA_ENDERECO: Env.schema.string.optional(),
  LOJA_EMAIL: Env.schema.string.optional(),
  LOJA_RAZAO_SOCIAL: Env.schema.string.optional(),
  LOJA_CNPJ: Env.schema.string.optional(),
  /** Chave Pix mostrada ao cliente no fim da compra */
  LOJA_CHAVE_PIX: Env.schema.string.optional(),
  /** Site mostrado nos posts de rede social (padrão: o domínio do APP_URL) */
  LOJA_SITE: Env.schema.string.optional(),
  /** Para onde vai o aviso de pedido novo (padrão: LOJA_EMAIL) */
  LOJA_EMAIL_PEDIDOS: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Aviso de pedido novo no celular pelo Telegram (opcional)
  |----------------------------------------------------------
  */
  TELEGRAM_BOT_TOKEN: Env.schema.string.optional(),
  TELEGRAM_CHAT_ID: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Estatísticas e anúncios (opcionais; só carregam com o
  | consentimento do visitante no aviso de cookies)
  |----------------------------------------------------------
  */
  GOOGLE_ANALYTICS_ID: Env.schema.string.optional(),
  META_PIXEL_ID: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Sugestão de fotos no cadastro de produtos (opcional; uma
  | das duas). Sem chave, o painel mostra o atalho do Google.
  |----------------------------------------------------------
  */
  BUSCA_IMAGENS_SERPER_KEY: Env.schema.string.optional(),
  BUSCA_IMAGENS_BRAVE_KEY: Env.schema.string.optional(),

  /**
   * Lembretes automáticos (carrinho abandonado, recompra de ração, avise-me).
   * Ligados em produção; em desenvolvimento só com LEMBRETES_AUTOMATICOS=true.
   */
  LEMBRETES_AUTOMATICOS: Env.schema.boolean.optional(),

  /*
  |----------------------------------------------------------
  | Login com Google (opcional; sem elas o botão não aparece)
  |----------------------------------------------------------
  */
  GOOGLE_CLIENT_ID: Env.schema.string.optional(),
  GOOGLE_CLIENT_SECRET: Env.schema.string.optional(),
})
