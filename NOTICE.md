# Créditos e origem

A **Celestia** é um fork da [Baileys](https://github.com/WhiskeySockets/Baileys)
(WhiskeySockets, licença MIT), partindo da versão **7.0.0**.

Todo o núcleo do protocolo (conexão Noise, criptografia Signal, WABinary, WAProto,
sincronização de app state, grupos, canais etc.) é trabalho dos autores e contribuidores
da Baileys. O histórico deles está em `CHANGELOG.md`.

Ideias de recursos extras (botões nativos, álbum, correção de mídia em canais,
`externalAdReply` direto e QR no terminal) foram inspiradas pela
[@itsliaaa/baileys](https://github.com/itsliaaa/baileys) (Lia Wynn, MIT).
O código desses extras na Celestia foi escrito do zero, em `src/Celestia/`.

Também foram estudadas, e reescritas do zero em `src/Celestia/`:

- **Pacote de figurinhas nativo** (`stickerPackMessage`): formato e campos como
  mapeados pela [@itsliaaa/baileys](https://github.com/itsliaaa/baileys) (Lia Wynn, MIT)
  e pela Baileys [PR #1561](https://github.com/WhiskeySockets/Baileys/pull/1561) (@jlucaso1).
- **Carrossel, PTT de qualquer formato, reconexão por motivo, watchdog e LID → número
  pelo grupo**: ideias vistas na [@systemzero/baileys](https://www.npmjs.com/package/@systemzero/baileys)
  (MIT) e na @itsliaaa/baileys.

O nome é uma homenagem a Celestia, de Genshin Impact. A Celestia (esta biblioteca)
não tem nenhuma ligação com a HoYoverse nem com o WhatsApp/Meta.
