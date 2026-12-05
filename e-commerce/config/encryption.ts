import env from '#start/env'
import { defineConfig, drivers } from '@adonisjs/core/encryption'

/**
 * Driver "legacy" mantém o formato do AdonisJS 6 (AES-256-CBC + HMAC),
 * para que cookies e sessões criptografados antes do upgrade continuem válidos.
 */
const encryptionConfig = defineConfig({
  default: 'legacy',
  list: {
    legacy: drivers.legacy({
      keys: [env.get('APP_KEY')],
    }),
  },
})

export default encryptionConfig
