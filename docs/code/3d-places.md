# The 3D places: models and the night office

This page covers the parts read and tidied on 12-27: the model files in `web/src/cases` and the night office's scene.
It does not yet explain the other places' own files.

## Words used here

The pictures are drawn with [three.js](https://threejs.org/docs/). A **scene** holds everything to draw. A **mesh** is
one shape with one **material** (its colour and shine). A **group** holds several meshes so they move together.
`x` is left and right, `y` is up, `z` is towards the viewer, all in metres.

A **draw** is one job sent to the graphics card. Fewer draws means a faster picture, so the parts of a model that never
move are joined into one mesh per material by `fuse`.

## Models

| Folder, in `web/src/cases` | What is in it |
| --- | --- |
| `dataprops/parts.ts` | The pieces to build with: materials (`m`), `box`, `bev`, `cyl`, `screw`, `port`, `cable`, `label` |
| `dataprops/moving.ts` | `mover`, for a part that hinges, slides or spins |
| `dataprops/servers.ts`, `hall.ts`, `security.ts` | Racks and servers; the server hall; card readers, cameras and doors |
| `equipment/machine.ts` | What a machine that carries a job can do: show a state, open, give up a part |
| `equipment/warehouse.ts`, `power-network.ts`, `office.ts`, `security.ts` | The machines themselves |

Each folder has an `index.ts` that lists what it offers. Other files import the folder (`from './dataprops'`), so a
model can move between files inside it without breaking anything.

A **prop** is a function that returns a new group. This is a whole one:

```ts
import * as THREE from 'three'
import { box, cyl, fuse, m } from './parts'

/** A two-step footstool. Its origin is the middle of its foot. */
export function footstool() {
  const g = new THREE.Group()
  box(g, [0.4, 0.03, 0.3], m.wood, 0, 0.2, 0)
  for (const x of [-0.17, 0.17]) cyl(g, 0.02, 0.2, m.steel, x, 0.1, 0)
  return { group: fuse(g) }
}
```

To try it, put it in `dataprops/hall.ts`, add its name to the `hall` line of `dataprops/index.ts`, and run
`.\vl asset footstool`. That draws it from fixed cameras and reports anything floating or sunk into the floor.

## The night office

`createNightScene` in `night/scene.ts` builds the whole office and then runs it. Read it from the top: the renderer,
the building, the lights, what a click does, the camera and walking, keys and the pointer, the finishing passes, the
quality level, and `update`, which runs for every frame (one picture).

| File, in `web/src/night` | What it does |
| --- | --- |
| `scene.ts` | Puts the parts together; walking, camera, input and the frame |
| `lights.ts` | Every lamp. A **baked** lamp is worked out once, so it costs nothing per frame |
| `actions.ts` | The steam, and what a click on a thing does |
| `passes.ts` | Effects laid over the drawn picture: rain on glass, contact shadows, glow |
| `leds.ts` | Rack lights: amber while a server is broken, green once it is well |
| `things.ts`, `room.ts`, `office.ts`, `wings.ts` | What can be clicked, the walls and the furniture |

**From a click to an action:** the pointer or the middle of your view is matched to a thing from `things.ts`; `act` in
`scene.ts` runs the `effects` entry with the same id; `update` then calls that entry's `tick` each frame.

A click effect in `actions.ts` needs a `run`, and a `tick` if it moves:

```ts
const chime = timed(1)
effects.bell = { run: chime.start, tick: (delta) => { knob.position.y = 1.19 - Math.sin(chime.step(delta) * Math.PI) * 0.018 } }
```

`timed(1)` counts one second down. `step` takes the seconds since the last frame and returns how much is left, from
1 to 0.

## Exercises

1. **Find.** Which file draws the desk phone's handset lifting? Start from its `id` in `things.ts`.
2. **Change.** Make the coffee take 12 seconds instead of 7. Check it in the app.
3. **Build.** Add the footstool above, then give it a second, lower step and check it again with `.\vl asset`.

## Checking a change

`npm --prefix web run build` finds most mistakes. Then `.\vl ui walk night` plays the office in a hidden browser. For
looks, `.\vl shots` takes pictures from named spots before and after.
