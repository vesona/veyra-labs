# Last Hop

One level, 10 to 15 minutes. You keep a server running while malware comes down the network towards it.

## The idea

- **Taps** (fixed sockets on the floor) send out packets. **Cables** carry them.
- A packet goes to whoever needs it: a **firewall**, a **scanner** or a **limiter** uses it to work. A packet nobody
  needs goes to the **server** and becomes credits.
- So every packet is either income or defense. That is the main choice.
- A cable tile carries a few packets a second. Too much on one run and they queue, which you can see. A second route
  or **fiber** fixes it.
- Cables may cross the malware's lanes. A **sniffer** chews the cable it walks over, so one long run is a risk.

## Devices

| Device | Job | Note |
|---|---|---|
| Firewall | short range, quick shots | cheap, good against crowds |
| Scanner | long range, heavy shot, finds hidden malware | hungry for packets |
| Limiter | slows everything near it | does no damage |

Each can be upgraded once, and set to get packets first.

## Malware

Worm (plain), bot swarm (many and weak), ransomware (slow and tough), rootkit (unseen outside a scanner's range),
sniffer (cuts cable), and a zero-day at the end that breaks into bots.

## Shape of a run

Three lanes: west, north and south. The next wave says which lane and what. The first two waves teach by doing: lay
a cable, place a firewall. Calling a wave early pays a bonus. The server has 20 integrity. You win by being up after
the last wave. Score counts integrity, kills, early calls and unspent credits.

## Code

`map.ts` the level, `sim.ts` the rules (fixed steps, seeded, no screen), `draw.ts` the canvas, `LastHop.tsx` the
controls, `bots.ts` automatic players used to test balance.
