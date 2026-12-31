/*
|--------------------------------------------------------------------------
| Globals das views
|--------------------------------------------------------------------------
| Funções e dados disponíveis em todos os templates Edge.
*/
import edge from 'edge.js'
import app from '@adonisjs/core/services/app'
import loja from '#config/loja'
import { googleConfigurado } from '#config/ally'
import analytics from '#config/analytics'
import env from '#start/env'
import { brl, dataCurta, linkWhatsapp } from '#utils/formatacao'
import {
  ETAPAS_PEDIDO,
  FORMAS_BALCAO,
  FORMAS_PAGAMENTO,
  PETS,
  STATUS_PEDIDO,
  TIPOS_ENTREGA,
} from '#constants/catalogo'

edge.global('brl', brl)
edge.global('dataCurta', dataCurta)
edge.global('linkWhatsapp', linkWhatsapp)
edge.global('loja', loja)
edge.global('googleConfigurado', googleConfigurado)
edge.global('analytics', analytics)
/** Endereço público do site, para links absolutos (prévia de compartilhamento) */
edge.global('appUrl', env.get('APP_URL').replace(/\/$/, ''))
edge.global('PETS', PETS)
edge.global('STATUS_PEDIDO', STATUS_PEDIDO)
edge.global('ETAPAS_PEDIDO', ETAPAS_PEDIDO)
edge.global('TIPOS_ENTREGA', TIPOS_ENTREGA)
edge.global('FORMAS_PAGAMENTO', FORMAS_PAGAMENTO)
edge.global('FORMAS_BALCAO', FORMAS_BALCAO)
edge.global('anoAtual', () => new Date().getFullYear())

/** JSON seguro para <script type="application/json"> (evita fechar a tag) */
edge.global('json', (valor: unknown) =>
  JSON.stringify(valor ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
)

/**
 * Monta atributos HTML com valores escapados. true vira atributo sem valor;
 * false, null e undefined são omitidos.
 *   {{{ attrs({ required: true, placeholder: 'Ex.: 15 kg', maxlength: 30 }) }}}
 */
const escapar = (v: unknown) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  )
edge.global('attrs', (lista: Record<string, unknown>) =>
  Object.entries(lista)
    .filter(([, v]) => v !== false && v !== null && v !== undefined && v !== '')
    .map(([k, v]) => (v === true ? k : `${k}="${escapar(v)}"`))
    .join(' ')
)

/** Ícone do sprite (partials/icones.edge): {{{ icone('i-cart', 'h-5 w-5') }}} */
edge.global(
  'icone',
  (id: string, classe = '') =>
    `<svg class="icon ${escapar(classe)}" aria-hidden="true" focusable="false"><use href="#${escapar(id)}"/></svg>`
)

/**
 * Imagem de e-mail. No envio de verdade a imagem vai anexada dentro do
 * e-mail (cid), então aparece mesmo com APP_URL em localhost ou com o
 * site fora do ar. Na prévia (/dev/email) usa o endereço público.
 *   src="{{ imagemEmail(embedImage, appUrl, 'mascote.png') }}"
 */
edge.global(
  'imagemEmail',
  (embutir: ((caminho: string) => string) | undefined, appUrl: string, arquivo: string) =>
    typeof embutir === 'function'
      ? embutir(app.publicPath('images', arquivo))
      : `${appUrl}/images/${arquivo}`
)
