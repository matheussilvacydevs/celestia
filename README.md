<p align="center">
  <img src="Media/celestia/banner.jpg" alt="Celestia" width="100%"/>
</p>
<p align="center"><sub>Arte do banner: designer <b>Mikkira</b>.</sub></p>

<h1 align="center">✦ Celestia</h1>

<p align="center">
  Biblioteca de WhatsApp Web em TypeScript/JavaScript, baseada na
  <a href="https://github.com/WhiskeySockets/Baileys">Baileys</a>.<br>
  <i>“Acima das nuvens, a ilha que observa tudo.” — em homenagem a Celestia, de Genshin Impact.</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white&style=for-the-badge"/>
  <img src="https://img.shields.io/badge/ESM-only-f7df1e?logo=javascript&logoColor=black&style=for-the-badge"/>
  <img src="https://img.shields.io/badge/licen%C3%A7a-MIT-blue?style=for-the-badge"/>
</p>

> [!IMPORTANT]
> A Celestia é um fork da **Baileys** (WhiskeySockets). O núcleo do protocolo é trabalho deles; veja [NOTICE.md](NOTICE.md).
> Não é afiliada ao WhatsApp/Meta. Usar contas automatizadas pode violar os Termos do WhatsApp e levar a banimento. Não use para spam.

## ✨ O que a Celestia traz a mais

| Recurso | Como usar |
| --- | --- |
| 🔘 Botões (resposta rápida, link, copiar, ligar) | `sendMessage(jid, { interactive: { text, buttons } })` |
| 📋 Listas com seções | botão `{ type: 'list', sections }` |
| 🖼️ Álbum de fotos/vídeos | `sock.sendAlbum(jid, [...])` |
| 📰 Mídia em canais (newsletter) corrigida | automático |
| 📣 `externalAdReply` direto | `{ text, externalAdReply: { ... } }` |
| ◻️ QR no terminal | `printQRInTerminal: true` + `npm i qrcode-terminal` |
| 📦 Pacote de figurinhas nativo | `sendMessage(jid, { stickerPack: { name, cover, stickers } })` |
| 🎠 Carrossel de cartões com botões | `sendMessage(jid, { carousel: { cards } })` |
| 🎙️ Áudio de voz de qualquer formato | `{ audio, ptt: true }` converte para Opus (precisa de `ffmpeg`) |
| 🔁 Reconexão certa por motivo + watchdog | `celestiaDisconnectAction(code)`, `startCelestiaWatchdog(sock, ...)` |
| 🔎 LID → número | `celestiaResolveLidPhone(sock, lid, grupo?)` |
| 👁️ Detecção de visualização única | `celestiaViewOnceInfo(msg)` (só detecta; não revela a de terceiros) |
| 🙋 Nome e @username | `celestiaGetName(sock, jid)`, `celestiaFetchUsername(sock, jid)` |
| 🧑‍🎤 Figurinha de avatar | `{ sticker, isAvatar: true }` |
| 🪐 Alias `makeCelestiaSocket` | igual ao `makeWASocket` |

Todo o resto da Baileys 7 continua igual (grupos, canais, enquetes, eventos, reações, LID, pairing code…).
Os extras ficam isolados em [`src/Celestia/`](src/Celestia) para ser fácil puxar atualizações da Baileys.

## 📥 Instalação

```bash
# direto do GitHub
npm i github:matheussilvacydevs/celestia
# opcional, para o QR no terminal
npm i qrcode-terminal
```

## 🌐 Conectar

```ts
import makeCelestiaSocket, { DisconnectReason, useMultiFileAuthState } from 'celestia-baileys'

const { state, saveCreds } = await useMultiFileAuthState('celestia_auth')
const sock = makeCelestiaSocket({ auth: state, printQRInTerminal: true })

sock.ev.on('creds.update', saveCreds)
sock.ev.on('connection.update', ({ connection }) => {
	if (connection === 'open') console.log('✦ conectada!')
})
```

### Login por código (sem QR)

```ts
if (!sock.authState.creds.registered) {
	const code = await sock.requestPairingCode('5511999999999') // só números, com DDI
	console.log('Código:', code)
}
```

## ✉️ Mensagens

### Texto, menção e resposta

```ts
await sock.sendMessage(jid, { text: 'Olá!' })
await sock.sendMessage(jid, { text: '@5511999999999 oi', mentions: ['5511999999999@s.whatsapp.net'] })
await sock.sendMessage(jid, { text: 'respondendo' }, { quoted: msg })
```

