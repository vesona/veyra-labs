import { addressOf, linked, reaches, vlanName, vlanOf, type Site } from '../../site/model'
import { online, watching } from '../../site/scenarios/warehouse-router'
import { isBench } from './site'

/** Everything in the warehouse that can be read. What some of them say follows the network. */
export type ReadId = 'sticky' | 'system' | 'order' | 'changes' | 'portmap' | 'colours' | 'reel' | 'label' | 'accesspoint' | 'phone' | 'driver' | 'handheld'

/** `lines` is what shows on the thing in the room, `note` what goes in the notebook. */
export type Reading = { name: string; title: string; lines: string[]; text: string[]; note: string; paper?: string }

/** What stays blank while another job is done: it belongs to the outage. */
export const outageOnly: ReadId[] = ['sticky', 'changes', 'colours', 'reel', 'driver']
export const readable = (id: ReadId, site: Site) => !(isBench(site) || site.power || site.job) || !outageOnly.includes(id)

export function read(id: ReadId, c: Site): Reading {
  const print = reaches(c, 'printer', 'server'), scan = reaches(c, 'scanners', 'server')
  if (isBench(c) && id === 'order') return { name: 'Work order in the tray', title: 'Work order: packing bench 2', lines: ['BENCH 2', 'A8 printer: STOCK', 'A9 access point: STOCK', 'A10 camera: CAMERAS', 'Secure, shut spares, save.'], text: ['Cable bench 2 from panel sockets A8 (printer), A9 (access point) and A10 (camera).', 'Printer and access point on STOCK, camera on CAMERAS. Give each a static address.', 'Port security on the three new ports. Shut every unused port. Visitors stay apart. Save the configuration.'], note: 'Bench 2: A8 printer and A9 access point on STOCK, A10 camera on CAMERAS, static addresses, port security, spares shut, saved.' }
  if (isBench(c) && id === 'portmap') return { name: 'Address plan on the cabinet door', title: 'Address plan', lines: ['ADDRESS PLAN', 'STOCK    192.168.10.0/24', 'CAMERAS  192.168.30.0/24', 'Gateway .1', 'Static .20 to .99'], text: ['STOCK is 192.168.10.0/24 and CAMERAS is 192.168.30.0/24. The gateway is .1.', 'Fixed addresses go in .20 to .99. DHCP hands out .100 to .199.', 'Taken: server .11, office PC .21, scanner AP .31, printer .41, bay camera .61.'], note: 'Static range .20 to .99, gateway .1, mask /24. Taken: .11 .21 .31 .41 (stock), .61 (cameras).' }
  if (c.power && id === 'order') return { name: 'Work order in the tray', title: 'Work order: comms room power', lines: ['POWER, COMMS ROOM', 'Dark 3 times', 'this week.', 'UPS beeps first.', 'Spare on shelf.'], text: ['“The comms room has gone dark three times this week. The battery backup beeps just before.”', '“There is a spare battery on the shelf. Please do not just pull plugs: the stock server hated that last time.”'], note: 'The UPS beeps before the room goes dark. A spare battery is on the comms room shelf.' }
  const own = c.job === 'switch' ? switchPaper(id, c) : c.job === 'router' ? routerPaper(id, c) : undefined
  if (own) return own
  switch (id) {
    case 'sticky': return { name: 'Sticky note on the desk', title: 'Priya’s note', paper: '#f2df7a', lines: ['Server’s down', 'AGAIN.', 'Restart it?'], text: ['“Server’s down AGAIN. No labels, no scanners. Restart it? — P”'], note: 'Priya thinks the stock server crashed.' }
    case 'system': return { name: 'Stock system screen', title: 'Stock system', paper: '#dfe8ea', lines: ['STOCK SYSTEM   up', `Office PC      online`, `PACK-01 printer ${print ? 'online' : 'UNREACHABLE'}`, `Bay scanners    ${scan ? 'online' : 'OFFLINE'}`],
      text: ['The stock system is running, and this office PC is talking to it.', `Label printer PACK-01: ${print ? 'online.' : 'unreachable. Last label: Monday 17:12.'}`, `Loading-bay scanners: ${scan ? 'online.' : 'offline since Monday 17:36.'}`], note: scan && print ? 'The stock system sees the printer and the scanners.' : 'The server is up. It lost the scanners at 17:36 on Monday.' }
    case 'order': return { name: 'Work order in the tray', title: 'Electrician’s work order', lines: ['WORK ORDER  Mon 17:30', 'Fit camera over bay.', 'Needed a port. Moved a few', 'leads, put back by color.', 'Tested: office PC online. VD'], text: ['Monday 17:30. Fit camera over the loading bay.', '“Needed a port on the switch. Moved a few leads, put them back by color, used the map on the door.”', '“Tested: office PC online. — V. Doyle”'], note: 'On Monday at 17:30 leads were moved by color and by the door map. Only the office PC was tested.' }
    case 'changes': return { name: 'Change log on the wall', title: 'Network change log', lines: ['CHANGE LOG', '12 Nov  Scanner AP moved', 'port 6 → port 3.', 'Port 6 shut down.', 'Map on door: not updated'], text: ['12 November: “Moved the scanner access point from port 6 to port 3. Shut port 6 down.”', 'Underneath, in another pen: “map on the door still old”.'], note: 'Scanners belong on port 3. Port 6 has been shut since November.' }
    case 'portmap': return { name: 'Port map on the cabinet door', title: 'Port map', lines: ['SWITCH PORTS   March', '1 server    2 office', '4 printer   6 scanners', '7 guest     9 camera', '11 router'], text: ['A printed map, dated March:', '1 server, 2 office PC, 4 label printer, 6 scanners, 7 guest Wi-Fi, 9 camera (planned), 11 router.'], note: 'The door map (March) puts the scanners on port 6.' }
    case 'colours': return { name: 'Cable color poster', title: 'Cable colors', paper: '#e9edf2', lines: ['LEAD COLORS', 'BLUE    stock', 'YELLOW  guest', 'RED     cameras'], text: ['Blue leads: stock. Yellow leads: guest. Red leads: cameras.'], note: 'House rule: blue for stock, yellow for guest, red for cameras.' }
    case 'reel': return { name: 'Note on the empty cable box', title: 'The yellow cable box', paper: '#f2df7a', lines: ['No yellow left.', 'Used BLUE for', 'guest Wi-Fi!'], text: ['An empty box of yellow leads. A note: “No yellow left. Used blue for the guest Wi-Fi.”'], note: 'The guest Wi-Fi lead is blue, so color does not tell it apart.' }
    case 'label': {
      const ip = addressOf(c, 'printer')
      return { name: 'Label printer: print a test label', title: 'Test label', lines: ['PACK-01 TEST', `IP ${ip}`, linked(c, 'printer') ? `network ${vlanName(c, vlanOf(c, 'printer'))}` : 'NO LINK', print ? 'server: OK' : 'server: no answer'], text: ['The printer’s own test label:', `Address: ${ip}`, `Stock server: ${print ? 'answers' : 'no answer'}`], note: `The label printer has address ${ip}${print ? ' and reaches the server.' : '; stock addresses start 192.168.10.'}` }
    }
    case 'accesspoint': {
      const on = linked(c, 'scanners')
      return { name: 'Scanner access point', title: 'Access point on the pillar', lines: [on ? '● ON' : '○ off'], text: [on ? 'Its light is on.' : 'Its light is off. It takes its power from the switch port it is plugged into.'], note: on ? 'The scanner access point is powered.' : 'The scanner access point has no power: its port gives it nothing.' }
    }
    case 'handheld': return { name: 'Handheld scanner', title: 'Handheld scanner', paper: '#dfe8ea', lines: scan ? ['READY', 'synced'] : linked(c, 'scanners') ? ['Wi-Fi ok', 'no server'] : ['NO NETWORK'], text: [scan ? 'Ready. Stock list synced.' : linked(c, 'scanners') ? 'Wi-Fi connects, but the server does not answer.' : '“No network.” There is no Wi-Fi to join.'], note: scan ? 'The handhelds sync.' : 'The handhelds cannot reach anything.' }
    case 'phone': {
      const bad = reaches(c, 'guest', 'server')
      return { name: 'Driver’s phone on the counter', title: 'The driver’s phone', paper: '#e9edf2', lines: bad ? ['KESTREL-GUEST', `IP ${addressOf(c, 'guest')}`, 'Kestrel Stock', '[ Staff sign in ]'] : ['KESTREL-GUEST', `IP ${addressOf(c, 'guest')}`, 'Internet only'], text: bad ? ['Connected to KESTREL-GUEST, the visitors’ Wi-Fi.', `Address: ${addressOf(c, 'guest')}`, 'The browser is showing “Kestrel Stock: staff sign in”.'] : ['Connected to KESTREL-GUEST. The stock page does not load.', `Address: ${addressOf(c, 'guest')}`], note: bad ? 'Visitors on the guest Wi-Fi can open the stock system. Nobody has reported it.' : 'The guest Wi-Fi no longer reaches the stock system.' }
    }
    case 'driver': return { name: 'Visitor book', title: 'Visitor book', lines: ['07:25  Sam, haulier', '"Wi-Fi opens your', 'stock page? Is that', 'meant to happen?"'], text: ['07:25, a haulier has written beside their name: “Your Wi-Fi opens some stock page. Is that meant to happen?”'], note: 'A visitor saw the stock page from the guest Wi-Fi at 07:25.' }
  }
}

