/** Every command the practice server answers. A new one goes in one of these files, or in a new one added here. */
import { adCmdlets } from './ad'
import { fileCmdlets } from './files'
import { networkCmdlets } from './network'
import { policyCmdlets } from './policy'
import type { Call, Cmdlet, Obj } from './shell'

/** A SecureString: it prints as its type, never as what was typed. */
const hidden = (secure: string): Obj => ({ kind: 'Secure', ref: 'System.Security.SecureString', props: { Length: secure.length }, secure })

const small: Cmdlet[] = [
  { name: 'hostname', params: [], use: 'hostname', does: 'Shows the server’s name.', run: ({ print }) => print('DC01') },
  { name: 'whoami', params: [], use: 'whoami', does: 'Shows who you are signed in as.', run: ({ print }) => print('corp\\administrator') },
  { name: 'Write-Output', params: ['inputobject'], use: 'Write-Output <text>', does: 'Prints a value.', run: ({ loose, print }) => print(...loose.map(String)) },
  {
    name: 'Read-Host', params: ['prompt'], switches: ['assecurestring'], use: 'Read-Host -AsSecureString', does: 'Asks you to type a password, without showing it.',
    run(call: Call): Obj[] {
      if (!('assecurestring' in call.named)) call.fail('Only passwords are asked for here: Read-Host -AsSecureString.')
      return [hidden(call.ask().secure)]
    },
  },
  {
    name: 'ConvertTo-SecureString', params: ['string'], switches: ['asplaintext'], use: 'ConvertTo-SecureString <text> -AsPlainText -Force', does: 'Turns typed text into a password value.',
    run(call) {
      if (!('asplaintext' in call.named) || !('force' in call.named)) call.fail('Typed text needs -AsPlainText -Force.')
      return [hidden(String(call.named.string ?? call.loose[0] ?? ''))]
    },
  },
]

/** Built when first asked for: these files and the shell import each other. */
let byName: Map<string, Cmdlet> | undefined
export const all = (): Cmdlet[] => [...adCmdlets, ...fileCmdlets, ...networkCmdlets, ...policyCmdlets, ...small]
export const cmdlet = (name: string) => (byName ??= new Map(all().map((c) => [c.name.toLowerCase(), c]))).get(name)
