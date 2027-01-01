/**
 * Web pages, sites and certificates. The web lesson's server has IIS on it; the other lessons' servers do not, and answer
 * Get-Website as a server without IIS does.
 */
import { company, type Server } from './model'
import { text, type Cmdlet, type Obj } from './shell'

export const withIis = (): Server => { const server = company(); return { ...server, features: [...server.features, 'Web-Server'] } }

/** The layout is that of Microsoft's example for Get-Website. */
const site = (Name: string, ID: number, path: string, Bindings: string): Obj => ({
  kind: 'Site', ref: Name, view: ['Name', 'ID', 'State', 'PhysicalPath', 'Bindings'], titles: { PhysicalPath: 'Physical Path' }, widths: [16, 2, 7, 29], left: ['ID'],
  props: { Name, ID, State: 'Started', PhysicalPath: path, Bindings },
})

/** The computer's own certificates. Only the web server has one here. */
export const certificates = (server: Server): Obj[] => (server.features.includes('Web-Server') ? [{
  kind: 'Certificate', ref: 'CN=intra.corp.example', view: ['Thumbprint', 'Subject'], widths: [41],
  heading: '   PSParentPath: Microsoft.PowerShell.Security\\Certificate::LocalMachine\\My',
  props: { Thumbprint: '0000000000PRACTICE0000000000000000000001', Subject: 'CN=intra.corp.example', NotAfter: '6/30/2027 11:59:59 PM' },
}] : [])

export const webCmdlets: Cmdlet[] = [
  {
    name: 'Invoke-WebRequest', params: ['uri'], switches: ['usebasicparsing'], use: 'Invoke-WebRequest <address> -UseBasicParsing', does: 'Asks a web server for a page and shows how it answered.',
    run({ named, loose, server, fail }): Obj[] {
      const address = text(named.uri ?? loose[0])
      const host = /^(?:https?:\/\/)?([\w.-]+)/i.exec(address)?.[1]?.toLowerCase() ?? fail('Give the address, such as https://www.microsoft.com.')
      const own = ['localhost', 'dc01', 'dc01.corp.example', 'intra.corp.example'].includes(host)
      if (own && !server.features.includes('Web-Server')) fail('Unable to connect to the remote server')
      // The practice server answers for the public addresses a lesson asks; it has no real network.
      if (!own && !/\.(com|org|net)$/.test(host)) fail(`The remote name could not be resolved: '${host}'`)
      return [{ kind: 'WebResponse', ref: address, listed: [['StatusCode', 'StatusCode'], ['StatusDescription', 'StatusDescription']], view: undefined, props: { StatusCode: 200, StatusDescription: 'OK' } }]
    },
  },
  {
    name: 'Get-Website', params: ['name'], use: 'Get-Website', does: 'Lists the sites of IIS and what each answers on.',
    run({ named, loose, server, fail }): Obj[] {
      if (!server.features.includes('Web-Server')) fail('This server has no IIS, so it has no sites. The web lesson’s server has.')
      const sites = [site('Default Web Site', 1, '%SystemDrive%\\inetpub\\wwwroot', 'http *:80:'), site('Intranet', 2, 'C:\\inetpub\\intranet', 'https *:443:intra.corp.example')]
      const name = text(named.name ?? loose[0])
      return name ? sites.filter((s) => s.ref.toLowerCase() === name.toLowerCase()) : sites
    },
  },
]
