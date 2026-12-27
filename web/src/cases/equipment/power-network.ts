/**
 * The network cabinet and the UPS.
 */
import * as THREE from 'three'
import { bev, box, cable, cyl, drawn, fuse, label, m, mover, type Movers, plug, port, screw, slots, socket } from '../dataprops'
import { BAD, GOOD, WATCH, body, deep, feet, lamp, machine, orange, paint, pale, red, rubber, screen, shell, side, sign, sub, type V, yellow } from './machine'

export type CabinetState = 'ok' | 'off' | 'warning' | 'failed' | 'noNetwork'

/** A floor cabinet with a glass door, a patch panel, a switch and a power supply that come out. */
export function networkCabinet(map = ['PORT MAP', 'P3 CAMERA?', 'P6 SCANNERS', '(OUT OF DATE)']) {
  const g = new THREE.Group(), w = 0.72, h = 1.62, d = 0.62, y = 0.04
  const blue = paint(0x3a70a8)
  feet(g, 0.3, 0.25, y)
  shell(g, w, h, d, y, 0.03)
  // Rails with a hole for every screw, and vents and screws down the sides.
  for (const x of [-0.27, 0.27]) for (const z of [-0.18, 0.18]) {
    box(g, [0.03, h - 0.14, 0.012], pale, x, y + h / 2, z)
    for (let i = 0; i < 30; i++) box(g, [0.008, 0.008, 0.001], deep, x, y + 0.14 + i * 0.047, z + 0.0065)
  }
  for (const s of [-1, 1]) {
    for (const at of [0.34, 1.38]) slots(g, s * (w / 2 + 0.001), y + at, 0, 7, 9, 0.055, 0.026, 0.036, 0.009, 'x')
    for (const at of [0.08, h - 0.08]) for (const z of [-0.26, 0.26]) screw(g, s * (w / 2 + 0.001), y + at, z, 'x', 0.008)
  }
  for (const at of [1.02, 0.42]) {
    bev(g, [0.52, 0.012, 0.36], pale, 0, y + at - 0.002)
    for (const x of [-0.27, 0.27]) box(g, [0.02, 0.03, 0.36], pale, x, y + at - 0.012)
  }
  // The patch panel: eight numbered ports, each with its colour tab.
  const px = (i: number) => -0.175 + i * 0.05
  bev(g, [0.54, 0.072, 0.08], deep, 0, y + 1.26, 0.15)
  for (let i = 0; i < 8; i++) {
    port(g, px(i), y + 1.254, 0.19, 1.35)
    box(g, [0.022, 0.005, 0.002], i % 3 ? yellow : blue, px(i), y + 1.272, 0.191)
  }
  // The port numbers are one printed strip.
  drawn(g, 0.4, 0.012, 1024, (c, W, H) => {
    c.fillStyle = '#e8ecf0'
    c.fillRect(0, 0, W, H)
    c.fillStyle = '#2a3038'
    c.font = `700 ${H - 6}px sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 0; i < 8; i++) c.fillText(String(i + 1), W / 2 + (px(i) / 0.4) * W, H / 2 + 1)
  }, 0, y + 1.284, 0.1915)
  for (const x of [-0.252, 0.252]) screw(g, x, y + 1.26, 0.191, 'z', 0.008)

  const hub = sub(g, 0, y + 1.07, 0.04)
  bev(hub, [0.48, 0.08, 0.3], side, 0, 0, 0, 0.005)
  bev(hub, [0.47, 0.07, 0.006], deep, 0, 0, 0.149, 0.002)
  for (let i = 0; i < 8; i++) port(hub, px(i), 0.008, 0.152, 1.35)
  for (const x of [-0.228, 0.228]) screw(hub, x, 0, 0.153, 'z', 0.007)
  slots(hub, 0, 0.0405, 0, 18, 6, 0.022, 0.028, 0.014, 0.008, 'y')
  sign(hub, 0.026, 0.013, 'SW1', -0.211, -0.024, 0.1545)
  const ports = Array.from({ length: 8 }, (_, i) => lamp(hub, px(i), -0.022, 0.153, 0.007, false, `light-port${i + 1}`))
  for (const x of [-0.236, 0.236]) box(hub, [0.008, 0.012, 0.19], pale, x, -0.038, -0.14)
  fuse(hub)
  // Leads from the panel down to the switch, bowed out towards the door.
  const movers: Movers = {}
  const leads = Array.from({ length: 8 }, (_, i) => {
    const lead = sub(g)
    const colour = i % 3 ? yellow : blue, x = px(i)
    const top = plug(lead, x, y + 1.254, 0.19, colour, 1.2)
    const low = plug(lead, x, y + 1.078, 0.192, colour, 1.2)
    cable(lead, [top, [x, y + 1.235, 0.25], [x + (i % 2 ? 0.008 : -0.008), y + 1.17, 0.262 + (i % 3) * 0.008], [x, y + 1.098, 0.25], low], colour, 0.0045)
    lead.name = `lead${i + 1}`
    return fuse(lead)
  })

  const psu = sub(g, 0, y + 0.48, 0.04)
  bev(psu, [0.46, 0.1, 0.28], body, 0, 0, 0, 0.006)
  bev(psu, [0.45, 0.09, 0.006], side, 0, 0, 0.139, 0.002)
  box(psu, [0.14, 0.012, 0.008], orange, 0, 0, 0.162)
  for (const x of [-0.064, 0.064]) box(psu, [0.012, 0.012, 0.022], orange, x, 0, 0.151)
  socket(psu, -0.17, 0, 0.142, 1.3)
  bev(psu, [0.028, 0.04, 0.008], deep, -0.11, 0, 0.145)
  const rocker = sub(psu, -0.11, 0, 0.15)
  box(rocker, [0.018, 0.028, 0.006], red).rotation.x = 0.14
  mover(movers, 'powerSwitch', rocker, 'hinge', 'x', 0, -0.28, 0.1)
  slots(psu, 0.11, -0.012, 0.143, 7, 3, 0.012, 0.016, 0.006, 0.01)
  sign(psu, 0.08, 0.018, '48 V  300 W', 0.11, 0.028, 0.1435)
  const psuLamp = lamp(psu, 0.19, 0.02, 0.143, 0.011, false, 'light-psu')
  for (const x of [-0.234, 0.234]) box(psu, [0.008, 0.012, 0.19], pale, x, -0.046, -0.13)
  fuse(psu)
  cable(g, [[0.18, y + 0.46, -0.1], [0.24, y + 0.38, -0.2], [0.2, y + 0.14, -0.23], [0.08, y + 0.04, -0.24]], rubber, 0.012)

  const leaf = sub(g, -w / 2, y, d / 2 + 0.012)
  for (const x of [0.025, w - 0.025]) bev(leaf, [0.05, h - 0.04, 0.022], side, x, h / 2)
  for (const at of [h - 0.05, 0.05]) bev(leaf, [w - 0.1, 0.06, 0.022], side, w / 2, at)
  box(leaf, [w - 0.1, h - 0.14, 0.006], m.glass, w / 2, h / 2)
  for (const at of [0.2, h / 2, h - 0.2]) cyl(leaf, 0.011, 0.09, pale, 0.002, at, 0.012)
  bev(leaf, [0.034, 0.18, 0.008], deep, w - 0.028, h * 0.52, 0.015)
  const latch = sub(leaf, w - 0.028, h * 0.52 + 0.035, 0.028)
  bev(latch, [0.02, 0.13, 0.018], pale, 0, -0.053, 0)
  mover(movers, 'latch', latch, 'turn', 'z', 0, -1.4)
  cyl(leaf, 0.008, 0.008, m.brass, w - 0.028, h * 0.52 + 0.068, 0.022, Math.PI / 2)
  label(leaf, 0.24, 0.16, map, w / 2, 0.34, 0.016)
  fuse(leaf)
  const power = lamp(g, -0.22, y + h - 0.015, d / 2 + 0.005, 0.011, false, 'light-power'), net = lamp(g, -0.17, y + h - 0.015, d / 2 + 0.005, 0.011, false, 'light-network')
  fuse(g)
  return machine<CabinetState>(g, {
    first: 'ok',
    parts: {
      switch: { object: hub, travel: [0, 0, 0.36], door: 'door' }, psu: { object: psu, travel: [0, 0, 0.36], door: 'door' },
      ...Object.fromEntries(leads.map((object, i) => [`lead${i + 1}`, { object, travel: [0, 0, 0.06] as V, door: 'door' }])),
    },
    movers: (mover(movers, 'door', leaf, 'hinge', 'y', 0, -1.95, 0.45), movers),
    show: ({ state, blink, time, has }) => {
      const on = has('psu') && state !== 'off' && state !== 'failed', linked = on && has('switch')
      leads.forEach((lead, i) => (lead.visible &&= has('switch') && has(`lead${i + 1}`) !== false))
      psuLamp(on ? 'ok' : state === 'failed' && blink ? 'fail' : 'off')
      power(on ? 'ok' : state === 'failed' && blink ? 'fail' : 'off')
      net(!on ? 'off' : !linked || state === 'noNetwork' ? (blink ? 'warn' : 'off') : 'ok')
      ports.forEach((port, i) => port(!linked ? 'off' : state === 'noNetwork' || (state === 'warning' && i === 5) ? (blink ? 'warn' : 'off') : Math.sin(time * 5 + i * 2) > -0.6 ? 'ok' : 'off'))
    },
  })
}

export type UpsState = 'ok' | 'off' | 'warning' | 'failed' | 'onBattery' | 'worn'

/** A battery backup with a screen, five load bars and a battery behind a flap. */
export function ups() {
  const g = new THREE.Group(), w = 0.28, h = 0.44, d = 0.48, y = 0.02
  feet(g, 0.1, 0.18, y)
  shell(g, w, h, d, y)
  box(g, [w - 0.044, 0.018, d - 0.06], pale, 0, y + 0.24)
  // The front panel: a raised bezel round the screen and the load bars.
  bev(g, [w - 0.008, 0.18, 0.024], deep, 0, y + h - 0.11, d / 2 - 0.012, 0.008)
  bev(g, [0.156, 0.084, 0.004], rubber, -0.04, y + h - 0.095, d / 2 - 0.0005, 0.001)
  bev(g, [0.096, 0.062, 0.003], rubber, 0.089, y + h - 0.092, d / 2 - 0.0005, 0.001)
  sign(g, 0.08, 0.012, 'LOAD', 0.089, y + h - 0.137, d / 2 + 0.0012)
  sign(g, 0.09, 0.016, 'BACKUP 1500', 0.06, y + h - 0.168, d / 2 + 0.001)
  for (const x of [-0.128, 0.128]) for (const at of [h - 0.03, h - 0.19]) screw(g, x, y + at, d / 2 + 0.001, 'z', 0.004)
  const write = screen(g, 0.14, 0.07, -0.04, y + h - 0.095, d / 2 + 0.002)
  const bars = Array.from({ length: 5 }, (_, i) => {
    const bar = box(g, [0.012, 0.016 + i * 0.006, 0.008], m.lampOff, 0.055 + i * 0.017, y + h - 0.1 + i * 0.003, d / 2 + 0.003)
    bar.userData.keep = true
    return bar
  })
  // The power button, a part of its own: a ring, the cap and its mark.
  const movers: Movers = {}
  const button = sub(g, -0.08, y + h - 0.165, d / 2 + 0.004)
  cyl(button, 0.02, 0.006, pale, 0, 0, 0, Math.PI / 2, 0, 16)
  cyl(button, 0.015, 0.014, paint(0x3c945c), 0, 0, 0.005, Math.PI / 2, 0, 12)
  box(button, [0.0025, 0.009, 0.001], m.white, 0, 0.003, 0.0125)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0065, 0.0011, 4, 14, Math.PI * 1.6), m.white)
  ring.position.z = 0.0125
  ring.rotation.z = Math.PI * 0.7
  button.add(ring)
  fuse(button)
  mover(movers, 'powerButton', button, 'press', 'z', 0, -0.007, 0.08)
  // Vents and screws down the sides, a seam round the case.
  for (const s of [-1, 1]) {
    slots(g, s * (w / 2 + 0.001), y + 0.13, -0.04, 9, 7, 0.034, 0.02, 0.022, 0.007, 'x')
    for (const z of [-0.2, 0.2]) for (const at of [0.04, h - 0.04]) screw(g, s * (w / 2 + 0.001), y + at, z, 'x', 0.006)
    box(g, [0.001, 0.003, d - 0.04], deep, s * (w / 2 + 0.0005), y + 0.25)
  }
  slots(g, 0, y + h + 0.001, -0.1, 8, 6, 0.028, 0.032, 0.018, 0.009, 'y')
  // The back: four outlets, the inlet and the mains lead.
  const back = sub(g, 0, 0, -d / 2)
  back.rotation.y = Math.PI
  bev(back, [w - 0.04, 0.3, 0.008], side, 0, y + 0.2, 0.002, 0.002)
  for (let i = 0; i < 4; i++) socket(back, i % 2 ? 0.055 : -0.055, y + 0.29 - Math.floor(i / 2) * 0.06, 0.006, 1.4)
  socket(back, -0.055, y + 0.11, 0.006, 1.6)
  port(back, 0.05, y + 0.12, 0.007)
  const mains = sub(back)
  plug(mains, -0.055, y + 0.11, 0.008, rubber, 1.8)
  fuse(mains)
  mover(movers, 'mains', mains, 'slide', 'z', 0, 0.04, 0.2)
  cable(back, [[-0.055, y + 0.11, 0.06], [-0.05, y + 0.06, 0.09], [-0.02, y, 0.08], [0.06, 0.008, 0.07]], rubber, 0.01)
  fuse(back)

  const battery = sub(g, 0, y + 0.12, 0.02)
  battery.name = 'battery'
  bev(battery, [0.19, 0.18, 0.32], paint(0x4b5560), 0, 0, 0, 0.012)
  bev(battery, [0.196, 0.025, 0.326], yellow, 0, 0.04, 0, 0.005)
  bev(battery, [0.1, 0.012, 0.014], orange, 0, 0, 0.183)
  for (const x of [-0.044, 0.044]) box(battery, [0.012, 0.012, 0.022], orange, x, 0, 0.17)
  for (const [x, colour] of [[-0.055, red], [0.055, rubber]] as const) {
    cyl(battery, 0.016, 0.014, colour, x, 0.096, 0.1, 0, 0, 10)
    cyl(battery, 0.007, 0.014, m.brass, x, 0.108, 0.1, 0, 0, 6)
  }
  sign(battery, 0.13, 0.03, '12 V  9 Ah', 0, -0.045, 0.1615)
  fuse(battery)
  const flap = sub(g, 0, y + 0.02, d / 2 + 0.005)
  bev(flap, [w - 0.036, 0.21, 0.018], side, 0, 0.105, 0, 0.006)
  for (const at of [0.055, 0.082, 0.109, 0.136]) box(flap, [0.17, 0.009, 0.003], deep, 0, at, 0.0095)
  bev(flap, [0.08, 0.024, 0.008], deep, 0, 0.182, 0.01, 0.003)
  for (const x of [-0.09, 0.09]) cyl(flap, 0.007, 0.04, pale, x, 0.004, 0.006, 0, Math.PI / 2)
  sign(flap, 0.07, 0.016, 'BATTERY', 0, 0.162, 0.0095)
  fuse(flap)
  fuse(g)
  return machine<UpsState>(g, {
    first: 'ok',
    parts: { battery: { object: battery, travel: [0, 0, 0.36], door: 'door' } },
    movers: (mover(movers, 'door', flap, 'hinge', 'x', 0, 1.55, 0.35), movers),
    show: ({ state, blink, has, text }) => {
      const full = has('battery')
      const [ink, head, foot] = state === 'off' ? ['#76828e', 'OFF', ''] : !full ? [BAD, 'NO BATTERY', '0%  ERROR']
        : state === 'worn' ? [WATCH, 'REPLACE BATT', 'runtime 0 min'] : state === 'onBattery' ? [WATCH, 'ON BATTERY', '72%  11 min'] : state === 'warning' ? [WATCH, 'LOAD HIGH', '100%  230 V']
          : state === 'failed' ? [BAD, 'FAULT', '100%  230 V'] : [GOOD, 'ONLINE', '100%  230 V']
      write(ink, state === 'off' ? head : text || head, foot)
      const count = state === 'off' ? 0 : state === 'warning' ? 5 : state === 'onBattery' ? 3 : state === 'worn' ? 1 : 2
      const colour = state === 'failed' ? m.lampFail : state === 'ok' ? m.lampOk : m.lampWarn
      bars.forEach((bar, i) => (bar.material = i < count && !((state === 'onBattery' || state === 'worn') && blink) ? colour : m.lampOff))
    },
  })
}