/** The papers for setting up a switch from nothing. */
function switchPaper(id: ReadId, c: Site): Reading | undefined {
  if (id === 'system') {
    const [office, print, scan] = ['office', 'printer', 'scanners'].map((d) => reaches(c, d, 'server'))
    return { name: 'Stock system screen', title: 'Stock system', paper: '#dfe8ea', lines: office ? ['STOCK SYSTEM   up', 'Office PC      online', `PACK-01 printer ${print ? 'online' : 'UNREACHABLE'}`, `Bay scanners    ${scan ? 'online' : 'OFFLINE'}`] : ['STOCK SYSTEM', 'Cannot reach the', 'stock server.'],
      text: office ? ['This office PC is talking to the stock system.', `Label printer PACK-01: ${print ? 'online' : 'unreachable'}.`, `Loading-bay scanners: ${scan ? 'online' : 'offline'}.`] : ['The office PC cannot reach the stock server.'], note: !office ? 'The office PC cannot reach the stock server.' : `The stock system sees ${print && scan ? 'the printer and the scanners' : print ? 'the printer, not the scanners' : scan ? 'the scanners, not the printer' : 'neither the printer nor the scanners'}.` }
  }
  if (id === 'order') return { name: 'Work order in the tray', title: 'Work order: new switch', lines: ['NEW SWITCH', 'Old one is dead.', 'Set up from nothing.', 'Plan is on the door.', 'Name it, secure it, save.'],
    text: ['“The switch died in the night. The new one is screwed in and has power. It is straight out of the box.”', '“Set it up as on the plan by the cabinet door: the names, the networks, the uplink. Port security on every device’s port, and shut the ports nobody uses.”', '“Some labels on the patch panel have worn off. The cable tracer finds which lead is which.”'],
    note: 'New switch: names, VLANs, uplink, port security, spare ports shut, saved. Trace the leads whose labels have worn off.' }
  if (id === 'portmap') return { name: 'Switch plan by the cabinet door', title: 'Switch plan', lines: ['SWITCH PLAN   sw-bay', '1-4  STOCK    VLAN 10', '7    GUEST    VLAN 20', '9    CAMERAS  VLAN 30', '11   router, all VLANs', 'Rest: shut'],
    text: ['The switch is called sw-bay.', 'Ports 1 to 4 are STOCK, VLAN 10: stock server, office PC, scanner access point, label printer.', 'Port 7 is GUEST, VLAN 20: the guest Wi-Fi. Port 9 is CAMERAS, VLAN 30: the bay camera.', 'Port 11 is the uplink to the router, which serves all three networks. All other ports are shut.'],
    note: 'sw-bay. 1 to 4 STOCK (VLAN 10), 7 GUEST (20), 9 CAMERAS (30), 11 uplink with all three, the rest shut.' }
}

