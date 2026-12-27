/**
 * Office machines: printer, PC, file server and desk phone.
 */
import * as THREE from 'three'
import { bev, box, cable, cyl, drawn, fuse, m, mover, type Movers, plug, port, screw, slots, socket } from '../dataprops'
import { BAD, GOOD, WATCH, body, cream, deep, feet, lamp, machine, orange, paint, pale, red, rubber, screen, shell, side, sign, sub, type V, yellow } from './machine'

export type PrinterState = 'ok' | 'off' | 'warning' | 'failed' | 'jammed' | 'lowToner'

/** A desk printer: a paper tray, a front flap with the toner behind it, and a jammed sheet when it is jammed. */
export function printer(address = '192.168.20.31') {
  const g = new THREE.Group(), w = 0.52, h = 0.42, d = 0.46, y = 0.02
  feet(g, 0.21, 0.18, y)
  bev(g, [w, 0.025, d], pale, 0, y + 0.0125, 0, 0.008)
  bev(g, [w, h, 0.04], pale, 0, y + h / 2, -d / 2 + 0.02, 0.014)
  for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) bev(g, [0.04, h, d], pale, x, y + h / 2, 0, 0.016)
  bev(g, [w, 0.04, d * 0.52], cream, 0, y + h - 0.02, -d / 2 + d * 0.26, 0.016)
  bev(g, [w - 0.12, 0.014, 0.24], deep, 0, y + h - 0.07, 0.02, 0.003).rotation.x = 0.12
  // Output guides, the folding stop, and the rear paper support.
  for (let i = 0; i < 5; i++) box(g, [0.008, 0.005, 0.2], side, -0.14 + i * 0.07, y + h - 0.061, 0.02).rotation.x = 0.12
  bev(g, [0.2, 0.012, 0.05], side, -0.06, y + h - 0.072, 0.16, 0.004).rotation.x = -0.14
  bev(g, [0.3, 0.09, 0.012], side, -0.02, y + h + 0.035, -d / 2 + 0.045, 0.005).rotation.x = -0.25
  // Control panel: a tilted pod with the display and its keys.
  bev(g, [0.24, 0.05, 0.12], side, 0.12, y + h - 0.012, d / 2 - 0.06, 0.012).rotation.x = 0.35
  const movers: Movers = {}
  const keys = sub(g, 0.12, y + h - 0.012, d / 2 - 0.06)
  keys.rotation.x = 0.35
  for (let i = 0; i < 3; i++) {
    const key = sub(keys, 0.098, 0.027, -0.03 + i * 0.026)
    cyl(key, 0.007, 0.006, i === 2 ? paint(0x3c945c) : pale, 0, 0, 0, 0, 0, 10)
    mover(movers, `key${i + 1}`, key, 'press', 'y', 0, -0.003, 0.08)
  }
  bev(keys, [0.174, 0.004, 0.072], deep, -0.008, 0.025, 0, 0.001)
  fuse(keys)
  const write = screen(g, 0.158, 0.062, 0.113, y + h + 0.0158, d / 2 - 0.05, 0.35 - Math.PI / 2)
  const light = lamp(g, -0.02, y + h - 0.005, d / 2 - 0.04, 0.012, true, 'light-status')
  // Side vents, the back's network and power, and a model badge.
  for (const s of [-1, 1]) slots(g, s * (w / 2 + 0.001), y + 0.12, -0.08, 9, 6, 0.024, 0.02, 0.012, 0.01, 'x')
  const back = sub(g, 0, 0, -d / 2)
  back.rotation.y = Math.PI
  bev(back, [0.2, 0.09, 0.006], side, 0.08, y + 0.09, 0.001, 0.002)
  port(back, 0.04, y + 0.09, 0.004, 1.3)
  plug(back, 0.04, y + 0.09, 0.005, paint(0x3a70a8), 1.3)
  cable(back, [[0.04, y + 0.09, 0.044], [0.035, y + 0.05, 0.075], [-0.02, 0.008, 0.09], [-0.12, 0.008, 0.07]], paint(0x3a70a8), 0.006)
  socket(back, 0.13, y + 0.09, 0.004, 1.3)
  fuse(back)
  sign(g, 0.11, 0.022, 'LP-420', -w / 2 + 0.02, y + h - 0.04, d / 2 + 0.001).scale.x = 0.3

  const tray = sub(g, 0, y + 0.028, 0)
  bev(tray, [w - 0.09, 0.08, 0.025], side, 0, 0.04, 0.235, 0.008)
  bev(tray, [0.14, 0.026, 0.008], deep, 0, 0.052, 0.247, 0.003)
  box(tray, [w - 0.1, 0.016, 0.42], deep, 0, 0.01, 0.015)
  for (const x of [-(w - 0.11) / 2, (w - 0.11) / 2]) box(tray, [0.008, 0.036, 0.4], side, x, 0.034, 0.02)
  box(tray, [w - 0.14, 0.032, 0.34], cream, 0, 0.034, 0.02)
  for (const at of [0.028, 0.036, 0.044]) box(tray, [w - 0.139, 0.0012, 0.341], side, 0, at, 0.02)
  for (const x of [-0.195, 0.195]) box(tray, [0.014, 0.022, 0.05], paint(0x3a70a8), x, 0.052, -0.02)
  sign(tray, 0.05, 0.022, 'A4', w / 2 - 0.09, 0.03, 0.2485)
  fuse(tray)
  const toner = sub(g, 0, y + 0.22, 0.05)
  cyl(toner, 0.045, 0.32, rubber, 0, 0, 0, 0, Math.PI / 2, 12)
  for (const x of [-0.17, 0.17]) {
    bev(toner, [0.028, 0.1, 0.1], deep, x, 0, 0, 0.012)
    cyl(toner, 0.022, 0.012, m.brass, x * 1.13, 0, 0, 0, Math.PI / 2, 8)
  }
  bev(toner, [0.09, 0.022, 0.05], paint(0x3a70a8), 0, 0.044, 0.028, 0.008)
  sign(toner, 0.12, 0.028, 'TONER  85A', 0, -0.004, 0.0458)
  fuse(toner)
  const flap = sub(g, 0, y + 0.13, d / 2 - 0.008)
  bev(flap, [w - 0.08, 0.2, 0.022], pale, 0, 0.1, 0, 0.008)
  bev(flap, [0.11, 0.022, 0.01], deep, 0, 0.172, 0.011, 0.003)
  bev(flap, [w - 0.16, 0.004, 0.003], side, 0, 0.12, 0.011, 0.001)
  fuse(flap)
  const sheet = sub(g, -0.09, y + h - 0.035, 0.11)
  box(sheet, [0.21, 0.003, 0.14], m.white, 0, 0, -0.05).rotation.x = 0.22
  // Crumpled: the free end kinks up and over.
  box(sheet, [0.2, 0.003, 0.06], m.white, 0.006, 0.006, 0.047).rotation.set(-0.35, 0.12, 0.08)
  box(sheet, [0.18, 0.003, 0.05], m.white, -0.004, 0.028, 0.089).rotation.set(-0.7, -0.1, -0.12)
  fuse(sheet)
  fuse(g)
  const made = machine<PrinterState>(g, {
    first: 'ok',
    parts: { toner: { object: toner, travel: [0, 0, 0.3], door: 'tonerDoor' }, jam: { object: sheet, travel: [0, 0.06, 0.2] } },
    movers: (mover(movers, 'tray', tray, 'slide', 'z', 0, 0.24, 0.35), mover(movers, 'tonerDoor', flap, 'hinge', 'x', 0, 1.45, 0.35), movers),
    show: ({ state, blink, has, text }) => {
      const jam = state === 'jammed' && has('jam'), none = !has('toner')
      sheet.visible &&= state === 'jammed'
      const [ink, head] = jam ? [BAD, 'PAPER JAM'] : none ? [BAD, 'NO TONER'] : state === 'failed' ? [BAD, 'ERROR 50']
        : state === 'lowToner' ? [WATCH, 'LOW TONER'] : state === 'warning' ? [WATCH, 'CHECK TRAY'] : [GOOD, 'READY']
      if (state === 'off') write('#76828e', 'SLEEP', '')
      else write(ink, text || head, jam ? 'PULL THE SHEET' : address)
      light(state === 'off' ? 'off' : ink === BAD ? (blink ? 'fail' : 'off') : ink === WATCH ? (blink ? 'warn' : 'off') : 'ok')
    },
  })
  return made
}

