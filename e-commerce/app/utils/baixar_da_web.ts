import dns from 'node:dns/promises'
import net from 'node:net'

/**
 * Downloads que o servidor faz a pedido do painel (foto por link, planilha do
 * Google). Como a URL vem de fora, as regras evitam que alguém use o servidor
 * para acessar a rede interna (SSRF): só http/https nas portas padrão, nenhum
 * endereço privado (nem depois de redirecionar), tempo e tamanho limitados.
 */

export class ErroDownload extends Error {}

export type Dependencias = {
  /** Resolve o nome do site em IPs (troca nos testes) */
  resolver?: (host: string) => Promise<string[]>
  buscar?: typeof fetch
}

const MAX_REDIRECIONAMENTOS = 3

/** IPs que nunca podem ser acessados: rede local, loopback, link-local, multicast... */
export function ipBloqueado(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const v6 = ip.toLowerCase()
    const mapeado = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapeado) return ipBloqueado(mapeado[1])
    return (
      v6 === '::' ||
      v6 === '::1' ||
      /^f[cd]/.test(v6) || // fc00::/7 (rede privada)
      /^fe[89ab]/.test(v6) || // fe80::/10 (link-local)
      v6.startsWith('ff') // multicast
    )
  }
  if (!net.isIPv4(ip)) return true
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 || // multicast e reservados
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local (inclui metadados da AWS)
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  )
}

async function resolverPadrao(host: string) {
  const enderecos = await dns.lookup(host, { all: true })
  return enderecos.map((e) => e.address)
}

async function conferirEndereco(url: URL, resolver: (host: string) => Promise<string[]>) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ErroDownload('O link precisa começar com http:// ou https://.')
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new ErroDownload('Link com porta não permitida.')
  }
  if (url.username || url.password) throw new ErroDownload('Link com usuário e senha não é aceito.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  let ips: string[]
  try {
    ips = net.isIP(host) ? [host] : await resolver(host)
  } catch {
    throw new ErroDownload('Não encontrei esse site. Confira o link.')
  }
  if (!ips.length || ips.some(ipBloqueado)) {
    throw new ErroDownload('Esse endereço não é permitido.')
  }
}

/** Lê o corpo da resposta parando no limite de bytes */
async function lerComLimite(resposta: Response, limite: number) {
  const tamanho = Number(resposta.headers.get('content-length') ?? 0)
  if (tamanho > limite) throw new ErroDownload('Arquivo grande demais.')
  if (!resposta.body) return Buffer.alloc(0)
  const partes: Uint8Array[] = []
  let total = 0
  for await (const parte of resposta.body as unknown as AsyncIterable<Uint8Array>) {
    total += parte.byteLength
    if (total > limite) throw new ErroDownload('Arquivo grande demais.')
    partes.push(parte)
  }
  return Buffer.concat(partes)
}

/**
 * Baixa um arquivo de um link externo, conferindo cada redirecionamento.
 * `tipos` são prefixos aceitos de Content-Type (ex.: ['image/']).
 */
export async function baixarDaWeb(
  link: string,
  opcoes: { limiteBytes: number; tipos: string[]; tempoMs?: number },
  dependencias: Dependencias = {}
): Promise<{ conteudo: Buffer; tipo: string }> {
  const resolver = dependencias.resolver ?? resolverPadrao
  const buscar = dependencias.buscar ?? fetch
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    throw new ErroDownload('Link inválido.')
  }

  for (let i = 0; i <= MAX_REDIRECIONAMENTOS; i++) {
    await conferirEndereco(url, resolver)
    let resposta: Response
    try {
      resposta = await buscar(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(opcoes.tempoMs ?? 10_000),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; LipeShowLoja/1.0)', 'accept': '*/*' },
      })
    } catch {
      throw new ErroDownload('O site não respondeu a tempo.')
    }

    if (resposta.status >= 300 && resposta.status < 400 && resposta.headers.get('location')) {
      url = new URL(resposta.headers.get('location')!, url)
      continue
    }
    if (!resposta.ok) throw new ErroDownload(`O site respondeu com erro ${resposta.status}.`)

    const tipo = (resposta.headers.get('content-type') ?? '').toLowerCase()
    if (!opcoes.tipos.some((t) => tipo.startsWith(t))) {
      throw new ErroDownload('O link não aponta para o tipo de arquivo esperado.')
    }
    return { conteudo: await lerComLimite(resposta, opcoes.limiteBytes), tipo }
  }
  throw new ErroDownload('Redirecionamentos demais.')
}
