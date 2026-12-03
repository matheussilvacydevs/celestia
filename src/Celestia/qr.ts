/**
 * Celestia — imprime o QR de login no terminal.
 *
 * Usa o pacote opcional `qrcode-terminal`. Se ele não estiver instalado,
 * a Celestia só avisa no log e segue (o QR continua no evento `connection.update`).
 */
import type { ILogger } from '../Utils/logger'

type QrTerminal = { generate: (text: string, opts: { small: boolean }, cb?: (qr: string) => void) => void }

let cached: QrTerminal | null | undefined

const load = async (): Promise<QrTerminal | null> => {
	if (cached !== undefined) return cached
	try {
		const mod: any = await import('qrcode-terminal' as string)
		cached = (mod.default || mod) as QrTerminal
	} catch {
		cached = null
	}

	return cached
}

export const printQRInTerminal = async (qr: string, logger: ILogger) => {
	const lib = await load()
	if (!lib) {
		logger.warn('Celestia: instale "qrcode-terminal" para ver o QR no terminal (npm i qrcode-terminal)')
		return
	}

	lib.generate(qr, { small: true }, text => {
		console.log('\n✦ Celestia — escaneie o QR no WhatsApp (Aparelhos conectados)\n')
		console.log(text)
	})
}