export type TowerState = 'ok' | 'off' | 'warning' | 'failed' | 'overheating' | 'noBoot'

/** A tower PC whose side opens on a board with a memory stick, a drive, a power supply and a fan. */
export function workstation() {
  const g = new THREE.Group(), w = 0.22, h = 0.46, d = 0.46, y = 0.018, t = 0.018
  const board = paint(0x2e6e4e)
  feet(g, 0.08, 0.18, y)
  for (const at of [y + t / 2, y + h - t / 2]) bev(g, [w, t, d], body, 0, at, 0, 0.006)
  for (const z of [-d / 2 + t / 2, d / 2 - t / 2]) bev(g, [w, h - t * 2, t], body, 0, y + h / 2, z, 0.006)
  box(g, [t, h - t * 2, d - t], side, -w / 2 + t / 2, y + h / 2)
  // Front: a face plate with an optical drive, two USB sockets and an air intake.
  bev(g, [w - 0.02, h - 0.03, 0.006], deep, 0, y + h / 2, d / 2 + 0.001, 0.002)
  bev(g, [0.16, 0.04, 0.004], side, 0, y + h - 0.11, d / 2 + 0.005, 0.001)
  const movers: Movers = {}
  const optical = sub(g, -0.005, y + h - 0.105, d / 2 + 0.001)
  box(optical, [0.13, 0.005, 0.012], rubber)
  mover(movers, 'tray', optical, 'slide', 'z', 0, 0.11, 0.4)
  box(g, [0.014, 0.006, 0.003], pale, 0.06, y + h - 0.12, d / 2 + 0.0075)
  for (const x of [-0.045, -0.015]) { box(g, [0.022, 0.009, 0.002], pale, x, y + h - 0.16, d / 2 + 0.005); box(g, [0.017, 0.004, 0.001], paint(0x3a70a8), x, y + h - 0.16, d / 2 + 0.0065) }
  slots(g, 0, y + 0.13, d / 2 + 0.0045, 9, 9, 0.018, 0.02, 0.011, 0.01)
  const press = sub(g, -0.04, y + h - 0.06, d / 2 + 0.006)
  cyl(press, 0.016, 0.008, pale, 0, 0, 0, Math.PI / 2, 0, 14)
  mover(movers, 'powerButton', press, 'press', 'z', 0, -0.003, 0.08)
  // The board and what is soldered to it.
  box(g, [0.006, 0.3, 0.3], board, -w / 2 + 0.023, y + 0.27, -0.03)
  for (const at of [0.14, 0.4]) for (const z of [-0.165, 0.105]) screw(g, -w / 2 + 0.027, y + at, z, 'x', 0.005)
  const bx = -w / 2 + 0.026
  box(g, [0.006, 0.075, 0.075], pale, bx + 0.002, y + 0.33, -0.05)
  for (let i = 0; i < 8; i++) box(g, [0.045, 0.062, 0.003], m.steel, bx + 0.026, y + 0.33, -0.079 + i * 0.0083)
  for (const z of [0.004, 0.056]) box(g, [0.008, 0.125, 0.008], deep, bx + 0.003, y + 0.29, z)
  for (const at of [0.17, 0.195]) box(g, [0.01, 0.008, 0.16], deep, bx + 0.004, y + at, -0.05)
  for (let i = 0; i < 5; i++) cyl(g, 0.006, 0.018, rubber, bx + 0.01, y + 0.245, -0.12 + i * 0.016, 0, Math.PI / 2)
  for (const z of [-0.11, 0.06]) box(g, [0.016, 0.022, 0.022], rubber, bx + 0.008, y + 0.38, z)
  // The back: ports, expansion slot covers.
  const back = sub(g, 0, 0, -d / 2)
  back.rotation.y = Math.PI
  bev(back, [0.05, 0.14, 0.004], pale, 0.06, y + 0.34, 0.001, 0.001)
  port(back, 0.06, y + 0.38, 0.002, 1.2)
  for (let i = 0; i < 4; i++) box(back, [0.022, 0.009, 0.002], i < 2 ? paint(0x3a70a8) : deep, 0.06, y + 0.35 - i * 0.022, 0.004)
  for (let i = 0; i < 4; i++) box(back, [0.13, 0.014, 0.003], pale, 0, y + 0.24 - i * 0.026, 0.001)
  socket(back, 0.05, y + 0.07, 0.001, 1.3)
  fuse(back)
  const power = lamp(g, -0.04, y + h - 0.06, d / 2 + 0.014, 0.006, false, 'light-power'), fault = lamp(g, 0.01, y + h - 0.06, d / 2 + 0.006, 0.011, false, 'light-fault')

  const ram = sub(g, -0.055, y + 0.29, 0.03)
  box(ram, [0.03, 0.118, 0.005], paint(0x3c945c))
  for (let i = 0; i < 6; i++) box(ram, [0.022, 0.012, 0.008], rubber, 0.001, -0.042 + i * 0.017)
  box(ram, [0.004, 0.11, 0.006], yellow, -0.015)
  fuse(ram)
  const drive = sub(g, 0.01, y + 0.19, 0.12)
  bev(drive, [0.12, 0.034, 0.14], pale, 0, 0, 0, 0.006)
  box(drive, [0.08, 0.001, 0.09], m.white, 0, 0.0175)
  box(drive, [0.11, 0.008, 0.02], orange, 0, 0.022, 0.05)
  for (const s of [-1, 1]) for (const z of [-0.045, 0.045]) screw(drive, s * 0.061, 0, z, 'x', 0.004)
  fuse(drive)
  const psu = sub(g, -0.01, y + 0.07, -0.12)
  bev(psu, [0.15, 0.095, 0.15], paint(0x4b5560), 0, 0, 0, 0.008)
  cyl(psu, 0.038, 0.004, deep, 0.076, 0, 0, 0, Math.PI / 2, 14)
  for (const a of [0, 1, 2, 3]) box(psu, [0.002, 0.074, 0.004], pale, 0.079).rotation.x = (a * Math.PI) / 4
  sign(psu, 0.09, 0.022, '450 W', 0, 0.022, 0.0755)
  fuse(psu)
  const fan = sub(g, -0.045, y + 0.37, -0.15)
  for (const s of [-1, 1]) {
    bev(fan, [0.024, 0.014, 0.104], deep, 0, s * 0.045, 0, 0.003)
    bev(fan, [0.024, 0.076, 0.014], deep, 0, 0, s * 0.045, 0.003)
  }
  fuse(fan)
  const blades = sub(fan, 0.008)
  cyl(blades, 0.014, 0.012, side, 0, 0, 0, 0, Math.PI / 2, 10)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    box(blades, [0.004, 0.028, 0.016], pale, 0, Math.cos(a) * 0.024, Math.sin(a) * 0.024).rotation.set(a, 0.5, 0, 'XYZ')
  }
  fuse(blades)
  // Leads to each part, gone while the part is out.
  const lead = (points: V[][], colours: THREE.Material[]) => {
    const held = sub(g)
    points.forEach((p, i) => {
      cable(held, p, colours[i], 0.0045)
      bev(held, [0.014, 0.01, 0.016], rubber, ...p[p.length - 1], 0.002)
    })
    return fuse(held)
  }
  const leads = {
    drive: lead([[[bx, y + 0.17, 0.02], [-0.03, y + 0.15, 0.04], [-0.01, y + 0.16, 0.06], [0, y + 0.19, 0.045]]], [red]),
    psu: lead([
      [[0, y + 0.1, -0.05], [0.01, y + 0.15, -0.02], [-0.04, y + 0.2, 0.09], [bx + 0.008, y + 0.24, 0.1]],
      [[-0.03, y + 0.1, -0.05], [-0.02, y + 0.14, 0.01], [0.03, y + 0.15, 0.04], [0.035, y + 0.18, 0.045]],
    ], [yellow, rubber]),
    fan: lead([[[-0.045, y + 0.32, -0.13], [-0.06, y + 0.3, -0.12], [bx + 0.008, y + 0.38, -0.11]]], [rubber]),
  }
  const panel = sub(g, w / 2, y + h / 2, -d / 2 + 0.01)
  bev(panel, [0.016, h - 0.032, d - 0.02], side, 0.008, 0, d / 2 - 0.01, 0.006)
  bev(panel, [0.004, h - 0.1, d - 0.09], side, 0.017, 0, d / 2 - 0.01, 0.002)
  slots(panel, 0.0195, -0.08, d / 2 - 0.01, 10, 7, 0.022, 0.02, 0.012, 0.009, 'x')
  bev(panel, [0.012, 0.09, 0.024], pale, 0.024, 0, d - 0.06, 0.004)
  for (const [i, up] of [-0.17, 0.17].entries()) {
    const thumb = sub(panel, 0.02, up, 0.025)
    cyl(thumb, 0.012, 0.01, pale, 0, 0, 0, 0, Math.PI / 2, 8)
    box(thumb, [0.002, 0.003, 0.016], deep, 0.0055)
    mover(movers, `screw${i + 1}`, thumb, 'turn', 'x', 0, Math.PI * 2, 0.6)
  }
  fuse(panel)
  fuse(g)
  const out: V = [0.24, 0, 0]
  return machine<TowerState>(g, {
    first: 'ok',
    parts: Object.fromEntries(Object.entries({ ram, drive, psu, fan }).map(([name, object]) => [name, { object, travel: out, door: 'sidePanel' }])),
    movers: (mover(movers, 'sidePanel', panel, 'hinge', 'y', 0, 1.9, 0.45), movers),
    show: ({ state, blink, dt, has }) => {
      const on = state !== 'off' && has('psu')
      for (const [name, held] of Object.entries(leads)) held.visible = has(name)
      if (on && has('fan') && state !== 'failed') blades.rotation.x += dt * (state === 'overheating' ? 20 : 10)
      power(on ? 'ok' : 'off')
      const hot = state === 'overheating' || state === 'warning' || !has('fan')
      const dead = state === 'noBoot' || state === 'failed' || !has('ram') || !has('drive') || !has('psu')
      fault(state === 'off' || !blink ? 'off' : dead ? 'fail' : hot ? 'warn' : 'off')
    },
  })
}

