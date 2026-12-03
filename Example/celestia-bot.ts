/**
 * ✦ Celestia — bot de exemplo
 *
 * Rode com:  npx tsx Example/celestia-bot.ts
 * Comandos no WhatsApp: !ping  !menu  !lista  !album
 */
import { Boom } from '@hapi/boom'
import P from 'pino'
import makeCelestiaSocket, { DisconnectReason, useMultiFileAuthState } from '../src'

const start = async () => {
	const { state, saveCreds } = await useMultiFileAuthState('celestia_auth')

	const sock = makeCelestiaSocket({
		auth: state,
		logger: P({ level: 'silent' }),
		printQRInTerminal: true // precisa de: npm i qrcode-terminal
	})

	sock.ev.on('creds.update', saveCreds)

	sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
		if (connection === 'open') console.log('✦ Celestia conectada!')
		if (connection === 'close') {
			const code = (lastDisconnect?.error as Boom)?.output?.statusCode
			if (code !== DisconnectReason.loggedOut) start()
			else console.log('Sessão encerrada. Apague a pasta celestia_auth e escaneie de novo.')
		}
	})

	sock.ev.on('messages.upsert', async ({ messages, type }) => {
		if (type !== 'notify') return
		for (const msg of messages) {
			if (msg.key.fromMe || !msg.message) continue
			const jid = msg.key.remoteJid!
			const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ''

			// resposta de botão chega aqui
			const flow = msg.message.interactiveResponseMessage?.nativeFlowResponseMessage
			if (flow?.paramsJson) {
				const { id } = JSON.parse(flow.paramsJson)
				await sock.sendMessage(jid, { text: `Você escolheu: ${id}` }, { quoted: msg })
				continue
			}

			if (text === '!ping') {
				await sock.sendMessage(jid, { text: 'pong ✦' }, { quoted: msg })
			}

			if (text === '!menu') {
				await sock.sendMessage(jid, {
					interactive: {
						title: '✦ Celestia',
						text: 'Olá, viajante! O que deseja?',
						footer: 'Celestia • baseada na Baileys',
						buttons: [
							{ id: 'ajuda', text: '📖 Ajuda' },
							{ type: 'url', text: '🌐 Site', url: 'https://github.com' },
							{ type: 'copy', text: '📋 Copiar código', code: 'CELESTIA-2026' }
						]
					}
				})
			}

			if (text === '!lista') {
				await sock.sendMessage(jid, {
					interactive: {
						text: 'Escolha uma opção da lista',
						buttons: [
							{
								type: 'list',
								text: 'Abrir lista',
								sections: [
									{
										title: 'Comandos',
										rows: [
											{ id: 'ping', title: 'Ping', description: 'Testa o bot' },
											{ id: 'info', title: 'Info', description: 'Sobre a Celestia' }
										]
									}
								]
							}
						]
					}
				})
			}

			if (text === '!album') {
				await sock.sendAlbum(jid, [
					{ image: { url: 'https://picsum.photos/600' }, caption: 'Foto 1' },
					{ image: { url: 'https://picsum.photos/601' }, caption: 'Foto 2' }
				])
			}
		}
	})
}

start()
