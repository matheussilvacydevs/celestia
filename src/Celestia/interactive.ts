/**
 * Celestia — mensagens interativas (botões, links, copiar código, ligar e listas).
 *
 * Tudo é convertido para `interactiveMessage.nativeFlowMessage`, o formato que o
 * WhatsApp atual renderiza. Os antigos `buttonsMessage`/`listMessage` não aparecem
 * mais na maioria dos clientes, por isso a Celestia não os usa.
 */
import { randomBytes } from 'crypto'
import { proto } from '../../WAProto/index.js'
import type { BinaryNode } from '../WABinary/types'
import type { WAMediaUpload } from '../Types/Message'

export type CelestiaListRow = {
	id: string
	title: string
	description?: string
	header?: string
}

export type CelestiaListSection = {
	title: string
	highlightLabel?: string
	rows: CelestiaListRow[]
}

export type CelestiaButton =
	/** botão de resposta rápida; o `id` volta no `interactiveResponseMessage` */
	| { type?: 'reply'; id: string; text: string }
	/** abre um link */
	| { type: 'url'; text: string; url: string }
	/** copia um texto (ex.: código PIX, cupom) */
	| { type: 'copy'; text: string; code: string }
	/** liga para um número */
	| { type: 'call'; text: string; phone: string }
	/** abre uma lista com seções */
	| { type: 'list'; text: string; sections: CelestiaListSection[] }
	/** botão nativo cru, para fluxos que a Celestia ainda não cobre */
	| { type: 'raw'; name: string; params: Record<string, unknown> | string }

export type CelestiaInteractive = {
	/** texto principal */
	text: string
	/** rodapé (texto pequeno e cinza) */
	footer?: string
	/** título do cabeçalho */
	title?: string
	subtitle?: string
	/** mídia opcional no cabeçalho (use só uma) */
	image?: WAMediaUpload
	video?: WAMediaUpload
	document?: WAMediaUpload
	mimetype?: string
	fileName?: string
	buttons: CelestiaButton[]
}

export type CelestiaInteractiveContent = {
	interactive: CelestiaInteractive
}

export type CelestiaCarouselCard = {
	/** imagem ou vídeo do cartão (um dos dois é obrigatório: o app não desenha cartão sem mídia) */
	image?: WAMediaUpload
	video?: WAMediaUpload
	title?: string
	subtitle?: string
	/** texto do cartão */
	text: string
	footer?: string
	buttons: CelestiaButton[]
}

export type CelestiaCarousel = {
	/** texto acima dos cartões */
	text?: string
	footer?: string
	cards: CelestiaCarouselCard[]
}

export type CelestiaCarouselContent = {
	carousel: CelestiaCarousel
}

const toNativeButton = (button: CelestiaButton): proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton => {
	switch (button.type) {
		case undefined:
		case 'reply':
			return {
				name: 'quick_reply',
				buttonParamsJson: JSON.stringify({ display_text: button.text, id: button.id })
			}
		case 'url':
			return {
				name: 'cta_url',
				buttonParamsJson: JSON.stringify({ display_text: button.text, url: button.url, merchant_url: button.url })
			}
		case 'copy':
			return {
				name: 'cta_copy',
				buttonParamsJson: JSON.stringify({ display_text: button.text, copy_code: button.code })
			}
		case 'call':
			return {
				name: 'cta_call',
				buttonParamsJson: JSON.stringify({ display_text: button.text, phone_number: button.phone })
			}
		case 'list':
			return {
				name: 'single_select',
				buttonParamsJson: JSON.stringify({
					title: button.text,
					sections: button.sections.map(section => ({
						title: section.title,
						highlight_label: section.highlightLabel,
						rows: section.rows.map(row => ({
							id: row.id,
							title: row.title,
							description: row.description,
							header: row.header
						}))
					}))
				})
			}
		case 'raw':
			return {
				name: button.name,
				buttonParamsJson: typeof button.params === 'string' ? button.params : JSON.stringify(button.params)
			}
	}
}

type MediaPreparer = (
	media: { image: WAMediaUpload } | { video: WAMediaUpload } | { document: WAMediaUpload; mimetype: string; fileName?: string }
) => Promise<proto.IMessage>

