/**
 * Machines that can carry a job. Each shows what it is told: `setState` sets its lamps and screen, `setOpen` moves a
 * door or a tray, `setPart` slides a part out or takes it away, and `part` hands the part to a scene that wants to hold
 * it. Each stands on its own origin facing +z (the key cabinet on the middle of its back). The shapes were sketched
 * with Gemini and rebuilt here; a video wall and an analyst desk are in dataprops already.
 *
 * `machine.ts` is what they all share. To add one, copy the shortest builder into the file that fits and export it here.
 */
export type { Where, Machine } from './machine'
export { conveyor, loadingDoor } from './warehouse'
export type { ConveyorState, ShutterState } from './warehouse'
export { networkCabinet, ups } from './power-network'
export type { CabinetState, UpsState } from './power-network'
export { printer, workstation, fileServer, deskPhone } from './office'
export type { PrinterState, TowerState, FileServerState, PhoneState } from './office'
export { evidenceLocker, keyCabinet } from './security'
export type { LockerState, KeyState } from './security'
