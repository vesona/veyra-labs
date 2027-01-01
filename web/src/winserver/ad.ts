/** The Active Directory cmdlets. Parameter names and behaviour follow Microsoft's ActiveDirectory module. */
import { DOMAIN, ROOT, USERS, dnOf, findGroup, findUser, type Group, type Scope, type Server, type User } from './model'
import { many, text, type Call, type Cmdlet, type Obj, type Value } from './shell'

/** Made from the object's own id, so it stays the same from one command to the next. */
const hex = (seed: string, length: number) => {
  let out = ''
  for (let part = 0; out.length < length; part++) {
    let hash = 2166136261 ^ part
    for (const c of seed) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
    out += (hash >>> 0).toString(16).padStart(8, '0')
  }
  return out.slice(0, length)
}
export const guid = (id: string) => hex(id, 32).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
const sid = (id: string) => `S-1-5-21-1004336348-1177238915-682003330-${1000 + (parseInt(hex(id, 6), 16) % 90000)}`

const userProps = (s: Server, u: User, extra: string[] = []): Obj => {
  const all: Record<string, unknown> = {
    DistinguishedName: dnOf(u), Enabled: u.enabled, GivenName: u.given, Name: u.name, ObjectClass: 'user', ObjectGUID: guid(u.id),
    SamAccountName: u.sam, SID: sid(u.id), Surname: u.surname, UserPrincipalName: u.upn,
  }
  const more: Record<string, unknown> = {
    Department: u.department, Title: u.title, Description: u.description, DisplayName: u.name, LockedOut: u.locked,
    PasswordExpired: u.mustChange, MemberOf: s.groups.filter((g) => g.name !== 'Domain Users' && g.members.includes(u.sam)).map((g) => dnOf(g)),
  }
  for (const name of extra) for (const [k, v] of Object.entries(more)) if (name === '*' || name.toLowerCase() === k.toLowerCase()) all[k] = v
  return { kind: 'ADUser', ref: u.sam, props: all }
}
const groupObj = (g: Group): Obj => ({
  kind: 'ADGroup', ref: g.name,
  props: { DistinguishedName: dnOf(g), GroupCategory: 'Security', GroupScope: g.scope, Name: g.name, ObjectClass: 'group', ObjectGUID: guid(g.name), SamAccountName: g.name, SID: sid(g.name) },
})
/** An account or group as the two membership cmdlets list it. */
const listed = (s: Server, name: string): Obj => {
  const u = findUser(s, name), g = u ? undefined : findGroup(s, name)!
  const id = u?.id ?? g!.name
  return {
    kind: 'ADMember', ref: name,
    props: { distinguishedName: dnOf(u ?? g!), name: u?.name ?? g!.name, objectClass: u ? 'user' : 'group', objectGUID: guid(id), SamAccountName: u?.sam ?? g!.name, SID: sid(id) },
  }
}

const noObject = (call: Call, who: string) => call.fail(`Cannot find an object with identity: '${who}' under: '${ROOT}'.`)

/**
 * The account a typed value names. -Identity takes a sign-in name, distinguished name, GUID or SID, not the full name;
 * an object from a pipe is the account itself.
 */
function account(s: Server, value: Value): User | undefined {
  const found = findUser(s, text(value))
  if (!found || typeof value !== 'string') return found
  const typed = value.toLowerCase()
  return typed === found.name.toLowerCase() && typed !== found.sam.toLowerCase() ? undefined : found
}

/** The users a command is about: piped in, or named by -Identity. */
function users(call: Call): User[] {
  const given = call.named.identity ?? (call.input ? undefined : call.loose[0])
  const named: Value[] = given === undefined ? call.input ?? [] : many(given)
  if (!named.length) call.fail('Name the account with -Identity.')
  return named.map((n) => account(call.server, n) ?? noObject(call, text(n)))
}
const oneGroup = (call: Call, value: Value) => findGroup(call.server, text(value)) ?? noObject(call, text(value))

/** An account or group name, as one that can be put in a group. */
const member = (call: Call, value: Value) => account(call.server, value)?.sam ?? findGroup(call.server, text(value))?.name ?? noObject(call, text(value))

const boolean = (value: Value) => value === true || text(value).toLowerCase() === 'true' || text(value) === '1'