### 🔘 Botões

```ts
await sock.sendMessage(jid, {
	interactive: {
		title: '✦ Celestia',
		text: 'O que deseja?',
		footer: 'rodapé',
		image: { url: './banner.jpg' }, // opcional: image | video | document
		buttons: [
			{ id: 'ajuda', text: 'Ajuda' }, // resposta rápida
			{ type: 'url', text: 'Site', url: 'https://exemplo.com' },
			{ type: 'copy', text: 'Copiar PIX', code: '00020126...' },
			{ type: 'call', text: 'Ligar', phone: '+5511999999999' }
		]
	}
})
```

### 📋 Lista

```ts
await sock.sendMessage(jid, {
	interactive: {
		text: 'Escolha uma opção',
		buttons: [{
			type: 'list',
			text: 'Abrir lista',
			sections: [{
				title: 'Comandos',
				rows: [
					{ id: 'ping', title: 'Ping', description: 'Testa o bot' },
					{ id: 'info', title: 'Info' }
				]
			}]
		}]
	}
})
```

### Lendo o clique

```ts
sock.ev.on('messages.upsert', ({ messages }) => {
	for (const msg of messages) {
		const flow = msg.message?.interactiveResponseMessage?.nativeFlowResponseMessage
		if (flow?.paramsJson) {
			const { id } = JSON.parse(flow.paramsJson) // 'ajuda', 'ping'...
		}
	}
})
```

> Botões dependem do app de quem recebe. Em alguns aparelhos/versões eles podem não aparecer.

### 🖼️ Álbum

```ts
await sock.sendAlbum(jid, [
	{ image: { url: './1.jpg' }, caption: 'primeira' },
	{ image: { url: './2.jpg' } },
	{ video: { url: './3.mp4' } }
], { delayMs: 800 })
```

### 📣 externalAdReply

```ts
await sock.sendMessage(jid, {
	text: 'Confira!',
	externalAdReply: {
		title: 'Celestia',
		body: 'biblioteca de WhatsApp',
		thumbnailUrl: 'https://exemplo.com/thumb.jpg',
		sourceUrl: 'https://exemplo.com',
		mediaType: 1,
		renderLargerThumbnail: true
	}
})
```

### 📦 Pacote de figurinhas

Chega como um pacote único (o usuário toca e adiciona todas de uma vez). Até 60 figurinhas
de até 1 MB; WebP 512x512 (estático ou animado). Outros formatos são convertidos se o
`sharp` estiver instalado.

```ts
await sock.sendMessage(jid, {
	stickerPack: {
		name: 'Meu pacote',
		publisher: 'Celestia',
		cover: { url: './capa.png' },
		stickers: [
			{ data: { url: './1.webp' }, emojis: ['😂'] },
			{ data: fs.readFileSync('./2.webp') }
		]
	}
})
```

O formato `{ cover, stickers, name, publisher }` (sem o `stickerPack`) da @itsliaaa/baileys
também funciona, para facilitar a migração de bots.

### 🎠 Carrossel

Cada cartão precisa de uma imagem ou vídeo e de pelo menos um botão (mesmos tipos do `interactive`).

```ts
await sock.sendMessage(jid, {
	carousel: {
		text: 'Escolha um plano',
		cards: [
			{ image: { url: './a.jpg' }, title: 'Básico', text: 'R$ 10', buttons: [{ id: 'basico', text: 'Quero' }] },
			{ image: { url: './b.jpg' }, title: 'Pro', text: 'R$ 20', buttons: [{ type: 'url', text: 'Detalhes', url: 'https://exemplo.com' }] }
		]
	}
})
```

### 🎙️ Áudio de voz de qualquer formato

Com `ptt: true`, um mp3/m4a/wav vira mensagem de voz de verdade (Opus). Precisa do
`ffmpeg` com `libopus`; sem ele, o áudio vai como veio.

```ts
await sock.sendMessage(jid, { audio: { url: './musica.mp3' }, ptt: true })
```

### 🔁 Reconexão e watchdog

