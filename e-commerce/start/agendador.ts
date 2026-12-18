/*
|--------------------------------------------------------------------------
| Agendador dos e-mails automáticos
|--------------------------------------------------------------------------
| Roda dentro do servidor web (um processo só, na instância do Lightsail):
| a cada 15 minutos envia avise-me, carrinho abandonado e recompra. Cada
| e-mail é marcado no banco antes de sair, então reiniciar não duplica.
| Ligado em produção; em desenvolvimento só com LEMBRETES_AUTOMATICOS=true.
| Para rodar na mão: node ace lembretes:enviar
*/
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { rodarLembretes } from '#services/agendador_service'

const INTERVALO = 15 * 60 * 1000
const ligado = env.get('LEMBRETES_AUTOMATICOS') ?? app.inProduction

if (ligado) {
  let rodando = false
  const rodada = async () => {
    if (rodando) return
    rodando = true
    try {
      await rodarLembretes()
    } finally {
      rodando = false
    }
  }
  // Primeira rodada um minuto depois de subir, para não pesar na inicialização
  const primeira = setTimeout(rodada, 60 * 1000)
  const repeticao = setInterval(rodada, INTERVALO)
  primeira.unref()
  repeticao.unref()
  app.terminating(() => {
    clearTimeout(primeira)
    clearInterval(repeticao)
  })
}