/** The papers and screens for writing the router's access lists. */
function routerPaper(id: ReadId, c: Site): Reading | undefined {
  if (id === 'order') return { name: 'Work order in the tray', title: 'Work order: access lists', lines: ['NEW ROUTER', 'It lets everything', 'through. Rules on', 'the back.'],
    text: ['“The provider put in a new router and it keeps nothing apart. These are our rules:”', 'Visitors may use the internet. They may reach nothing of ours, on any network.', 'The office PC watches the bay camera, over TCP port 554. Nothing else on STOCK may reach the cameras.', 'A camera only answers. It starts no connection of its own, not even to the internet.', 'All three networks get their addresses from the router, by DHCP. STOCK keeps its internet.', 'Save it on the router when it is right.'],
    note: 'Visitors: internet only. Office PC to the bay camera on TCP 554, nobody else on STOCK. Cameras only answer. DHCP keeps working everywhere. STOCK keeps its internet. Save.' }
  if (id === 'portmap') return { name: 'Address plan on the cabinet door', title: 'Address plan', lines: ['ADDRESS PLAN', 'STOCK    192.168.10.0/24', 'GUEST    192.168.20.0/24', 'CAMERAS  192.168.30.0/24', 'Office PC .10.21', 'Bay camera .30.61'],
    text: ['STOCK is 192.168.10.0/24, on router interface gi0/0.10. GUEST is 192.168.20.0/24, on gi0/0.20. CAMERAS is 192.168.30.0/24, on gi0/0.30.', 'Stock server 192.168.10.11, office PC 192.168.10.21, scanner access point 192.168.10.31, label printer 192.168.10.41.', 'Bay camera 192.168.30.61. Visitors get any address on GUEST.'],
    note: 'STOCK 192.168.10.0/24 (gi0/0.10), GUEST .20.0/24 (gi0/0.20), CAMERAS .30.0/24 (gi0/0.30). Office PC 192.168.10.21, bay camera 192.168.30.61.' }
  if (id === 'system') {
    const seen = watching(c), web = online(c, 'office')
    return { name: 'Office PC screen', title: 'Office PC', paper: '#dfe8ea', lines: ['OFFICE PC', `Stock system    ${reaches(c, 'office', 'server') ? 'online' : 'OFFLINE'}`, `Bay camera      ${seen ? 'live' : 'NO PICTURE'}`, `Internet        ${web ? 'ok' : 'NOT WORKING'}`],
      text: [`Bay camera: ${seen ? 'the picture is live.' : 'no picture.'}`, `Internet: ${web ? 'pages load.' : 'pages do not load.'}`], note: `The office PC ${seen ? 'sees' : 'does not see'} the bay camera and ${web ? 'has' : 'does not have'} the internet.` }
  }
  if (id === 'phone') {
    const bad = reaches(c, 'guest', 'server'), camera = reaches(c, 'guest', 'camera'), web = online(c, 'guest')
    return { name: 'Driver’s phone on the counter', title: 'The driver’s phone', paper: '#e9edf2', lines: ['KESTREL-GUEST', `IP ${addressOf(c, 'guest')}`, bad ? 'Kestrel Stock' : camera ? 'Bay camera' : web ? 'Internet only' : 'No internet', ...(bad ? ['[ Staff sign in ]'] : [])],
      text: ['Connected to KESTREL-GUEST, the visitors’ Wi-Fi.', bad ? 'The browser is showing “Kestrel Stock: staff sign in”.' : camera ? 'The stock page does not load. The bay camera still answers.' : 'Neither the stock page nor the camera answers.', web ? 'Other pages load.' : 'No other page loads either.'],
      note: bad ? 'Visitors can open the stock system.' : camera ? 'Visitors can still reach the bay camera.' : web ? 'Visitors have the internet and nothing else.' : 'Visitors have no internet.' }
  }
}