```ts
import { celestiaDisconnectAction, startCelestiaWatchdog } from 'celestia-baileys'

let tentativa = 0
const conectar = async () => {
	const sock = makeCelestiaSocket({ auth: state })
	const pararWatchdog = startCelestiaWatchdog(sock, { onDead: () => conectar() })
	sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
		if (connection === 'open') tentativa = 0
		if (connection !== 'close') return
		pararWatchdog()
		const acao = celestiaDisconnectAction(lastDisconnect?.error?.output?.statusCode, ++tentativa)
		console.log(acao.reason)
		if (acao.action === 'reconnect') setTimeout(conectar, acao.delayMs)
	})
}
```

Sessão encerrada, conta em outro lugar e acesso negado param de vez; 515 reconecta na
hora; 405 espera 1 minuto; as outras quedas esperam 5 s, 10 s, 20 s… até 1 minuto.

### 🔎 LID → número

```ts
const numero = await celestiaResolveLidPhone(sock, '1234567890@lid', grupoJid) // '5511...@s.whatsapp.net' ou undefined
```

### 👁️ Visualização única (detecção)

A Celestia **detecta** uma mensagem de visualização única, mas **não** revela nem
reenvia a de outra pessoa — isso serviria para expor quem mandou a mídia pra ser
vista uma vez. Ela só te diz o que a mensagem é, e você decide a política:

```ts
import { celestiaViewOnceInfo } from 'celestia-baileys'

const info = celestiaViewOnceInfo(msg) // { isViewOnce, sender?, mediaType? }

// 1) Grupo que não aceita visualização única: apaga (bot precisa ser admin)
if (info.isViewOnce && grupoBloqueiaViewOnce) {
	await sock.sendMessage(msg.key.remoteJid, { delete: msg.key })
}

// 2) Só quem enviou pode salvar a PRÓPRIA mídia
if (info.isViewOnce && pedidoDeSalvar && quemPediu === info.sender) {
	const buffer = await downloadMediaMessage(msg, 'buffer', {})
	// ...devolve pra quem mandou
}
```

Ler a própria mídia recebida já é capacidade de qualquer cliente de WhatsApp
(`downloadMediaMessage`, herdado da Baileys). A Celestia não acrescenta atalho
para revelar a de terceiros.

### 🙋 Nome e @username

```ts
await celestiaGetName(sock, '120363...@g.us')                  // assunto do grupo
await celestiaGetName(sock, jid, { contacts })                 // nome salvo / pushName, senão @username, senão +número
await celestiaFetchUsername(sock, '5511999999999@s.whatsapp.net') // 'ana' ou undefined
```

### 🧑‍🎤 Figurinha de avatar

```ts
await sock.sendMessage(jid, { sticker: { url: './fig.webp' }, isAvatar: true })
```

### 🗳️ Quem votou na enquete

Já vem da Baileys: o voto chega decifrado no `messages.update` e o
`getAggregateVotesInPollMessage` soma por opção.

```ts
import { getAggregateVotesInPollMessage } from 'celestia-baileys'

sock.ev.on('messages.update', async updates => {
	for (const { key, update } of updates) {
		if (!update.pollUpdates) continue
		const enquete = await pegarMensagemSalva(key) // a mensagem da enquete que você guardou ao enviar
		const votos = getAggregateVotesInPollMessage({ message: enquete.message, pollUpdates: update.pollUpdates })
		console.log(votos) // [{ name: 'Mondstadt', voters: ['55...@s.whatsapp.net'] }, ...]
	}
})
```

### Mídia, enquete, reação

```ts
await sock.sendMessage(jid, { image: { url: './foto.jpg' }, caption: 'legenda' })
await sock.sendMessage(jid, { audio: { url: './audio.ogg' }, mimetype: 'audio/ogg; codecs=opus', ptt: true })
await sock.sendMessage(jid, { poll: { name: 'Melhor ilha?', values: ['Mondstadt', 'Liyue'], selectableCount: 1 } })
await sock.sendMessage(jid, { react: { text: '✨', key: msg.key } })
```

Para tudo o que não está aqui, a [documentação da Baileys](https://baileys.wiki) vale para a Celestia.

## 🤖 Bot de exemplo

```bash
npm install
npx tsx Example/celestia-bot.ts
```

Comandos: `!ping`, `!menu`, `!lista`, `!album`.

## 🛠️ Desenvolvimento

```bash
npm install
npm run build   # gera lib/
npm test        # testes
```

## 📣 Créditos

- [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys): base de toda a biblioteca.
- [itsliaaa/baileys](https://github.com/itsliaaa/baileys): inspiração para os recursos extras.

Licença MIT. Veja [LICENSE](LICENSE) e [NOTICE.md](NOTICE.md).
