import makeWASocket from './Socket/index'

export * from '../WAProto/index.js'
export * from './Utils/index'
export * from './Types/index'
export * from './Defaults/index'
export * from './WABinary/index'
export * from './WAM/index'
export * from './WAUSync/index'
export * from './Celestia/index'

export type WASocket = ReturnType<typeof makeWASocket>
export { makeWASocket }
/** ✦ alias com o nome da Celestia */
export { makeWASocket as makeCelestiaSocket }
export default makeWASocket
