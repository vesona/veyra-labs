/**
 * Data center and physical security props, seen up close or worked: doors that open, drives that pull out, lamps that
 * show a state. Each is a group standing on its own origin (the middle of its foot, or of its back for a thing that
 * hangs on a wall), facing +z. `tick(dt)` moves whatever moves. Parts that never move are joined per material, so a
 * prop costs a handful of draws. The shapes were sketched with Gemini and rebuilt here.
 *
 * Start in `parts.ts` for the pieces to build with, and `moving.ts` to make one of them move.
 */
export { m, box, cyl, fuse, face, words, bev, screw, slots, port, plug, cable, socket, label, drawn } from './parts'
export { mover, hinged } from './moving'
export type { MoveKind, Mover, Movers, Openable } from './moving'
export { glassRack, thinServer, largeServer, serverStack } from './servers'
export type { DriveState, Server } from './servers'
export { aisleDoor, trayRun, controlDesk, oldCabinet, tapeLibrary, floorTile, cageGate, workbench, coolingUnit, monitorWall, put } from './hall'
export { cardReader, badge, securityDoor, cctv, doorController } from './security'
export type { ReaderState } from './security'