/** Monta o `interactiveMessage` a partir do conteúdo amigável da Celestia. */
export const prepareCelestiaInteractive = async (
	content: CelestiaInteractive,
	prepareMedia: MediaPreparer
): Promise<proto.IMessage> => {
	if (!Array.isArray(content.buttons) || !content.buttons.length) {
		throw new Error('Celestia: "interactive.buttons" precisa de pelo menos um botão')
	}

	const header: proto.Message.InteractiveMessage.IHeader = {
		title: content.title,
		subtitle: content.subtitle,
		hasMediaAttachment: false
	}

	if (content.image) {
		const { imageMessage } = await prepareMedia({ image: content.image })
		header.imageMessage = imageMessage
		header.hasMediaAttachment = true
	} else if (content.video) {
		const { videoMessage } = await prepareMedia({ video: content.video })
		header.videoMessage = videoMessage
		header.hasMediaAttachment = true
	} else if (content.document) {
		const { documentMessage } = await prepareMedia({
			document: content.document,
			mimetype: content.mimetype || 'application/octet-stream',
			fileName: content.fileName
		})
		header.documentMessage = documentMessage
		header.hasMediaAttachment = true
	}

	return {
		interactiveMessage: {
			header,
			body: { text: content.text },
			footer: content.footer ? { text: content.footer } : undefined,
			nativeFlowMessage: {
				buttons: content.buttons.map(toNativeButton),
				messageParamsJson: '',
				messageVersion: 1
			}
		}
	}
}

/** Monta o carrossel: vários cartões (mídia + texto + botões) lado a lado. */
export const prepareCelestiaCarousel = async (
	content: CelestiaCarousel,
	prepareMedia: MediaPreparer
): Promise<proto.IMessage> => {
	const cards = content.cards || []
	if (!cards.length) throw new Error('Celestia: "carousel.cards" precisa de pelo menos um cartão')
	if (cards.length > 10) throw new Error('Celestia: o carrossel aceita no máximo 10 cartões')

	const prontos = await Promise.all(
		cards.map(async (card, i): Promise<proto.Message.IInteractiveMessage> => {
			if (!card.image && !card.video) throw new Error(`Celestia: o cartão ${i} do carrossel precisa de image ou video`)
			if (!Array.isArray(card.buttons) || !card.buttons.length) {
				throw new Error(`Celestia: o cartão ${i} do carrossel precisa de pelo menos um botão`)
			}

			const header: proto.Message.InteractiveMessage.IHeader = {
				title: card.title,
				subtitle: card.subtitle,
				hasMediaAttachment: true
			}
			if (card.image) header.imageMessage = (await prepareMedia({ image: card.image })).imageMessage
			else header.videoMessage = (await prepareMedia({ video: card.video! })).videoMessage

			return {
				header,
				body: { text: card.text },
				footer: card.footer ? { text: card.footer } : undefined,
				nativeFlowMessage: {
					buttons: card.buttons.map(toNativeButton),
					messageParamsJson: '',
					messageVersion: 1
				}
			}
		})
	)

	return {
		interactiveMessage: {
			body: content.text ? { text: content.text } : undefined,
			footer: content.footer ? { text: content.footer } : undefined,
			carouselMessage: { cards: prontos, messageVersion: 1 }
		}
	}
}

/** A mensagem precisa do nó `<biz>` para os botões aparecerem? */
export const needsBizNode = (message: proto.IMessage | null | undefined) =>
	!!(
		message?.interactiveMessage?.nativeFlowMessage ||
		message?.interactiveMessage?.carouselMessage ||
		message?.buttonsMessage ||
		message?.listMessage ||
		message?.templateMessage
	)

/**
 * Nó `<biz>` enviado junto da mensagem. Sem ele o servidor entrega a mensagem,
 * mas o app não desenha os botões.
 */
export const getCelestiaBizNode = (message: proto.IMessage): BinaryNode => {
	const qualityControl: BinaryNode = {
		tag: 'quality_control',
		attrs: { decision_id: randomBytes(20).toString('hex'), source_type: 'third_party' },
		content: [{ tag: 'decision_source', attrs: { value: 'df' } }]
	}
	const attrs = {
		actual_actors: '2',
		host_storage: '2',
		privacy_mode_ts: Math.floor(Date.now() / 1000).toString()
	}

	const flowNode: BinaryNode = message.listMessage
		? { tag: 'list', attrs: { v: '2', type: 'product_list' } }
		: {
				tag: 'interactive',
				attrs: { type: 'native_flow', v: '1' },
				content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
			}

	return { tag: 'biz', attrs, content: [flowNode, qualityControl] }
}
