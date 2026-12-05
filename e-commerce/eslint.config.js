import { configApp } from '@adonisjs/eslint-config'

export default configApp({
  // Gerado pelo Lucid a cada `migration:run`; não é editado à mão
  ignores: ['database/schema.ts'],
})
