/**
 * Celestia — pacote de figurinhas nativo (`stickerPackMessage`).
 *
 * O WhatsApp recebe o pacote como um zip (sem compressão) com as figurinhas em
 * WebP e o ícone da capa, enviado criptografado como mídia `sticker-pack`. A
 * miniatura da capa vai à parte (`thumbnail-sticker-pack`) com a MESMA chave de
 * mídia do zip; com outra chave o app não consegue abrir a prévia.
 *
 * Formato e limites seguem o que o app aceita (até 60 figurinhas, 1 MB cada),
 * conforme mapeado pela comunidade (Baileys PR #1561 e @itsliaaa/baileys).
 */
import { Boom } from '@hapi/boom'
import { promises as fs } from 'fs'
import { proto } from '../../WAProto/index.js'
import type { MediaGenerationOptions, WAMediaUpload } from '../Types/Message'
import { sha256 } from '../Utils/crypto'
import { generateMessageIDV2, unixTimestampSeconds } from '../Utils/generics'
import { encryptedStream, extractImageThumb, getStream, toBuffer } from '../Utils/messages-media'

export const CELESTIA_STICKER_PACK_MAX = 60
const MAX_BYTES_FIGURINHA = 1024 * 1024
const LADO_MINIATURA = 252

export type CelestiaStickerPackItem = {
	/** a figurinha: WebP 512x512 (estático ou animado); outras imagens são convertidas se houver `sharp` */
	data: WAMediaUpload
	/** emojis associados (o app usa na busca de figurinhas) */
	emojis?: string[]
	/** descrição para leitores de tela */
	accessibilityLabel?: string
}

export type CelestiaStickerPack = {
	name?: string
	publisher?: string
	description?: string
	/** imagem da capa (ícone do pacote) */
	cover: WAMediaUpload
	stickers: CelestiaStickerPackItem[]
}

export type CelestiaStickerPackContent = {
	stickerPack: CelestiaStickerPack
}

/** Formato da @itsliaaa/baileys, aceito para facilitar a migração de bots. */
export type CelestiaStickerPackCompatContent = CelestiaStickerPack

const ehWebp = (b: Buffer) =>
	b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'

/** WebP animado: chunk VP8X com o bit de animação ligado. */
export const isAnimatedWebp = (b: Buffer) =>
	ehWebp(b) && b.toString('ascii', 12, 16) === 'VP8X' && (b[20]! & 0x02) !== 0

const paraWebp = async (buffer: Buffer, indice: number | 'capa') => {
	if (ehWebp(buffer)) return buffer
	// @ts-ignore sharp é dependência opcional
	const sharp = await import('sharp').then(m => m.default).catch(() => undefined)
	if (!sharp) {
		throw new Boom(
			`Celestia: a ${indice === 'capa' ? 'capa' : `figurinha ${indice}`} não é WebP; instale "sharp" para converter`,
			{ statusCode: 400 }
		)
	}

	return sharp(buffer)
		.resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
		.webp({ quality: 80 })
		.toBuffer() as Promise<Buffer>
}

const lerMidia = async (midia: WAMediaUpload, opts?: RequestInit) => toBuffer((await getStream(midia, opts)).stream)

// ---------------------------------------------------------------------------
// zip "store" (sem compressão), o que o WhatsApp usa para pacotes
// ---------------------------------------------------------------------------

const TABELA_CRC = (() => {
	const t = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
		t[n] = c >>> 0
	}

	return t
})()

const crc32 = (buf: Buffer) => {
	let c = 0xffffffff
	for (let i = 0; i < buf.length; i++) c = TABELA_CRC[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8)
	return (c ^ 0xffffffff) >>> 0
}

export const zipSemCompressao = (arquivos: { nome: string; dados: Buffer }[]) => {
	const locais: Buffer[] = []
	const centrais: Buffer[] = []
	let deslocamento = 0

	for (const { nome, dados } of arquivos) {
		const nomeBuf = Buffer.from(nome, 'utf8')
		const crc = crc32(dados)

		const local = Buffer.alloc(30)
		local.writeUInt32LE(0x04034b50, 0)
		local.writeUInt16LE(20, 4) // versão necessária
		local.writeUInt16LE(0x0800, 6) // nomes em UTF-8
		local.writeUInt16LE(0, 8) // sem compressão
		local.writeUInt32LE(0, 10) // hora/data
		local.writeUInt32LE(crc, 14)
		local.writeUInt32LE(dados.length, 18)
		local.writeUInt32LE(dados.length, 22)
		local.writeUInt16LE(nomeBuf.length, 26)
		local.writeUInt16LE(0, 28)

		const central = Buffer.alloc(46)
		central.writeUInt32LE(0x02014b50, 0)
		central.writeUInt16LE(20, 4)
		central.writeUInt16LE(20, 6)
		central.writeUInt16LE(0x0800, 8)
		central.writeUInt16LE(0, 10)
		central.writeUInt32LE(0, 12)
		central.writeUInt32LE(crc, 16)
		central.writeUInt32LE(dados.length, 20)
		central.writeUInt32LE(dados.length, 24)
		central.writeUInt16LE(nomeBuf.length, 28)
		central.writeUInt32LE(deslocamento, 42)

		locais.push(local, nomeBuf, dados)
		centrais.push(central, nomeBuf)
		deslocamento += local.length + nomeBuf.length + dados.length
	}

	const tamanhoCentral = centrais.reduce((s, b) => s + b.length, 0)
	const fim = Buffer.alloc(22)
	fim.writeUInt32LE(0x06054b50, 0)
	fim.writeUInt16LE(arquivos.length, 8)
	fim.writeUInt16LE(arquivos.length, 10)
	fim.writeUInt32LE(tamanhoCentral, 12)
	fim.writeUInt32LE(deslocamento, 16)

	return Buffer.concat([...locais, ...centrais, fim])
}

