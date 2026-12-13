import env from '#start/env'
import { defineConfig, services } from '@adonisjs/ally'

/**
 * Login com Google. Sem GOOGLE_CLIENT_ID/SECRET no .env, o botão some das telas
 * e as rotas avisam que a opção está desligada (ver `googleConfigurado`).
 * A URL de retorno precisa estar cadastrada igualzinha no Google Cloud Console.
 */
export function googleConfigurado() {
  return Boolean(env.get('GOOGLE_CLIENT_ID') && env.get('GOOGLE_CLIENT_SECRET'))
}

const allyConfig = defineConfig({
  google: services.google({
    clientId: env.get('GOOGLE_CLIENT_ID') ?? '',
    clientSecret: env.get('GOOGLE_CLIENT_SECRET') ?? '',
    callbackUrl: `${env.get('APP_URL')}/entrar/google/retorno`,
    scopes: ['openid', 'email', 'profile'],
    // Sempre deixa a pessoa escolher a conta (útil em computador compartilhado)
    prompt: 'select_account',
  }),
})

export default allyConfig

declare module '@adonisjs/ally/types' {
  interface SocialProviders extends InferSocialProviders<typeof allyConfig> {}
}
