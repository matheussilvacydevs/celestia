/**
 * Celestia — detecção de mensagem de visualização única.
 *
 * Isto NÃO revela a visualização única de outra pessoa nem a reenvia. É só um
 * detector: diz se a mensagem recebida é "ver uma vez", de que tipo e quem
 * mandou. Com isso o bot decide a POLÍTICA dele, por exemplo:
 *
 *   - apagar visualizações únicas em grupos onde o admin não quer
 *     (`sock.sendMessage(jid, { delete: msg.key })`);
 *   - deixar que SÓ QUEM ENVIOU salve a própria mídia (comparando `sender`
 *     com quem pediu) — a mesma regra de privacidade do /s.
 *
 * O conteúdo em si já vem desembrulhado pela Baileys (`normalizeMessageContent`);
 * ler a PRÓPRIA mídia recebida é capacidade inerente de qualquer cliente de
 * WhatsApp. A Celestia não acrescenta nenhum atalho para expor a de terceiros.
 */
import type { proto } from '../../WAProto/index.js'
import type { WAMessage, WAMessageContent } from '../Types/Message'
import { getContentType } from '../Utils/messages'

export type CelestiaViewOnceInfo = {
	/** é uma mensagem de visualização única? */
	isViewOnce: boolean
	/** quem enviou (participante no grupo, ou o remetente no privado) */
	sender?: string
	/** tipo da mídia de dentro, ex.: 'imageMessage' | 'videoMessage' | 'audioMessage' */
	mediaType?: keyof proto.IMessage
}

const ENVELOPES = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'] as const

const acharEnvelope = (content: WAMessageContent | null | undefined): WAMessageContent | undefined => {
	let atual = content
	for (let i = 0; i < 5 && atual; i++) {
		for (const chave of ENVELOPES) {
			const env = atual[chave]
			if (env?.message) return env.message
		}

		// desce por invólucros neutros (ephemeral/documentWithCaption) à procura do view-once
		atual = atual.ephemeralMessage?.message || atual.documentWithCaptionMessage?.message
	}

	return undefined
}

/**
 * Diz se a mensagem é visualização única e, se for, quem mandou e o tipo da mídia.
 * Não baixa, não desembrulha para reenvio e não revela nada: só identifica.
 */
export const celestiaViewOnceInfo = (msg: Pick<WAMessage, 'key' | 'message'>): CelestiaViewOnceInfo => {
	const interno = acharEnvelope(msg.message)
	if (!interno) return { isViewOnce: false }

	const sender = msg.key?.participant || msg.key?.remoteJid || undefined
	return { isViewOnce: true, sender: sender ?? undefined, mediaType: getContentType(interno) }
}

/** Atalho booleano. */
export const celestiaIsViewOnce = (msg: Pick<WAMessage, 'key' | 'message'>): boolean =>
	celestiaViewOnceInfo(msg).isViewOnce
