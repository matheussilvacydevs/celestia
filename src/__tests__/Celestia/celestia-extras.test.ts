import { execFileSync } from 'child_process'
import { inflateRawSync } from 'zlib'
import { prepareCelestiaCarousel } from '../../Celestia/interactive'
import { celestiaDisconnectAction } from '../../Celestia/conexao'
import { celestiaToPtt, isOggOpus } from '../../Celestia/ptt'
import { isAnimatedWebp, zipSemCompressao } from '../../Celestia/sticker-pack'
import { DisconnectReason } from '../../Types'

/** Lê um zip "store" de volta (cabeçalho central + local) para conferir o que foi escrito. */
const lerZip = (zip: Buffer) => {
	const fim = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
	const total = zip.readUInt16LE(fim + 10)
	let p = zip.readUInt32LE(fim + 16)
	const itens: { nome: string; dados: Buffer; crc: number; metodo: number }[] = []
	for (let i = 0; i < total; i++) {
		expect(zip.readUInt32LE(p)).toBe(0x02014b50)
		const metodo = zip.readUInt16LE(p + 10)
		const crc = zip.readUInt32LE(p + 16)
		const tam = zip.readUInt32LE(p + 20)
		const tamNome = zip.readUInt16LE(p + 28)
		const local = zip.readUInt32LE(p + 42)
		const nome = zip.toString('utf8', p + 46, p + 46 + tamNome)
		expect(zip.readUInt32LE(local)).toBe(0x04034b50)
		const ini = local + 30 + zip.readUInt16LE(local + 26)
		const bruto = zip.subarray(ini, ini + tam)
		itens.push({ nome, dados: metodo === 8 ? inflateRawSync(bruto) : bruto, crc, metodo })
		p += 46 + tamNome
	}

	return itens
}

const crc32Ref = (b: Buffer) => {
	let c = ~0
	for (const byte of b) {
		c ^= byte
		for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
	}

	return ~c >>> 0
}

describe('Celestia: zip do pacote de figurinhas', () => {
	it('grava arquivos sem compressão, com CRC certo e nome em UTF-8', () => {
		const a = Buffer.from('figurinha um')
		const b = Buffer.alloc(70_000, 7)
		const zip = zipSemCompressao([
			{ nome: 'ação.webp', dados: a },
			{ nome: 'b.webp', dados: b }
		])
		const itens = lerZip(zip)
		expect(itens.map(i => i.nome)).toEqual(['ação.webp', 'b.webp'])
		expect(itens[0]!.dados.equals(a)).toBe(true)
		expect(itens[1]!.dados.equals(b)).toBe(true)
		expect(itens.every(i => i.metodo === 0)).toBe(true)
		expect(itens[0]!.crc).toBe(crc32Ref(a))
		expect(itens[1]!.crc).toBe(crc32Ref(b))
	})
})

describe('Celestia: detecção de formato', () => {
	const webp = (flags: number) => {
		const b = Buffer.alloc(30)
		b.write('RIFF', 0, 'ascii')
		b.write('WEBP', 8, 'ascii')
		b.write('VP8X', 12, 'ascii')
		b[20] = flags
		return b
	}

	it('reconhece WebP animado pelo bit de animação do VP8X', () => {
		expect(isAnimatedWebp(webp(0x02))).toBe(true)
		expect(isAnimatedWebp(webp(0x10))).toBe(false)
		expect(isAnimatedWebp(Buffer.from('not a webp at all, just text'))).toBe(false)
	})

	it('reconhece OGG/Opus', () => {
		const ogg = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(24), Buffer.from('OpusHead'), Buffer.alloc(10)])
		expect(isOggOpus(ogg)).toBe(true)
		expect(
			isOggOpus(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(24), Buffer.from('Vorbis'), Buffer.alloc(10)]))
		).toBe(false)
		expect(isOggOpus(Buffer.from('ID3' + 'x'.repeat(60)))).toBe(false)
	})
})

describe('Celestia: o que fazer quando a conexão cai', () => {
	it('para de vez quando reconectar não resolve', () => {
		for (const c of [
			DisconnectReason.loggedOut,
			DisconnectReason.forbidden,
			DisconnectReason.connectionReplaced,
			DisconnectReason.multideviceMismatch
		]) {
			expect(celestiaDisconnectAction(c).action).toBe('stop')
		}
	})

	it('reconecta na hora no 515 e espera 1 min no 405', () => {
		expect(celestiaDisconnectAction(DisconnectReason.restartRequired)).toMatchObject({
			action: 'reconnect',
			delayMs: 0
		})
		expect(celestiaDisconnectAction(405)).toMatchObject({ action: 'reconnect', delayMs: 60_000 })
	})

	it('aumenta a espera nas quedas comuns, até 1 min', () => {
		const espera = (t: number) => {
			const r = celestiaDisconnectAction(DisconnectReason.connectionLost, t)
			return r.action === 'reconnect' ? r.delayMs : -1
		}

		expect([1, 2, 3, 4, 5, 10].map(espera)).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000])
	})
})

