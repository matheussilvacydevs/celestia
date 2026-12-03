/**
 * Celestia — áudio de voz (PTT) a partir de qualquer formato.
 *
 * O app só toca como "mensagem de voz" (com a onda e o microfone) áudio OGG/Opus.
 * Um mp3/m4a enviado com `ptt: true` chega quebrado ou como arquivo. Aqui o áudio
 * é convertido com o ffmpeg quando não for Opus; se o ffmpeg não existir, segue
 * como veio (com aviso no log).
 *
 * Ideia vista na @systemzero/baileys; implementação própria, com `spawn` (sem shell).
 */
import { spawn } from 'child_process'
import type { WAMediaUpload } from '../Types/Message'
import type { ILogger } from '../Utils/logger'
import { getStream, toBuffer } from '../Utils/messages-media'

export const CELESTIA_PTT_MIMETYPE = 'audio/ogg; codecs=opus'

/** OGG com fluxo Opus? (assinatura "OggS" e cabeçalho "OpusHead" no começo do arquivo) */
export const isOggOpus = (b: Buffer) =>
	b.length > 36 && b.toString('ascii', 0, 4) === 'OggS' && b.includes('OpusHead', 0, 'ascii')

const ffmpeg = (entrada: Buffer, timeoutMs: number) =>
	new Promise<Buffer>((resolve, reject) => {
		const proc = spawn(
			process.env.FFMPEG_PATH || 'ffmpeg',
			[
				'-hide_banner',
				'-loglevel',
				'error',
				'-i',
				'pipe:0',
				'-vn',
				'-ac',
				'1',
				'-ar',
				'48000',
				'-c:a',
				'libopus',
				'-b:a',
				'48k',
				'-f',
				'ogg',
				'pipe:1'
			],
			{ stdio: ['pipe', 'pipe', 'pipe'] }
		)
		const saida: Buffer[] = []
		let erro = ''
		const timer = setTimeout(() => {
			proc.kill('SIGKILL')
			reject(new Error('ffmpeg demorou demais'))
		}, timeoutMs)

		proc.stdout.on('data', (c: Buffer) => saida.push(c))
		proc.stderr.on('data', (c: Buffer) => (erro += c.toString()))
		proc.on('error', e => {
			clearTimeout(timer)
			reject(e)
		})
		proc.on('close', codigo => {
			clearTimeout(timer)
			if (codigo === 0 && saida.length) resolve(Buffer.concat(saida))
			else reject(new Error(`ffmpeg saiu com ${codigo}: ${erro.trim().slice(-200)}`))
		})
		proc.stdin.on('error', () => {})
		proc.stdin.end(entrada)
	})

/**
 * Lê o áudio e, se não for OGG/Opus, converte. Sempre devolve o buffer lido
 * (um stream só pode ser lido uma vez); `opus` diz se o resultado é Opus.
 * Se a conversão falhar, devolve o original com `opus: false` (vai como veio).
 */
export const celestiaToPtt = async (
	audio: WAMediaUpload,
	{ logger, opts, timeoutMs = 60_000 }: { logger?: ILogger; opts?: RequestInit; timeoutMs?: number } = {}
): Promise<{ audio: Buffer; opus: boolean }> => {
	const bruto = await toBuffer((await getStream(audio, opts)).stream)
	if (isOggOpus(bruto)) return { audio: bruto, opus: true }
	try {
		const ogg = await ffmpeg(bruto, timeoutMs)
		logger?.debug({ de: bruto.length, para: ogg.length }, 'Celestia: áudio convertido para PTT')
		return { audio: ogg, opus: true }
	} catch (e) {
		logger?.warn(
			{ err: e },
			'Celestia: não consegui converter o áudio para PTT (ffmpeg com libopus instalado?); enviando como veio'
		)
		return { audio: bruto, opus: false }
	}
}
