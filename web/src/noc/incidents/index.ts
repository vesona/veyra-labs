/** The incidents, in the order they are offered. A new one is a file here and a line in this list. */
import { blackhole } from './blackhole'
import { dark } from './dark'
import type { Incident } from './engine'
import { flapping } from './flapping'
import { newName } from './newname'

/** Each has facts of its own, which only its own functions read. */
export const INCIDENTS = [flapping, blackhole, newName, dark] as unknown as Incident[]