describe('Celestia: carrossel', () => {
	const fakeMedia = async (m: object) =>
		'image' in m ? { imageMessage: { mimetype: 'image/jpeg' } } : { videoMessage: { mimetype: 'video/mp4' } }

	it('monta cartões com mídia, texto e botões nativos', async () => {
		const msg = await prepareCelestiaCarousel(
			{
				text: 'Escolha',
				footer: 'rodapé',
				cards: [
					{ image: Buffer.from('x'), title: 'Um', text: 'cartão 1', buttons: [{ id: 'a', text: 'A' }] },
					{ video: Buffer.from('y'), text: 'cartão 2', buttons: [{ type: 'url', text: 'Site', url: 'https://x.y' }] }
				]
			},
			fakeMedia
		)
		const c = msg.interactiveMessage!.carouselMessage!
		expect(msg.interactiveMessage!.body!.text).toBe('Escolha')
		expect(c.cards).toHaveLength(2)
		expect(c.cards![0]!.header!.imageMessage).toBeTruthy()
		expect(c.cards![0]!.header!.hasMediaAttachment).toBe(true)
		expect(c.cards![1]!.header!.videoMessage).toBeTruthy()
		expect(c.cards![0]!.nativeFlowMessage!.buttons![0]!.name).toBe('quick_reply')
		expect(c.cards![1]!.nativeFlowMessage!.buttons![0]!.name).toBe('cta_url')
	})

	it('recusa cartão sem mídia ou sem botão', async () => {
		await expect(
			prepareCelestiaCarousel({ cards: [{ text: 'x', buttons: [{ id: 'a', text: 'A' }] }] }, fakeMedia)
		).rejects.toThrow(/image ou video/)
		await expect(
			prepareCelestiaCarousel({ cards: [{ image: Buffer.from('x'), text: 'x', buttons: [] }] }, fakeMedia)
		).rejects.toThrow(/botão/)
	})
})

const temFfmpeg = (() => {
	try {
		execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { stdio: 'pipe' }).toString().includes('libopus')
		return true
	} catch {
		return false
	}
})()

describe('Celestia: PTT', () => {
	;(temFfmpeg ? it : it.skip)('converte um WAV em OGG/Opus', async () => {
		const wav = execFileSync('ffmpeg', [
			'-hide_banner',
			'-loglevel',
			'error',
			'-f',
			'lavfi',
			'-i',
			'sine=d=1',
			'-f',
			'wav',
			'pipe:1'
		])
		const r = await celestiaToPtt(wav)
		expect(r.opus).toBe(true)
		expect(isOggOpus(r.audio)).toBe(true)
	})

	it('não reconverte o que já é OGG/Opus', async () => {
		const ogg = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(24), Buffer.from('OpusHead'), Buffer.alloc(10)])
		const r = await celestiaToPtt(ogg)
		expect(r).toEqual({ audio: ogg, opus: true })
	})
})

import { celestiaIsViewOnce, celestiaViewOnceInfo } from '../../Celestia/view-once'

describe('Celestia: detecção de visualização única', () => {
	const img = { imageMessage: { url: 'x', mediaKey: new Uint8Array() } }

	it('reconhece view-once (V2) e diz o tipo e o remetente', () => {
		const msg = {
			key: { remoteJid: 'g@g.us', participant: '5511@s.whatsapp.net' },
			message: { viewOnceMessageV2: { message: img } }
		}
		expect(celestiaViewOnceInfo(msg)).toEqual({
			isViewOnce: true,
			sender: '5511@s.whatsapp.net',
			mediaType: 'imageMessage'
		})
		expect(celestiaIsViewOnce(msg)).toBe(true)
	})

	it('acha o view-once dentro de um invólucro efêmero', () => {
		const msg = {
			key: { remoteJid: '5522@s.whatsapp.net' },
			message: { ephemeralMessage: { message: { viewOnceMessage: { message: { videoMessage: {} } } } } }
		}
		const info = celestiaViewOnceInfo(msg)
		expect(info.isViewOnce).toBe(true)
		expect(info.sender).toBe('5522@s.whatsapp.net')
		expect(info.mediaType).toBe('videoMessage')
	})

	it('não marca mensagem normal como view-once', () => {
		expect(celestiaIsViewOnce({ key: { remoteJid: 'x' }, message: img })).toBe(false)
		expect(celestiaViewOnceInfo({ key: { remoteJid: 'x' }, message: { conversation: 'oi' } }).isViewOnce).toBe(false)
	})
})

import { celestiaGetName } from '../../Celestia/nomes'

describe('Celestia: nome de exibição', () => {
	const sockFalso = (username?: string) =>
		({
			groupMetadata: async () => ({ subject: 'Grupo da Resenha' }),
			executeUSyncQuery: async () => ({ list: username ? [{ id: 'x', username }] : [{ id: 'x' }], sideList: [] })
		}) as never

	it('usa o assunto do grupo', async () => {
		expect(await celestiaGetName(sockFalso(), '123@g.us')).toBe('Grupo da Resenha')
	})

	it('prefere o nome dos contatos, depois o @username, depois o número', async () => {
		const jid = '5511999999999@s.whatsapp.net'
		expect(await celestiaGetName(sockFalso('ana'), jid, { contacts: { [jid]: { notify: 'Ana Clara' } } })).toBe(
			'Ana Clara'
		)
		expect(await celestiaGetName(sockFalso('ana'), jid)).toBe('@ana')
		expect(await celestiaGetName(sockFalso(), jid)).toBe('+5511999999999')
		expect(await celestiaGetName(sockFalso('ana'), jid, { fetchUsername: false })).toBe('+5511999999999')
	})
})