export type FileServerState = 'ok' | 'off' | 'warning' | 'failed' | 'noNetwork' | 'rebuilding'

/** A small server with a backup drive that slides out from behind its front door. */
export function fileServer(label_ = 'C: 61% FREE') {
  const g = new THREE.Group(), w = 0.26, h = 0.34, d = 0.38, y = 0.018
  feet(g, 0.09, 0.14, y)
  shell(g, w, h, d, y, 0.018)
  box(g, [w - 0.036, 0.014, d - 0.04], pale, 0, y + 0.17)
  // Below: the board with its heatsink, a supply and their leads. Above: the runners the drive slides on.
  box(g, [0.19, 0.006, 0.26], paint(0x2e6e4e), -0.01, y + 0.03, -0.01)
  for (let i = 0; i < 7; i++) box(g, [0.004, 0.034, 0.06], m.steel, -0.05 + i * 0.01, y + 0.052, -0.03)
  bev(g, [0.18, 0.055, 0.08], paint(0x4b5560), 0, y + 0.062, -0.12, 0.006)
  bev(g, [0.12, 0.03, 0.08], pale, 0.03, y + 0.05, 0.07, 0.004)
  cable(g, [[0.05, y + 0.07, -0.08], [0.085, y + 0.11, -0.02], [0.06, y + 0.07, 0.07]], yellow, 0.005)
  cable(g, [[0, y + 0.05, 0.08], [-0.08, y + 0.08, 0.05], [-0.07, y + 0.036, -0.02]], red, 0.004)
  for (const x of [-0.086, 0.086]) box(g, [0.008, 0.008, 0.24], pale, x, y + 0.19, 0.04)
  for (const s of [-1, 1]) slots(g, s * (w / 2 + 0.001), y + 0.1, -0.06, 8, 6, 0.024, 0.018, 0.012, 0.008, 'x')
  slots(g, 0, y + h + 0.001, -0.07, 9, 5, 0.022, 0.028, 0.012, 0.01, 'y')
  const back = sub(g, 0, 0, -d / 2)
  back.rotation.y = Math.PI
  cyl(back, 0.052, 0.003, deep, 0, y + 0.23, 0.001, Math.PI / 2, 0, 16)
  for (const a of [0, 1, 2, 3]) box(back, [0.1, 0.004, 0.002], pale, 0, y + 0.23, 0.0035).rotation.z = (a * Math.PI) / 4
  for (const x of [0.05, 0.015]) port(back, x, y + 0.09, 0.001, 1.2)
  plug(back, 0.05, y + 0.09, 0.002, paint(0x3a70a8), 1.2)
  cable(back, [[0.05, y + 0.09, 0.036], [0.048, y + 0.05, 0.06], [0.01, 0.008, 0.07], [-0.08, 0.008, 0.06]], paint(0x3a70a8), 0.005)
  socket(back, -0.06, y + 0.07, 0.001)
  fuse(back)
  const backup = sub(g, 0, y + 0.23, 0.05)
  bev(backup, [0.16, 0.07, 0.22], side, 0, 0, 0, 0.006)
  bev(backup, [0.152, 0.062, 0.006], deep, 0, 0, 0.112, 0.002)
  const movers: Movers = {}
  const grip = sub(backup, 0, -0.004, 0.122)
  bev(grip, [0.082, 0.012, 0.012], orange, 0, 0, 0.012, 0.004)
  mover(movers, 'latch', grip, 'hinge', 'x', 0, 0.8, 0.15)
  for (const x of [-0.035, 0.035]) box(backup, [0.01, 0.012, 0.02], orange, x, -0.004, 0.122)
  slots(backup, -0.01, 0.022, 0.1155, 9, 1, 0.009, 0, 0.004, 0.012)
  sign(backup, 0.09, 0.018, 'BACKUP', -0.012, -0.022, 0.1155)
  const busy = lamp(backup, 0.058, 0.018, 0.114, 0.008, false, 'light-drive')
  fuse(backup)
  const door = sub(g, -w / 2 + 0.01, y + 0.02, d / 2 + 0.006)
  bev(door, [w - 0.02, h - 0.04, 0.018], deep, (w - 0.02) / 2, (h - 0.04) / 2, 0, 0.008)
  bev(door, [w - 0.06, h - 0.08, 0.004], body, (w - 0.02) / 2, (h - 0.04) / 2, 0.01, 0.001)
  slots(door, (w - 0.02) / 2, 0.165, 0.0125, 9, 6, 0.018, 0.016, 0.011, 0.007)
  sign(door, 0.17, 0.052, label_, (w - 0.02) / 2, 0.066, 0.0125)
  for (const at of [0.05, h - 0.09]) cyl(door, 0.007, 0.05, pale, 0, at, 0.008)
  const lock = sub(door, w - 0.04, (h - 0.04) / 2, 0.015)
  cyl(lock, 0.01, 0.008, m.brass, 0, 0, 0, Math.PI / 2, 0, 10)
  box(lock, [0.002, 0.01, 0.001], rubber, 0, 0, 0.005)
  mover(movers, 'lock', lock, 'turn', 'z', 0, -Math.PI / 2, 0.2)
  const power = lamp(door, 0.04, h - 0.07, 0.014, 0.011, false, 'light-power'), net = lamp(door, 0.075, h - 0.07, 0.014, 0.011, false, 'light-network')
  fuse(door)
  fuse(g)
  return machine<FileServerState>(g, {
    first: 'ok',
    parts: { backupDrive: { object: backup, travel: [0, 0, 0.28], door: 'bayDoor' } },
    movers: (mover(movers, 'bayDoor', door, 'hinge', 'y', 0, -1.9, 0.4), movers),
    show: ({ state, blink, has }) => {
      const on = state !== 'off'
      power(!on ? 'off' : state === 'failed' ? 'fail' : 'ok')
      net(!on ? 'off' : state === 'noNetwork' ? (blink ? 'warn' : 'off') : state === 'warning' ? 'warn' : 'ok')
      busy(!on || !has('backupDrive') ? 'off' : state === 'rebuilding' ? (blink ? 'warn' : 'off') : 'ok')
    },
  })
}