/** Where to look, what to look for, then what to do: for somebody who is stuck. */
export const HINTS: Record<'outage' | 'double' | 'uplink' | 'bench' | 'power' | 'switch' | 'router', string[]> = {
  double: [
    'Where to look: the switch console, the cable color poster and the change log. The map on the cabinet door is old.',
    'At the switch console type: show interfaces status   and: show mac address-table   Find each device that sits on the wrong network or a shut port.',
    'Stock equipment belongs on ports 1 to 5, guest Wi-Fi on 7 or 8, cameras on 9 or 10. Three leads are in the wrong place: the guest Wi-Fi, the scanner access point and the label printer.',
    'When everything works, keep it through a power cut. At the switch type: write memory',
  ],
  uplink: [
    'Where to look: the network cabinet. Is every lead plugged in?',
    'At the switch console type: show interfaces status   Port 11 is the uplink to the router, and nothing is connected to it.',
    'The router’s yellow lead goes in port 11. Then check the others: the label printer belongs on a STOCK port (1 to 5) and the guest Wi-Fi on 7 or 8.',
    'When everything works, keep it through a power cut. At the switch type: write memory',
  ],
  outage: [
    'Where to look: the change log, the color poster and the electrician’s work order. The map on the cabinet door is old.',
    'At the switch console type: show interfaces status   Look for a port that is “disabled”, and for a device on a port whose VLAN is wrong for it.',
    'Stock equipment belongs on ports 1 to 5 (VLAN 10), guest Wi-Fi on 7 or 8 (VLAN 20), cameras on 9 or 10 (VLAN 30). The scanner access point moved to port 3 in November. Move the leads to match.',
    'When everything works, keep it through a power cut. At the switch type: write memory',
  ],
  bench: [
    'Where to look: the work order in the tray and the address plan on the cabinet door.',
    'Plug each new lead into a free switch port. At the switch type: configure terminal, then interface gi0/<port>, then switchport access vlan 10 (printer and access point) or 30 (camera), then switchport port-security',
    'Give each new device a fixed address from .20 to .99 that is not taken, mask 255.255.255.0, gateway .1. Use the device’s own setup screen.',
    'Shut every port with nothing on it: interface gi0/<port>, then shutdown. Then type: end, then write memory',
  ],
  power: [
    'Where to look: the battery box (UPS), its lamps and the work order. It beeps before the room goes dark.',
    'The camera was moved this morning and the switch never saved it. At the switch type: write memory   before the switch loses power.',
    'Do not pull power from anything running. Shut the server down first, then switch the switch off, then change the worn battery for the spare on the shelf.',
    'Turn the UPS back on, start the switch and the server, and check the label printer, scanners and camera.',
  ],
  switch: [
    'Where to look: the work order in the tray and the switch plan on the wall by the cabinet. Then type show vlan brief at the switch to see what a new switch has.',
    'At the switch type: configure terminal   Make each network first: vlan 10, then name STOCK, and the same for the other two. Then set the ports, several at once: interface range gi0/1-4, switchport mode access, switchport access vlan 10. The router’s port is: switchport mode trunk',
    'Plug in the leads whose labels you can read. For the others, take the cable tracer, clip it on a device’s wall socket and find the warble at the patch panel. Then add switchport port-security to every device’s port.',
    'Name the switch with hostname sw-bay. Shut the ports nobody uses with interface range and shutdown. Then type: end, then write memory',
  ],
  router: [
    'Where to look: the work order and the address plan. Then open the router’s window on the laptop and type show access-lists and show ip interface. Read the list from the top, as the router does. The first line that fits decides.',
    'Start with the visitors. In their list, the lines that deny the way to STOCK and to CAMERAS have to come before the line that permits the rest. “no 10” removes a line, and “permit ip any any” puts one at the end.',
    'The cameras need a list on gi0/0.30, on the way in. It permits only two things: the camera’s answers to the office PC (tcp, from port 554, “established”), and the request for an address (udp any eq bootpc any eq bootps). The unwritten deny at the end stops the rest.',
    'STOCK needs a list too. Permit tcp from host 192.168.10.21 to host 192.168.30.61 eq 554, deny 192.168.10.0 0.0.0.255 to 192.168.30.0 0.0.0.255, then permit ip any any. Put it on gi0/0.10 with ip access-group and in. Test from the notebook, then type: write memory',
  ],
}
