/**
 * Celestia — o que fazer quando a conexão cai, e um "watchdog" para conexão zumbi.
 *
 * Reconectar na hora para qualquer motivo gera loop e, no caso do 405 (o servidor
 * recusando por excesso de tentativas), piora: o certo é esperar. E há motivos em
 * que reconectar nunca resolve (sessão encerrada, conta em outro lugar).
 *
 * Ideias vistas na @systemzero/baileys; implementação própria.
 */
import { DisconnectReason } from '../Types'
import { S_WHATSAPP_NET } from '../WABinary'
import type { ILogger } from '../Utils/logger'
import type makeWASocket from '../Socket'

type Sock = ReturnType<typeof makeWASocket>

export type CelestiaDisconnectAction =
	{ action: 'reconnect'; delayMs: number; reason: string } | { action: 'stop'; reason: string }

/**
 * Decide o que fazer com o `statusCode` de `lastDisconnect.error`.
 * `tentativa` (1, 2, 3…) faz a espera crescer nas quedas comuns, até 1 min.
 */
export const celestiaDisconnectAction = (statusCode: number | undefined, tentativa = 1): CelestiaDisconnectAction => {
	switch (statusCode) {
		case DisconnectReason.loggedOut:
			return { action: 'stop', reason: 'sessão encerrada no celular: apague a pasta da sessão e conecte de novo' }
		case DisconnectReason.forbidden:
			return { action: 'stop', reason: 'acesso negado pelo WhatsApp (403): conecte de novo' }
		case DisconnectReason.connectionReplaced:
			return { action: 'stop', reason: 'outra conexão abriu com a mesma sessão (440): feche a outra antes' }
		case DisconnectReason.multideviceMismatch:
			return { action: 'stop', reason: 'conta sem suporte a aparelhos conectados (411)' }
		case DisconnectReason.restartRequired:
			return { action: 'reconnect', delayMs: 0, reason: 'reinício pedido pelo servidor (normal após parear)' }
		case 405:
			return {
				action: 'reconnect',
				delayMs: 60_000,
				reason: 'servidor recusou por excesso de tentativas (405): esperando 1 min'
			}
		default:
			return {
				action: 'reconnect',
				delayMs: Math.min(60_000, 5_000 * 2 ** Math.max(0, tentativa - 1)),
				reason: `conexão caiu (${statusCode ?? 'sem código'})`
			}
	}
}

export type CelestiaWatchdogOptions = {
	/** sem nenhum evento por esse tempo, confere a conexão (padrão: 10 min) */
	inactivityMs?: number
	/** de quanto em quanto tempo checa (padrão: 2 min) */
	intervalMs?: number
	/** quanto esperar a resposta do ping (padrão: 20 s) */
	pingTimeoutMs?: number
	/** chamado uma vez quando a conexão está morta; aqui você recria o socket */
	onDead: (motivo: string) => void
	logger?: ILogger
}

/**
 * Às vezes o socket para de receber mensagens sem disparar `close`. O watchdog
 * percebe a falta de eventos, confere com um ping real e, se não houver resposta,
 * fecha o socket e chama `onDead`. Devolve uma função que desliga o watchdog.
 */
export const startCelestiaWatchdog = (sock: Sock, opts: CelestiaWatchdogOptions) => {
	const { inactivityMs = 10 * 60_000, intervalMs = 2 * 60_000, pingTimeoutMs = 20_000, onDead, logger } = opts
	let ultimoEvento = Date.now()
	let encerrado = false

	const marcar = () => {
		ultimoEvento = Date.now()
	}

	sock.ev.on('messages.upsert', marcar)
	sock.ev.on('connection.update', marcar)
	sock.ev.on('presence.update', marcar)

	const parar = () => {
		if (encerrado) return
		encerrado = true
		clearInterval(timer)
		sock.ev.off('messages.upsert', marcar)
		sock.ev.off('connection.update', marcar)
		sock.ev.off('presence.update', marcar)
	}

	const morto = (motivo: string) => {
		if (encerrado) return
		parar()
		logger?.warn({ motivo }, 'Celestia: watchdog encontrou a conexão morta')
		Promise.resolve(sock.end(new Error(`watchdog: ${motivo}`))).catch(() => {})

		onDead(motivo)
	}

	const timer = setInterval(async () => {
		if (encerrado || Date.now() - ultimoEvento < inactivityMs) return
		if (!sock.ws.isOpen) return morto('websocket fechado')
		try {
			await sock.query(
				{
					tag: 'iq',
					attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'w:p' },
					content: [{ tag: 'ping', attrs: {} }]
				},
				pingTimeoutMs
			)
			marcar()
		} catch {
			morto('ping sem resposta')
		}
	}, intervalMs)
	timer.unref?.()

	return parar
}
