import app from '@adonisjs/core/services/app'
import { randomUUID } from 'node:crypto'
import type { MultipartFile } from '@adonisjs/core/bodyparser'
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { removerFundoBranco } from '#utils/fundo_transparente'
import { baixarDaWeb, ErroDownload, type Dependencias } from '#utils/baixar_da_web'

export type PastaImagem = 'produtos' | 'usuarios'

/** `removerFundo: false` guarda a foto de produto como veio (só redimensiona) */
export type OpcoesImagem = { removerFundo?: boolean }

/** Opções de validação usadas em todos os uploads de imagem */
export const OPCOES_UPLOAD_IMAGEM = {
  size: '4mb',
  extnames: ['jpg', 'jpeg', 'png', 'webp'],
}

/**
 * Salva imagens enviadas em public/images/uploads/<pasta>.
 * Toda imagem é reprocessada com sharp (vira .webp quadrado de 800px), o que
 * também descarta arquivos que não são imagens de verdade. Fotos de produto
 * têm o fundo branco trocado por transparência, a menos que o painel peça
 * para manter o fundo (opção "Remover fundo branco" desmarcada).
 */
export class ImagemService {
  private diretorio(pasta: PastaImagem) {
    return app.makePath('public/images/uploads', pasta)
  }

  async salvar(
    arquivo: MultipartFile,
    pasta: PastaImagem,
    opcoes: OpcoesImagem = {}
  ): Promise<string> {
    if (!arquivo.isValid || !arquivo.tmpPath) {
      throw new Error('Arquivo de imagem inválido')
    }
    return this.processar(arquivo.tmpPath, pasta, opcoes)
  }

  /**
   * Baixa a foto de um link (ex.: site do fabricante) e salva como as enviadas.
   * Lança ErroDownload com uma mensagem para mostrar no painel.
   */
  async salvarDeLink(
    link: string,
    pasta: PastaImagem,
    dependencias?: Dependencias,
    opcoes: OpcoesImagem = {}
  ) {
    const { conteudo } = await baixarDaWeb(
      link,
      { limiteBytes: 8 * 1024 * 1024, tipos: ['image/'] },
      dependencias
    )
    try {
      return await this.processar(conteudo, pasta, opcoes)
    } catch {
      throw new ErroDownload('O link não tem uma imagem válida.')
    }
  }

  private async processar(
    entrada: string | Buffer,
    pasta: PastaImagem,
    { removerFundo = true }: OpcoesImagem = {}
  ): Promise<string> {
    const nome = `${randomUUID()}.webp`
    await fs.mkdir(this.diretorio(pasta), { recursive: true })

    const produto = pasta === 'produtos'
    let imagem = sharp(entrada)
      .rotate()
      .resize(800, 800, {
        fit: 'contain',
        background: produto ? { r: 0, g: 0, b: 0, alpha: 0 } : { r: 255, g: 255, b: 255, alpha: 1 },
      })
    if (produto && removerFundo) {
      // Materializa o redimensionamento antes de mexer nos pixels
      imagem = await removerFundoBranco(sharp(await imagem.png().toBuffer()))
    }
    await imagem
      .webp({ quality: 85, alphaQuality: 90 })
      .toFile(path.join(this.diretorio(pasta), nome))

    return nome
  }

  /** Remove uma imagem salva. Ignora URLs externas e nomes com caminho. */
  async remover(nome: string | null | undefined, pasta: PastaImagem) {
    if (!nome || path.basename(nome) !== nome || /^https?:/.test(nome)) return
    try {
      await fs.unlink(path.join(this.diretorio(pasta), nome))
    } catch {
      // arquivo já não existe: nada a fazer
    }
  }
}