// ---------------------------------------------------------------------------

const subir = async (
	dados: Buffer,
	tipo: 'sticker-pack' | 'thumbnail-sticker-pack',
	options: MediaGenerationOptions,
	mediaKey?: Buffer
) => {
	const enc = await encryptedStream(dados, tipo, { logger: options.logger, opts: options.options, mediaKey })
	try {
		const { directPath } = await options.upload(enc.encFilePath, {
			fileEncSha256B64: enc.fileEncSha256.toString('base64'),
			mediaType: tipo,
			timeoutMs: options.mediaUploadTimeoutMs
		})
		return { ...enc, directPath }
	} finally {
		await fs
			.unlink(enc.encFilePath)
			.catch(() => options.logger?.warn('Celestia: não consegui apagar o temporário do pacote'))
	}
}

export const prepareCelestiaStickerPack = async (
	pack: CelestiaStickerPack,
	options: MediaGenerationOptions
): Promise<proto.Message.IStickerPackMessage> => {
	const { cover, stickers = [], name = 'Pacote de figurinhas', publisher = 'Celestia', description = '' } = pack
	if (!stickers.length) throw new Boom('Celestia: o pacote precisa de pelo menos 1 figurinha', { statusCode: 400 })
	if (stickers.length > CELESTIA_STICKER_PACK_MAX) {
		throw new Boom(`Celestia: o pacote aceita no máximo ${CELESTIA_STICKER_PACK_MAX} figurinhas`, { statusCode: 400 })
	}

	if (!cover) throw new Boom('Celestia: o pacote precisa de uma capa (cover)', { statusCode: 400 })

	const idPacote = generateMessageIDV2()
	const arquivos: { nome: string; dados: Buffer }[] = []
	const metadados: proto.Message.StickerPackMessage.ISticker[] = []

	for (let i = 0; i < stickers.length; i++) {
		const item = stickers[i]!
		const webp = await paraWebp(await lerMidia(item.data, options.options), i)
		if (webp.length > MAX_BYTES_FIGURINHA) {
			throw new Boom(`Celestia: a figurinha ${i} passa de 1 MB`, { statusCode: 400 })
		}

		const nome = `${sha256(webp).toString('base64').replace(/\//g, '-')}.webp`
		if (!arquivos.some(a => a.nome === nome)) arquivos.push({ nome, dados: webp })
		metadados.push({
			fileName: nome,
			mimetype: 'image/webp',
			isAnimated: isAnimatedWebp(webp),
			emojis: item.emojis?.length ? item.emojis : ['\u2728'],
			accessibilityLabel: item.accessibilityLabel || ''
		})
	}

	const capaBruta = await lerMidia(cover, options.options)
	const capa = await paraWebp(capaBruta, 'capa')
	const nomeCapa = `${idPacote}.webp`
	arquivos.push({ nome: nomeCapa, dados: capa })

	const zip = zipSemCompressao(arquivos)
	const envio = await subir(zip, 'sticker-pack', options)

	const pacote: proto.Message.IStickerPackMessage = {
		stickerPackId: idPacote,
		name,
		publisher,
		packDescription: description,
		stickerPackOrigin: proto.Message.StickerPackMessage.StickerPackOrigin.USER_CREATED,
		stickerPackSize: zip.length,
		stickers: metadados,
		trayIconFileName: nomeCapa,
		fileSha256: envio.fileSha256,
		fileEncSha256: envio.fileEncSha256,
		mediaKey: envio.mediaKey,
		directPath: envio.directPath,
		fileLength: envio.fileLength,
		mediaKeyTimestamp: unixTimestampSeconds()
	}

	// a prévia é opcional: sem ela o pacote ainda abre, só aparece sem miniatura
	try {
		const { buffer: miniatura } = await extractImageThumb(capaBruta, LADO_MINIATURA)
		const thumb = await subir(miniatura, 'thumbnail-sticker-pack', options, envio.mediaKey)
		Object.assign(pacote, {
			thumbnailDirectPath: thumb.directPath,
			thumbnailSha256: thumb.fileSha256,
			thumbnailEncSha256: thumb.fileEncSha256,
			thumbnailHeight: LADO_MINIATURA,
			thumbnailWidth: LADO_MINIATURA,
			imageDataHash: sha256(miniatura).toString('base64')
		})
	} catch (e) {
		options.logger?.warn({ err: e }, 'Celestia: pacote enviado sem miniatura da capa')
	}

	return pacote
}