/** Whether a password meets the usual domain rules: long enough and of three kinds, without the person's name. */
export function strength(password: string, length: number, name: string): 'strong' | 'weak' {
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter((k) => k.test(password)).length
  return password.length >= Math.max(length, 6) && kinds >= 3 && !name.toLowerCase().split(/[\s.]+/).some((part) => part.length > 2 && password.toLowerCase().includes(part)) ? 'strong' : 'weak'
}

const secure = (call: Call, value: Value): string => {
  if (typeof value === 'object' && value && 'secure' in value && value.secure !== undefined) return value.secure
  return call.fail('Cannot convert the text to type "System.Security.SecureString". Use (Read-Host -AsSecureString).')
}

const tooSimple = 'The password does not meet the length, complexity, or history requirement of the domain.'

/** The values New-ADUser and Set-ADUser both take. */
function describe(user: User, named: Call['named']) {
  const set = (key: 'given' | 'surname' | 'upn' | 'department' | 'title' | 'description', from: string) => { if (from in named) user[key] = text(named[from]) || undefined }
  set('given', 'givenname'); set('surname', 'surname'); set('upn', 'userprincipalname'); set('department', 'department'); set('title', 'title'); set('description', 'description')
  if ('changepasswordatlogon' in named) user.mustChange = boolean(named.changepasswordatlogon)
}
const described = ['givenname', 'surname', 'userprincipalname', 'department', 'title', 'description', 'displayname', 'changepasswordatlogon']

const container = (call: Call, value: Value) => {
  const wanted = text(value)
  return [...call.server.ous, USERS].find((o) => o.toLowerCase() === wanted.toLowerCase()) ?? call.fail(`Directory object not found: '${wanted}'. Get-ADOrganizationalUnit -Filter * lists the units.`)
}

const inside = (where: string, base: Value) => base === undefined || where.toLowerCase().endsWith(text(base).toLowerCase())

