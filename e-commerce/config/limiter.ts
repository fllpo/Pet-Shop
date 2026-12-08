import { defineConfig, stores } from '@adonisjs/limiter'

/**
 * Limites de tentativas (login, cadastro, esqueci minha senha).
 * Memória basta: o site roda num único processo. Se um dia houver mais de uma
 * instância, troque por `stores.database` ou `stores.redis`.
 */
const limiterConfig = defineConfig({
  default: 'memory',
  stores: {
    memory: stores.memory({}),
  },
})

export default limiterConfig

declare module '@adonisjs/limiter/types' {
  export interface LimitersList extends InferLimiters<typeof limiterConfig> {}
}
