import Usuario from '#models/usuario'
import { BaseSeeder } from '@adonisjs/lucid/seeders'

export default class extends BaseSeeder {
  async run() {
    await Usuario.create({
      nome: 'Administrador',
      telefone: '(21) 00000-0000',
      email: 'admin@admin.com',
      senha: '7%uj0#5&AQu8$0',
      isAdmin: true,
      fotoPerfil: 'rgtn7fkep5f970z8yo8d6r9i.jpg',
    })
  }
}
