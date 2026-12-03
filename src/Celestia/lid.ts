/**
 * Celestia — descobrir o número (@s.whatsapp.net) de quem aparece só como @lid.
 *
 * Em grupos o WhatsApp manda cada vez mais o participante como @lid (sem número).
 * O mapeamento LID→número da sessão nem sempre já tem o par; os metadados do grupo
 * costumam trazer o `phoneNumber` do participante. Aqui tenta os dois, nessa ordem.
 *
 * Ideia vista na @systemzero/baileys (resolveLidPhoneFromGroup); implementação própria.
 */
import type makeWASocket from '../Socket'
import { isLidUser, isPnUser, jidNormalizedUser } from '../WABinary'

type Sock = ReturnType<typeof makeWASocket>

const usuario = (jid: string) => jid.split('@')[0]!.split(':')[0]

/**
 * Devolve o JID com número (`5511...@s.whatsapp.net`) ou `undefined` se não der
 * para descobrir. Se `jid` já for um número, devolve ele normalizado.
 */
export const celestiaResolveLidPhone = async (
	sock: Sock,
	jid: string,
	groupJid?: string
): Promise<string | undefined> => {
	if (!jid) return undefined
	if (isPnUser(jid)) return jidNormalizedUser(jid)
	if (!isLidUser(jid)) return undefined

	try {
		const pn = await sock.signalRepository.lidMapping.getPNForLID(jid)
		if (pn) return jidNormalizedUser(pn)
	} catch {}

	if (!groupJid) return undefined
	try {
		const { participants } = await sock.groupMetadata(groupJid)
		const alvo = usuario(jid)
		const p = participants.find(x => (x.lid && usuario(x.lid) === alvo) || usuario(x.id) === alvo)
		const numero = p?.phoneNumber || (p && isPnUser(p.id) ? p.id : undefined)
		return numero ? jidNormalizedUser(numero) : undefined
	} catch {
		return undefined
	}
}