export type PhoneState = 'ok' | 'off' | 'warning' | 'failed' | 'ringing' | 'onCall' | 'noNetwork'

/** A desk phone. Its handset is a part: 'out' holds it off the cradle. */
export function deskPhone(extension = 'EXT 204') {
  const g = new THREE.Group(), grey = paint(0x4b5560)
  bev(g, [0.24, 0.045, 0.2], grey, 0, 0.0225, 0, 0.012)
  bev(g, [0.232, 0.07, 0.11], grey, 0, 0.056, -0.042, 0.012).rotation.x = 0.35
  bev(g, [0.132, 0.008, 0.066], deep, 0.048, 0.0985, -0.0305, 0.002).rotation.x = 0.35
  for (const z of [-0.075, 0.065]) bev(g, [0.062, 0.03, 0.03], side, -0.082, z < 0 ? 0.095 : 0.058, z, 0.008)
  for (const x of [-0.094, -0.07]) box(g, [0.008, 0.006, 0.008], rubber, x, 0.074, 0.065)
  // Twelve keys, each printed, then the line keys and a speaker.
  const movers: Movers = {}
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    const key = sub(g, 0.015 + c * 0.034, 0.048, 0.026 + r * 0.021), k = '123456789*0#'[r * 3 + c]
    bev(key, [0.025, 0.012, 0.018], pale, 0, 0, 0, 0.004)
    mover(movers, `key-${k === '*' ? 'star' : k === '#' ? 'hash' : k}`, key, 'press', 'y', 0, -0.004, 0.08)
  }
  drawn(g, 0.102, 0.084, 256, (c, W, H) => {
    c.fillStyle = '#2a3038'
    c.font = '700 40px sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 0; i < 12; i++) c.fillText('123456789*0#'[i], ((i % 3) + 0.5) * (W / 3), (Math.floor(i / 3) + 0.5) * (H / 4))
  }, 0.049, 0.0545, 0.0575, true).rotation.x = -Math.PI / 2
  for (let i = 0; i < 3; i++) bev(g, [0.014, 0.008, 0.012], i === 0 ? paint(0x3c945c) : i === 2 ? red : side, -0.026, 0.047, 0.012 + i * 0.026, 0.002)
  slots(g, -0.028, 0.0455, 0.086, 7, 3, 0.007, 0.006, 0.004, 0.003, 'y')
  cable(g, [[0.05, 0.02, -0.1], [0.07, 0.012, -0.16], [0.14, 0.008, -0.17]], side, 0.004)
  const write = screen(g, 0.11, 0.05, 0.048, 0.106, -0.028, 0.35 - Math.PI / 2)
  const light = lamp(g, 0.104, 0.098, -0.005, 0.007, true, 'light-message')
  const handset = sub(g, -0.082, 0.11, -0.005)
  handset.rotation.x = 0.26
  bev(handset, [0.04, 0.022, 0.15], rubber, 0, 0.008, 0, 0.009)
  for (const z of [-0.082, 0.082]) {
    bev(handset, [0.056, 0.032, 0.052], deep, 0, -0.002, z, 0.012)
    cyl(handset, 0.022, 0.012, rubber, 0, -0.022, z, 0, 0, 10)
    slots(handset, 0, -0.0285, z, 3, 3, 0.009, 0.009, 0.004, 0.004, 'y', deep)
  }
  fuse(handset)
  // The curly lead: short while the handset rests, drawn out while it is held.
  const curl = (from: V, via: V, to: V, turns: number) => {
    const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...via), new THREE.Vector3(...to))
    const points = Array.from({ length: turns * 6 + 1 }, (_, i): V => {
      const p = path.getPoint(i / (turns * 6)), a = (i / 6) * Math.PI * 2
      return [p.x + Math.cos(a) * 0.008, p.y + Math.sin(a) * 0.008, p.z + (i % 6) * 0.0004]
    })
    const mesh = cable(g, points, rubber, 0.0026)
    mesh.userData.keep = true
    return mesh
  }
  const resting = curl([-0.082, 0.083, 0.095], [-0.17, -0.01, 0.1], [-0.12, 0.02, -0.02], 9)
  const stretched = curl([-0.13, 0.22, 0.13], [-0.22, 0, 0.12], [-0.12, 0.02, -0.02], 11)
  fuse(g)
  return machine<PhoneState>(g, {
    first: 'ok',
    parts: { handset: { object: handset, travel: [-0.05, 0.14, 0.04] } },
    movers,
    show: ({ state, blink, text, has }) => {
      resting.visible = has('handset')
      stretched.visible = !has('handset')
      const line = { ok: 'READY', off: '', warning: '3 MESSAGES', failed: 'NOT REGISTERED', ringing: 'INCOMING', onCall: 'ON CALL', noNetwork: 'NO NETWORK' }[state]
      const bad = state === 'failed' || state === 'noNetwork'
      if (state === 'off') write('#76828e', '', '')
      else write(bad ? BAD : state === 'ringing' ? WATCH : '#8ad4f5', text || extension, line)
      light(state === 'off' ? 'off' : state === 'ringing' ? (blink ? 'warn' : 'off') : bad ? (blink ? 'fail' : 'off') : 'ok')
    },
  })
}
