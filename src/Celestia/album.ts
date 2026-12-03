/**
 * Celestia — tipos do envio de álbum (`sock.sendAlbum`).
 */
import type { WAMediaUpload } from '../Types/Message'

type AlbumCommon = {
	caption?: string
	mentions?: string[]
}

export type CelestiaAlbumItem =
	| ({ image: WAMediaUpload } & AlbumCommon)
	| ({ video: WAMediaUpload; gifPlayback?: boolean } & AlbumCommon)
