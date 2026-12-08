import { test } from '@japa/runner'
import { execFileSync } from 'node:child_process'

/** Roda git na raiz do repositório (a pasta acima de e-commerce/) */
function git(...args: string[]) {
  const raiz = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
  return execFileSync('git', ['-C', raiz, ...args], { encoding: 'utf8' })
}

test.group('Segurança | segredos no git', () => {
  test('nenhum arquivo de segredo é versionado', ({ assert }) => {
    const proibidos = [
      /(^|\/)\.env(\..+)?$/, // .env, .env.production... (o .env.example é liberado abaixo)
      /\.pem$/,
      /\.key$/,
      /\.(dump|sql|sql\.gz)$/,
      /(^|\/)usuario_seeder\.ts$/, // já teve senha de admin; o seeder de usuários é só local
    ]
    const arquivos = git('ls-files').split('\n').filter(Boolean)
    const encontrados = arquivos.filter(
      (arquivo) => !arquivo.endsWith('.env.example') && proibidos.some((re) => re.test(arquivo))
    )
    assert.deepEqual(encontrados, [])
  })

  test('nenhum arquivo versionado contém chave privada', ({ assert }) => {
    // Montado em partes para este próprio arquivo não casar com a busca
    const marcador = ['BEGIN', ['PRIVATE', 'KEY'].join(' ')].join(' .*')
    let encontrados = ''
    try {
      encontrados = git('grep', '-I', '-l', '-E', marcador)
    } catch {
      // git grep sai com código 1 quando não encontra nada
    }
    assert.equal(encontrados.trim(), '')
  })
})
