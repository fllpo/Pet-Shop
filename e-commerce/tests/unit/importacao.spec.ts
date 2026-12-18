import { test } from '@japa/runner'
import fs from 'node:fs/promises'
import { decodificarTexto, lerCsv } from '#utils/csv'
import { baixarDaWeb, ErroDownload, ipBloqueado } from '#utils/baixar_da_web'
import {
  ErroImportacao,
  interpretarPlanilha,
  lerPeso,
  lerPet,
  lerPets,
  lerPreco,
} from '#services/importacao_service'

const RACAO = { categoria: { id: 1, slug: 'racao' } }
const planilhaReal = () =>
  fs.readFile(new URL('../fixtures/planilha_racoes.csv', import.meta.url), 'utf8')

test.group('Importação | leitura da planilha', () => {
  test('CSV com aspas, ponto e vírgula e quebra de linha no campo', ({ assert }) => {
    assert.deepEqual(lerCsv('a,"b, c","d ""e"""\r\n1,2,3'), [
      ['a', 'b, c', 'd "e"'],
      ['1', '2', '3'],
    ])
    assert.deepEqual(lerCsv('Marca;Pix\nGolden;"R$ 1,00"\n'), [
      ['Marca', 'Pix'],
      ['Golden', 'R$ 1,00'],
    ])
    assert.deepEqual(lerCsv('a,"linha 1\nlinha 2"'), [['a', 'linha 1\nlinha 2']])
  })

  test('limpa preço, peso e animal', ({ assert }) => {
    assert.equal(lerPreco(' R$  92,00 '), 92)
    assert.equal(lerPreco('R$ 1.234,56'), 1234.56)
    assert.equal(lerPreco('98.9'), 98.9)
    assert.isNull(lerPreco('  '))
    assert.isNaN(lerPreco('a combinar'))
    assert.equal(lerPeso('10'), '10 kg')
    assert.equal(lerPeso('15kg'), '15 kg')
    assert.equal(lerPeso('500 G'), '500 g')
    assert.equal(lerPet(' Gato'), 'gatos')
    assert.equal(lerPet('Cachorro'), 'caes')
    assert.equal(lerPet('Galinha'), 'aves')
    assert.equal(lerPet('Coelho'), 'roedores')
    assert.isNull(lerPet('Dinossauro'))
  })

  test('Animal com mais de um pet', ({ assert }) => {
    assert.deepEqual(lerPets('Cães e gatos').pets, ['caes', 'gatos'])
    assert.deepEqual(lerPets('cachorro, gato').pets, ['caes', 'gatos'])
    assert.deepEqual(lerPets('Cão/Gato/Cão').pets, ['caes', 'gatos'])
    assert.deepEqual(lerPets('Peixe').pets, ['peixes'])
    assert.deepEqual(lerPets('Todos'), { pets: [], desconhecidos: [] })
    assert.deepEqual(lerPets('Gato e dinossauro'), {
      pets: ['gatos'],
      desconhecidos: ['dinossauro'],
    })
  })

  test('arquivo salvo pelo Excel (Windows-1252) não estraga os acentos', ({ assert }) => {
    const excel = Buffer.from('Nome;Preço\r\nRação;10\r\n', 'latin1')
    assert.equal(decodificarTexto(excel), 'Nome;Preço\r\nRação;10\r\n')
    assert.equal(decodificarTexto(Buffer.from('Ração', 'utf8')), 'Ração')
  })

  test('organiza a planilha real da loja em produtos e variações', async ({ assert }) => {
    const { produtos, avisos, linhasLidas } = interpretarPlanilha(await planilhaReal(), RACAO)
    assert.equal(linhasLidas, 27)
    assert.lengthOf(avisos, 0)
    const porNome = new Map(produtos.map((p) => [p.nome, p]))

    // Fase muda dentro do produto: vira opção
    const miniBits = porNome.get('Ração Golden Mini Bits')!
    assert.deepEqual(miniBits.opcoes, ['Fase'])
    assert.deepEqual(
      miniBits.linhas.map((l) => [l.atributos.Fase, l.preco, l.precoCartao]),
      [
        ['Adulto', 170, 172],
        ['Filhote', 140, 142],
      ]
    )
    assert.deepEqual(miniBits.detalhes, { Sabor: 'Frango e arroz', Peso: '15 kg' })
    assert.deepEqual(miniBits.pets, ['caes'])

    // Sabor muda: Whiskas tem Peixe e Carne
    assert.deepEqual(porNome.get('Ração Whiskas')!.opcoes, ['Sabor'])

    // Golden de gato sem tipo: não se mistura com a linha de cães; "10" vira "10 kg"
    const goldenGato = porNome.get('Ração Golden para Gato')!
    assert.deepEqual(goldenGato.pets, ['gatos'])
    assert.deepEqual(goldenGato.opcoes, ['Sabor'])
    assert.equal(goldenGato.detalhes.Peso, '10 kg')

    // Espaços sobrando e estoque vazio
    const select = porNome.get('Ração Finotrato Select')!
    assert.equal(select.marca, 'Finotrato')
    assert.equal(select.detalhes.Fase, 'Adulto')
    assert.isNull(select.linhas[0].estoque)

    // Tipo "Comum" não entra no nome; tipos diferentes viram produtos diferentes
    assert.isTrue(porNome.has('Ração Foster'))
    assert.isTrue(porNome.has('Ração Milho Grão'))
    assert.isTrue(porNome.has('Ração Milho Picado'))
    assert.deepEqual(porNome.get('Ração Coelho')!.pets, ['roedores'])
    // 27 linhas, 4 produtos com duas variações (Mini Bits, Finotrato Gold, Whiskas, Golden de gato)
    assert.lengthOf(produtos, 23)

    // SKU estável para reimportar
    assert.equal(miniBits.linhas[1].sku, 'racao-golden-mini-bits-filhote')
  })

  test('avisa linhas com problema sem travar o resto', ({ assert }) => {
    const csv = [
      'Marca,Tipo,Pix,Animal,Foto',
      'Boa,,"R$ 10,00",Cachorro,https://exemplo.com/foto.jpg',
      'SemPreco,,,Cachorro,',
      'Bicho,,"R$ 5,00",Dinossauro,',
      'Boa,,"R$ 11,00",Cachorro,',
      'Foto,,"R$ 3,00",Gato,C:\\fotos\\a.jpg',
    ].join('\n')
    const { produtos, avisos } = interpretarPlanilha(csv, { categoria: null })
    assert.deepEqual(
      produtos.map((p) => p.nome),
      ['Boa', 'Bicho', 'Foto']
    )
    assert.equal(produtos[0].foto, 'https://exemplo.com/foto.jpg')
    assert.lengthOf(avisos, 4)
    assert.match(avisos.join(' '), /preço do Pix/)
    assert.match(avisos.join(' '), /Dinossauro/)
    assert.match(avisos.join(' '), /repete outra linha/)
    assert.match(avisos.join(' '), /precisa ser um link/)
  })

  test('aba unificada: categoria por linha, Tamanho como opção e vários pets', ({ assert }) => {
    const categorias = [
      { id: 1, slug: 'racao', nome: 'Ração' },
      { id: 4, slug: 'acessorios', nome: 'Acessórios' },
    ]
    const csv = [
      'Categoria,Nome,Marca,Tipo,Peso,Tamanho,Animal,Pix',
      'Ração,,Alcon Club,Coleiro,150 g,,Pássaro,"R$ 23,90"',
      'Ração,,Alcon Club,Coleiro,325 g,,Pássaro,"R$ 37,90"',
      'Acessórios,Comedouro de alumínio,,,,P,Cachorro e gato,"R$ 14,99"',
      'acessorios,Comedouro de alumínio,,,,G,Cachorro e gato,"R$ 39,90"',
      'Casa e jardim,Formicida em gel,Kelldrin,,10 g,,,"R$ 12,90"',
    ].join('\n')
    const { produtos, avisos } = interpretarPlanilha(csv, { categoria: null, categorias })
    const [coleiro, comedouro, formicida] = produtos

    assert.equal(coleiro.nome, 'Ração Alcon Club Coleiro')
    assert.equal(coleiro.categoriaId, 1)
    assert.deepEqual(coleiro.pets, ['aves'])
    assert.deepEqual(coleiro.opcoes, ['Peso'])

    assert.equal(comedouro.categoriaId, 4)
    assert.deepEqual(comedouro.pets, ['caes', 'gatos'])
    assert.deepEqual(comedouro.opcoes, ['Tamanho'])
    assert.deepEqual(
      comedouro.linhas.map((l) => l.atributos.Tamanho),
      ['P', 'G']
    )

    // Categoria que não existe: produto sem categoria e um aviso (e "Cachorro e gato" não avisa)
    assert.isNull(formicida.categoriaId)
    assert.lengthOf(avisos, 1)
    assert.match(avisos[0], /Casa e jardim/)
  })

  test('planilha sem cabeçalho reconhecível é recusada', ({ assert }) => {
    assert.throws(() => interpretarPlanilha('a,b\n1,2', RACAO), ErroImportacao)
  })
})

