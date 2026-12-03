/**
 * Celestia — nome de exibição e @username.
 *
 * `celestiaFetchUsername`: busca o @username público de um número (o que a
 * própria pessoa definiu no WhatsApp), pelo protocolo USync de username.
 * `celestiaGetName`: melhor nome disponível para um JID, sem precisar de store:
 * assunto do grupo, nome salvo/pushName (se você passar seus contatos),
 * @username, e por fim o número.
 *
 * Ideia vista na @systemzero/baileys (getName); implementação própria.
 */
import type makeWASocket from '../Socket'
import type { Contact } from '../Types/Contact'
import { isJidGroup, isLidUser, isPnUser, jidNormalizedUser } from '../WABinary'
import { USyncQuery, USyncUser } from '../WAUSync'

type Sock = ReturnType<typeof makeWASocket>

/** @username público de um número, ou `undefined` se a pessoa não definiu. */
export const celestiaFetchUsername = async (sock: Sock, jid: string): Promise<string | undefined> => {
	if (!isPnUser(jid) && !isLidUser(jid)) return undefined
	try {
		const query = new USyncQuery().withUsernameProtocol().withUser(new USyncUser().withId(jidNormalizedUser(jid)))
		const r = await sock.executeUSyncQuery(query)
		const u = r?.list?.[0]?.username
		return typeof u === 'string' && u ? u : undefined
	} catch {
		return undefined
	}
}

export type CelestiaGetNameOptions = {
	/** seus contatos (ex.: do evento `contacts.upsert`), por JID */
	contacts?: Record<string, Partial<Contact>>
	/** tenta o @username pela rede se não achar nome local (padrão: true) */
	fetchUsername?: boolean
}

/** Melhor nome de exibição para um usuário ou grupo. Nunca lança erro. */
export const celestiaGetName = async (sock: Sock, jid: string, opts: CelestiaGetNameOptions = {}): Promise<string> => {
	const { contacts, fetchUsername = true } = opts
	const numero = jid.split('@')[0]!.split(':')[0]!

	if (isJidGroup(jid)) {
		try {
			return (await sock.groupMetadata(jid)).subject || numero
		} catch {
			return numero
		}
	}

	const c = contacts?.[jid] || contacts?.[jidNormalizedUser(jid)]
	const local = c?.name || c?.notify || c?.verifiedName || c?.username
	if (local) return local

	if (fetchUsername) {
		const u = await celestiaFetchUsername(sock, jid)
		if (u) return `@${u}`
	}

	return isPnUser(jid) ? `+${numero}` : numero
}