export const adCmdlets: Cmdlet[] = [
  {
    name: 'Get-ADUser', params: ['identity', 'filter', 'searchbase', 'properties'], use: 'Get-ADUser -Filter *', does: 'Lists user accounts. -Identity names one; -Properties * shows more.',
    run(call) {
      const extra = many(call.named.properties).map(text)
      const who = call.named.identity ?? call.loose[0]
      if (who !== undefined) return [userProps(call.server, account(call.server, who) ?? noObject(call, text(who)), extra)]
      if (!('filter' in call.named)) call.fail('Give -Identity <name> or -Filter *.')
      return call.server.users.filter((u) => inside(dnOf(u), call.named.searchbase))
        .filter((u) => call.passes(userProps(call.server, u, ['*'])))
        .map((u) => userProps(call.server, u, extra))
    },
  },
  {
    name: 'New-ADUser', params: ['name', 'samaccountname', 'path', 'accountpassword', 'enabled', ...described], use: 'New-ADUser -Name <name>',
    does: 'Creates a user. -SamAccountName, -Path (the unit), -AccountPassword, -Enabled $true, -ChangePasswordAtLogon $true.',
    run(call) {
      const name = text(call.named.name ?? call.loose[0])
      if (!name) call.fail('Give the name with -Name.')
      const sam = text(call.named.samaccountname) || name
      const where = 'path' in call.named ? container(call, call.named.path) : USERS
      if (findUser(call.server, sam)) call.fail('The specified account already exists')
      if (call.server.users.some((u) => u.name.toLowerCase() === name.toLowerCase() && u.ou === where)) call.fail('An attempt was made to add an object to the directory with a name that is already in use')
      if (sam.length > 20 || /["/\\[\]:;|=,+*?<>@]/.test(sam)) call.fail('The name provided is not a properly formed account name')
      const password = 'accountpassword' in call.named ? strength(secure(call, call.named.accountpassword), call.server.minPasswordLength, name) : undefined
      // New-ADUser leaves the user principal name empty unless -UserPrincipalName gives one.
      const user: User = { id: `u-${call.server.next++}`, sam, name, ou: where, enabled: false, mustChange: false, locked: false }
      describe(user, call.named)
      if (password === 'strong') user.password = password
      // An account is only enabled when it has a password that was accepted.
      user.enabled = boolean(call.named.enabled) && !!user.password
      call.server.users.push(user)
      call.server.groups.find((g) => g.name === 'Domain Users')!.members.push(sam)
      if (password === 'weak') call.print(`New-ADUser : ${tooSimple}`, 'The account was created, but it is disabled and has no password.')
      else if (boolean(call.named.enabled) && !user.password) call.print(`New-ADUser : ${tooSimple}`, 'The account was created, but it is disabled.')
    },
  },
  {
    name: 'Set-ADUser', params: ['identity', 'enabled', ...described], use: 'Set-ADUser <user>', does: 'Changes an account, for example -ChangePasswordAtLogon $true or -Department Accounts.',
    run(call) {
      for (const user of users(call)) {
        describe(user, call.named)
        if ('enabled' in call.named) user.enabled = boolean(call.named.enabled) && (!!user.password || call.fail(tooSimple))
      }
    },
  },
  {
    name: 'Set-ADAccountPassword', params: ['identity', 'newpassword', 'oldpassword'], switches: ['reset'], use: 'Set-ADAccountPassword <user> -Reset', does: 'Sets a new password. It asks for it on the next line.',
    run(call) {
      for (const user of users(call)) {
        const typed = 'newpassword' in call.named ? secure(call, call.named.newpassword) : secure(call, call.ask())
        if (strength(typed, call.server.minPasswordLength, user.name) === 'weak') call.fail(tooSimple)
        user.password = 'strong'
      }
    },
  },
  ...(['Enable', 'Disable', 'Unlock'] as const).map((verb): Cmdlet => ({
    name: `${verb}-ADAccount`, params: ['identity'], use: `${verb}-ADAccount <user>`, does: `${verb}s an account.`,
    run(call) {
      for (const user of users(call)) {
        if (verb === 'Unlock') user.locked = false
        else if (verb === 'Disable') user.enabled = false
        else user.enabled = !!user.password || call.fail(tooSimple)
      }
    },
  })),
  {
    name: 'Search-ADAccount', params: [], switches: ['lockedout', 'accountdisabled'], use: 'Search-ADAccount -AccountDisabled', does: 'Lists disabled accounts, or locked out ones with -LockedOut.',
    run: (call) => call.server.users.filter((u) => ('lockedout' in call.named ? u.locked : 'accountdisabled' in call.named ? !u.enabled : false)).map((u) => userProps(call.server, u)),
  },
  {
    name: 'Remove-ADUser', params: ['identity'], use: 'Remove-ADUser <user>', does: 'Deletes an account.',
    run(call) {
      for (const user of users(call)) {
        if (user.sam === 'administrator') call.fail('The built-in Administrator account cannot be deleted.')
        const groups = call.server.groups.filter((g) => g.members.includes(user.sam))
        for (const g of groups) g.members = g.members.filter((m) => m !== user.sam)
        call.server.users = call.server.users.filter((u) => u !== user)
        call.server.deleted.push({ user, groups: groups.map((g) => g.name) })
      }
    },
  },
  {
    name: 'Get-ADGroup', params: ['identity', 'filter', 'searchbase', 'properties'], use: 'Get-ADGroup -Filter *', does: 'Lists groups.',
    run(call) {
      const who = call.named.identity ?? call.loose[0]
      if (who !== undefined) return [groupObj(oneGroup(call, who))]
      if (!('filter' in call.named)) call.fail('Give -Identity <name> or -Filter *.')
      return call.server.groups.filter((g) => inside(dnOf(g), call.named.searchbase)).map(groupObj).filter(call.passes)
    },
  },
  {
    name: 'New-ADGroup', params: ['name', 'groupscope', 'groupcategory', 'path', 'samaccountname', 'description'], use: 'New-ADGroup <name> -GroupScope Global', does: 'Creates a group. The scope is Global, DomainLocal or Universal.',
    run(call) {
      const name = text(call.named.name ?? call.loose[0])
      const scope = (['Global', 'DomainLocal', 'Universal'] as Scope[]).find((s) => s.toLowerCase() === text(call.named.groupscope ?? call.loose[call.named.name === undefined ? 1 : 0]).toLowerCase())
      if (!name || !scope) call.fail('Give -Name and -GroupScope (Global, DomainLocal or Universal).')
      if (findGroup(call.server, name) || findUser(call.server, name)) call.fail('The specified group already exists')
      call.server.groups.push({ name, scope: scope!, members: [], ou: 'path' in call.named ? container(call, call.named.path) : USERS })
    },
  },
  {
    name: 'Get-ADGroupMember', params: ['identity'], switches: ['recursive'], use: 'Get-ADGroupMember <group>', does: 'Lists who is in a group.',
    run(call) {
      const g = oneGroup(call, call.named.identity ?? call.loose[0] ?? call.input?.[0])
      return g.members.map((m) => listed(call.server, m))
    },
  },
  ...(['Add', 'Remove'] as const).map((verb): Cmdlet => ({
    name: `${verb}-ADGroupMember`, params: ['identity', 'members'], use: `${verb}-ADGroupMember <group> -Members <names>`, does: `${verb}s accounts or groups ${verb === 'Add' ? 'to' : 'from'} a group.`,
    run(call) {
      const g = oneGroup(call, call.named.identity ?? call.loose[0] ?? (call.named.members === undefined ? undefined : call.input?.[0]))
      const given = many(call.named.members ?? call.loose[call.named.identity === undefined ? 1 : 0] ?? call.input)
      if (!given.length) call.fail('Name who with -Members.')
      for (const each of given.map((v) => member(call, v))) {
        const inner = findGroup(call.server, each)
        if (verb === 'Add' && inner && g.scope === 'Global' && inner.scope !== 'Global') call.fail('A global group cannot have a domain local or universal group as a member.')
        if (verb === 'Add' && inner && g.scope === 'Universal' && inner.scope === 'DomainLocal') call.fail('A universal group cannot have a domain local group as a member.')
        g.members = verb === 'Add' ? [...g.members.filter((m) => m !== each), each] : g.members.filter((m) => m !== each)
      }
    },
  })),
  ...(['Add', 'Remove'] as const).map((verb): Cmdlet => ({
    name: `${verb}-ADPrincipalGroupMembership`, params: ['identity', 'memberof'], use: `${verb}-ADPrincipalGroupMembership <user> -MemberOf <groups>`, does: `${verb}s one account ${verb === 'Add' ? 'to' : 'from'} several groups.`,
    run(call) {
      const groups = many(call.named.memberof ?? call.loose[call.named.identity === undefined ? 1 : 0]).map((v) => oneGroup(call, v))
      if (!groups.length) call.fail('Name the groups with -MemberOf.')
      for (const user of users(call)) for (const g of groups) {
        if (verb === 'Remove' && g.name === 'Domain Users') call.fail("The user cannot be removed from a group because the group is currently the user's primary group.")
        g.members = verb === 'Add' ? [...g.members.filter((m) => m !== user.sam), user.sam] : g.members.filter((m) => m !== user.sam)
      }
    },
  })),
  {
    name: 'Get-ADPrincipalGroupMembership', params: ['identity'], use: 'Get-ADPrincipalGroupMembership <user>', does: 'Lists the groups an account is in.',
    run: (call) => users(call).flatMap((u) => call.server.groups.filter((g) => g.members.includes(u.sam)).map((g): Obj => {
      const { distinguishedName, ...rest } = listed(call.server, g.name).props
      return { kind: 'ADMember', ref: g.name, props: { distinguishedName, GroupCategory: 'Security', GroupScope: g.scope, ...rest } }
    })),
  },
  {
    name: 'Get-ADOrganizationalUnit', params: ['identity', 'filter'], use: 'Get-ADOrganizationalUnit -Filter *', does: 'Lists the organizational units (folders for accounts).',
    run(call) {
      const all = call.server.ous.map((dn): Obj => ({ kind: 'ADObject', ref: dn, props: { DistinguishedName: dn, Name: /^OU=([^,]+)/.exec(dn)![1], ObjectClass: 'organizationalUnit' } }))
      const who = call.named.identity ?? call.loose[0]
      if (who !== undefined) return [all.find((o) => o.ref.toLowerCase() === text(who).toLowerCase()) ?? noObject(call, text(who))]
      return all.filter(call.passes)
    },
  },
  {
    name: 'New-ADOrganizationalUnit', params: ['name', 'path', 'protectedfromaccidentaldeletion'], use: 'New-ADOrganizationalUnit <name> -Path <unit>', does: 'Creates an organizational unit.',
    run(call) {
      const name = text(call.named.name ?? call.loose[0])
      const under = 'path' in call.named && text(call.named.path).toLowerCase() !== ROOT.toLowerCase() ? container(call, call.named.path) : ROOT
      if (!name) call.fail('Give -Name.')
      if (call.named.protectedfromaccidentaldeletion === '') call.fail("Missing an argument for parameter 'ProtectedFromAccidentalDeletion'. It takes $true or $false.")
      if (call.server.ous.some((o) => o.toLowerCase() === `ou=${name},${under}`.toLowerCase())) call.fail('An attempt was made to add an object to the directory with a name that is already in use')
      call.server.ous.push(`OU=${name},${under}`)
    },
  },
  {
    name: 'Move-ADObject', params: ['identity', 'targetpath'], use: 'Move-ADObject <distinguished name> -TargetPath <unit>', does: 'Moves an object to another unit. It takes a distinguished name, or an object from a pipe.',
    run(call) {
      const to = container(call, call.named.targetpath ?? call.fail('Give -TargetPath.'))
      const given = call.named.identity ?? call.loose[0]
      // Move-ADObject knows objects by distinguished name or GUID only, not by account name.
      const found = given === undefined ? (call.input ?? []).map((o) => o.ref) : many(given).map(text)
      for (const name of found) {
        const target = [...call.server.users, ...call.server.groups].find((o) => dnOf(o).toLowerCase() === name.toLowerCase() || ('sam' in o && (guid(o.id) === name || (given === undefined && o.sam === name))) || (given === undefined && o.name === name))
          ?? call.server.computers.find((c) => c.name === name)
        if (!target) noObject(call, name)
        target!.ou = to
      }
    },
  },
  {
    name: 'Get-ADComputer', params: ['identity', 'filter'], use: 'Get-ADComputer -Filter *', does: 'Lists the computers in the domain.',
    run(call) {
      const all = call.server.computers.map((c): Obj => ({ kind: 'ADObject', ref: c.name, props: { DistinguishedName: dnOf(c), Name: c.name, ObjectClass: 'computer' } }))
      const who = call.named.identity ?? call.loose[0]
      return who !== undefined ? [all.find((o) => o.ref.toLowerCase() === text(who).toLowerCase()) ?? noObject(call, text(who))] : all.filter(call.passes)
    },
  },
  {
    name: 'Get-ADObject', params: ['identity', 'filter', 'searchbase', 'properties', 'ldapfilter'], switches: ['includedeletedobjects'], use: 'Get-ADObject -Filter <test> -IncludeDeletedObjects', does: 'Finds any object, deleted ones too.',
    run(call) {
      if (!('filter' in call.named)) call.fail('Give -Filter.')
      // A filter can also look at these, and -Properties shows them. A deleted object remembers where it was.
      const more = new Map<Obj, Record<string, unknown>>()
      const asked = many(call.named.properties).map((p) => text(p).toLowerCase())
      const deleted = ('includedeletedobjects' in call.named ? call.server.deleted : []).map(({ user }): Obj => ({
        kind: 'ADObject', ref: guid(user.id),
        props: { Deleted: true, DistinguishedName: `CN=${user.name}\\0ADEL:${guid(user.id)},CN=Deleted Objects,${ROOT}`, Name: `${user.name} DEL:${guid(user.id)}`, ObjectClass: 'user', ObjectGUID: guid(user.id), SamAccountName: user.sam, isDeleted: true },
      }))
      call.server.deleted.forEach(({ user }, i) => { if (deleted[i]) more.set(deleted[i], { DisplayName: user.name, LastKnownParent: user.ou, 'msDS-LastKnownRDN': user.name }) })
      const live = call.server.users.map((u): Obj => ({ kind: 'ADObject', ref: u.sam, props: { DistinguishedName: dnOf(u), Name: u.name, ObjectClass: 'user', ObjectGUID: guid(u.id), SamAccountName: u.sam, isDeleted: false } }))
      live.forEach((o) => more.set(o, { DisplayName: o.props.Name }))
      return [...live, ...deleted].filter((o) => call.passes({ ...o, props: { ...o.props, ...more.get(o) } }))
        .map((o) => ({ ...o, props: { ...o.props, ...Object.fromEntries(Object.entries(more.get(o)!).filter(([k]) => asked.includes('*') || asked.includes(k.toLowerCase()))) } }))
    },
  },
  {
    name: 'Restore-ADObject', params: ['identity', 'targetpath', 'newname'], use: 'Restore-ADObject', does: 'Brings back a deleted object, piped from Get-ADObject or named by -Identity.',
    run(call) {
      const given = call.named.identity ?? call.loose[0]
      const names = given === undefined ? (call.input ?? []).map((o) => o.ref) : many(given).map(text)
      if (!names.length) call.fail('Say which deleted object, by -Identity or through a pipe.')
      for (const name of names) {
        const found = call.server.deleted.find((d) => name === guid(d.user.id) || name.includes(`DEL:${guid(d.user.id)},`))
        if (!found) call.fail(`Cannot find a deleted object with identity: '${name}'.`)
        const { user, groups } = found!
        if ('targetpath' in call.named) user.ou = container(call, call.named.targetpath)
        call.server.deleted = call.server.deleted.filter((d) => d !== found)
        call.server.users.push(user)
        // With the Recycle Bin on, an account comes back with the memberships it had.
        for (const g of call.server.groups) if (groups.includes(g.name)) g.members.push(user.sam)
      }
    },
  },
  {
    name: 'Get-ADDomain', params: [], use: 'Get-ADDomain', does: 'Shows the domain.',
    run: () => [{ kind: 'ADObject', ref: DOMAIN, props: { DistinguishedName: ROOT, DNSRoot: DOMAIN, NetBIOSName: 'CORP', UsersContainer: USERS } }],
  },
  {
    name: 'Get-ADDefaultDomainPasswordPolicy', params: ['identity'], use: 'Get-ADDefaultDomainPasswordPolicy', does: 'Shows the domain password and lockout rules.',
    run: ({ server }) => [{ kind: 'ADObject', ref: DOMAIN, props: { ComplexityEnabled: true, LockoutDuration: span(server.lockout.duration), LockoutObservationWindow: span(server.lockout.window), LockoutThreshold: server.lockout.threshold, MinPasswordLength: server.minPasswordLength } }],
  },
  {
    name: 'Set-ADDefaultDomainPasswordPolicy', params: ['identity', 'lockoutthreshold', 'lockoutduration', 'lockoutobservationwindow', 'minpasswordlength', 'complexityenabled'], use: 'Set-ADDefaultDomainPasswordPolicy -Identity corp.example', does: 'Changes the password and lockout rules, for example -LockoutThreshold. Times look like 00:30:00.',
    run(call) {
      const who = text(call.named.identity ?? call.loose[0] ?? call.input?.[0])
      if (![DOMAIN, ROOT.toLowerCase(), 'corp'].includes(who.toLowerCase())) call.fail(`Name the domain with -Identity ${DOMAIN}.`)
      const next = { ...call.server.lockout }
      if ('lockoutthreshold' in call.named) next.threshold = Number(text(call.named.lockoutthreshold))
      if ('lockoutduration' in call.named) next.duration = minutes(call, call.named.lockoutduration)
      if ('lockoutobservationwindow' in call.named) next.window = minutes(call, call.named.lockoutobservationwindow)
      if (next.duration !== 0 && next.duration < next.window) call.fail('The LockoutDuration must be greater than or equal to the LockoutObservationWindow.')
      call.server.lockout = next
      if ('minpasswordlength' in call.named) call.server.minPasswordLength = Number(text(call.named.minpasswordlength))
    },
  },
]

const two = (n: number) => String(n).padStart(2, '0')
const span = (m: number) => `${two(Math.floor(m / 60))}:${two(m % 60)}:00`
/** A time span as typed: 00:15:00, or 0.00:15:00 with days. */
function minutes(call: Call, value: Value) {
  const found = /^(?:(\d+)\.)?(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text(value))
  if (!found) call.fail(`Give a time such as 00:15:00, not '${text(value)}'.`)
  return Number(found![1] ?? 0) * 1440 + Number(found![2]) * 60 + Number(found![3])
}