test.group('Importação | download seguro de links', () => {
  const resolverPublico = async () => ['93.184.216.34']
  const imagem = (corpo = 'x', tipo = 'image/jpeg', extras: Record<string, string> = {}) =>
    new Response(corpo, { status: 200, headers: { 'content-type': tipo, ...extras } })

  test('reconhece endereços internos', ({ assert }) => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.5',
      '192.168.0.10',
      '169.254.169.254',
      '0.0.0.0',
      '100.64.0.1',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ]) {
      assert.isTrue(ipBloqueado(ip), ip)
    }
    for (const ip of ['8.8.8.8', '93.184.216.34', '2606:4700::1111']) {
      assert.isFalse(ipBloqueado(ip), ip)
    }
  })

  test('recusa rede interna, metadados da AWS e protocolos estranhos', async ({ assert }) => {
    const opcoes = { limiteBytes: 1000, tipos: ['image/'] }
    const buscar = async () => imagem()
    for (const link of [
      'http://127.0.0.1/a.png',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/a.png',
      'file:///etc/passwd',
      'http://exemplo.com:8080/a.png',
      'http://usuario:senha@exemplo.com/a.png',
    ]) {
      await assert.rejects(() => baixarDaWeb(link, opcoes, { buscar }), ErroDownload)
    }
    // Nome que resolve para IP interno
    await assert.rejects(
      () =>
        baixarDaWeb('http://interno.exemplo/a.png', opcoes, {
          buscar,
          resolver: async () => ['10.0.0.5'],
        }),
      ErroDownload
    )
  })

  test('confere de novo depois de redirecionar', async ({ assert }) => {
    const buscar = async () =>
      new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/segredo' } })
    await assert.rejects(
      () =>
        baixarDaWeb(
          'https://exemplo.com/a.png',
          { limiteBytes: 1000, tipos: ['image/'] },
          { buscar, resolver: resolverPublico }
        ),
      ErroDownload
    )
  })

  test('aceita só o tipo esperado e respeita o limite de tamanho', async ({ assert }) => {
    const opcoes = { limiteBytes: 10, tipos: ['image/'] }
    const deps = (resposta: Response) => ({
      buscar: async () => resposta,
      resolver: resolverPublico,
    })

    const ok = await baixarDaWeb('https://exemplo.com/a.jpg', opcoes, deps(imagem('12345')))
    assert.equal(ok.conteudo.toString(), '12345')

    await assert.rejects(
      () => baixarDaWeb('https://exemplo.com/a', opcoes, deps(imagem('<html>', 'text/html'))),
      ErroDownload
    )
    await assert.rejects(
      () => baixarDaWeb('https://exemplo.com/a.jpg', opcoes, deps(imagem('x'.repeat(50)))),
      ErroDownload
    )
    await assert.rejects(
      () =>
        baixarDaWeb(
          'https://exemplo.com/a.jpg',
          opcoes,
          deps(imagem('x', 'image/png', { 'content-length': '999999' }))
        ),
      ErroDownload
    )
  })
})
