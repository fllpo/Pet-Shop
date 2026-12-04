import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { removerFundoBranco } from '#utils/fundo_transparente'

/**
 * Troca o fundo branco por transparente nas fotos de produto já enviadas.
 * Uploads novos já são salvos assim; rode uma vez em cada servidor:
 *   node ace imagens:fundo-transparente
 */
export default class FundoTransparente extends BaseCommand {
  static commandName = 'imagens:fundo-transparente'
  static description = 'Deixa transparente o fundo branco das fotos de produto já salvas'
  static options: CommandOptions = { startApp: false }

  async run() {
    const pasta = app.makePath('public/images/uploads/produtos')
    const todos = await fs.readdir(pasta).catch(() => [] as string[])
    const arquivos = todos.filter((f) => f.endsWith('.webp'))

    let alteradas = 0
    for (const arquivo of arquivos) {
      const caminho = path.join(pasta, arquivo)
      const original = await fs.readFile(caminho)
      const meta = await sharp(original).metadata()
      const canto = await sharp(original)
        .ensureAlpha()
        .extract({ left: 0, top: 0, width: 1, height: 1 })
        .raw()
        .toBuffer()
      // Canto já transparente: a foto já foi tratada
      if (meta.hasAlpha && canto[3] === 0) continue

      const semFundo = await removerFundoBranco(sharp(original))
      const tratada = await semFundo.webp({ quality: 85, alphaQuality: 90 }).toBuffer()
      await fs.writeFile(caminho, tratada)
      alteradas++
    }

    this.logger.success(`${alteradas} de ${arquivos.length} fotos com fundo transparente`)
  }
}
