/** Access rights: the IAM operations for roles, policies and instance profiles. */
import { decide, problemIn, rolePolicies, statements, like } from './access'
import { ACCOUNT, newKeyId, now, profileArn, roleArn, type Cloud, type Policy, type Profile, type Role } from './model'
import { AwsError, NotSimulated, type Service } from './operations'
import { watchOf, type User } from './watch'

const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const text = (value: unknown) => (value === undefined ? '' : String(value))
const nobody = (message: string) => fail('NoSuchEntity', message)

const user = (cloud: Cloud, name: unknown) => watchOf(cloud).users.find((u) => u.name === (name ?? 'you')) ?? nobody(`The user with name ${text(name)} cannot be found.`)
const keyOf = (u: User, id: unknown) => u.keys.find((k) => k.id === id) ?? nobody(`The Access Key with id ${text(id)} cannot be found.`)
const userArn = (input: Record<string, unknown>) => `arn:aws:iam::${ACCOUNT}:user/${text(input.UserName || 'you')}`
/** Without its own key the laptop could do nothing more, which is not played out here. */
const notYourOwn = (u: User) => { if (u.name === 'you') throw new NotSimulated('Turning off or deleting the key that this laptop is signed in with') }

const role = (cloud: Cloud, name: unknown) => cloud.roles.find((r) => r.name === name) ?? nobody(`The role with name ${text(name)} cannot be found.`)
const policy = (cloud: Cloud, arn: unknown) => cloud.policies.find((p) => p.arn === arn) ?? nobody(`Policy ${text(arn)} does not exist or is not attachable.`)
const profile = (cloud: Cloud, name: unknown) => cloud.profiles.find((p) => p.name === name) ?? nobody(`Instance Profile ${text(name)} cannot be found.`)

/** The document as it was sent, once it is one that can be used. */
function documentFrom(value: unknown, wants: 'identity' | 'trust') {
  const document = text(value), problem = problemIn(document, wants)
  if (problem && 'not' in problem) throw new NotSimulated(`${problem.not} in a policy`)
  if (problem) fail('MalformedPolicyDocument', problem.wrong === 'json' ? 'This policy contains invalid Json' : problem.wrong)
  return document
}
const parsed = (document: string) => JSON.parse(document)
const nameFrom = (value: unknown, key: string) => {
  const name = text(value)
  if (!/^[\w+=,.@-]+$/.test(name)) fail('ValidationError', `The specified value for ${key} is invalid. It must contain only alphanumeric characters and/or the following: +=,.@_-`)
  return name
}

const roleView = (r: Role) => ({ Path: '/', RoleName: r.name, RoleId: r.id, Arn: roleArn(r), CreateDate: r.created, AssumeRolePolicyDocument: parsed(r.trust), ...(r.description ? { Description: r.description } : {}), MaxSessionDuration: 3600 })
const profileView = (cloud: Cloud, p: Profile) => ({ Path: '/', InstanceProfileName: p.name, InstanceProfileId: p.id, Arn: profileArn(p), CreateDate: p.created, Roles: p.roles.map((n) => roleView(role(cloud, n))) })
const policyView = (cloud: Cloud, p: Policy) => ({
  PolicyName: p.name, PolicyId: p.id, Arn: p.arn, Path: '/', DefaultVersionId: p.current, AttachmentCount: cloud.roles.filter((r) => r.attached.includes(p.arn)).length, PermissionsBoundaryUsageCount: 0, IsAttachable: true,
  ...(p.description ? { Description: p.description } : {}), CreateDate: p.created, UpdateDate: p.versions.at(-1)!.created,
})
const versionView = (p: Policy, v: Policy['versions'][number], document = false) => ({ ...(document ? { Document: parsed(v.document) } : {}), VersionId: v.id, IsDefaultVersion: v.id === p.current, CreateDate: v.created })
const own = (p: Policy) => { if (p.aws) fail('AccessDenied', `User: arn:aws:iam::${ACCOUNT}:user/you is not authorized to perform this action on resource: policy ${p.arn}`); return p }
const versionOf = (p: Policy, id: unknown) => p.versions.find((v) => v.id === id) ?? nobody(`Policy ${p.arn} version ${text(id)} does not exist or is not attachable.`)

const roles = (input: Record<string, unknown>) => `arn:aws:iam::${ACCOUNT}:role/${text(input.RoleName)}`
const policies = (input: Record<string, unknown>) => text(input.PolicyArn) || `arn:aws:iam::${ACCOUNT}:policy/${text(input.PolicyName)}`

export const iam: Service = {
  ListUsers: { run: ({ cloud }) => ({ Users: watchOf(cloud).users.map((u) => ({ Path: '/', UserName: u.name, UserId: u.id, Arn: `arn:aws:iam::${ACCOUNT}:user/${u.name}`, CreateDate: u.created })) }) },
  ListAccessKeys: { resource: userArn, run: ({ cloud }, input) => { const u = user(cloud, input.UserName); return { AccessKeyMetadata: u.keys.map((k) => ({ UserName: u.name, AccessKeyId: k.id, Status: k.status, CreateDate: k.created })) } } },
  GetAccessKeyLastUsed: { run: ({ cloud }, input) => {
    const u = watchOf(cloud).users.find((x) => x.keys.some((k) => k.id === input.AccessKeyId)) ?? nobody(`The Access Key with id ${text(input.AccessKeyId)} cannot be found.`)
    const used = keyOf(u, input.AccessKeyId).lastUsed
    return { UserName: u.name, AccessKeyLastUsed: { ...(used ? { LastUsedDate: used.date } : {}), ServiceName: used?.service ?? 'N/A', Region: used?.region ?? 'N/A' } }
  } },
  CreateAccessKey: { resource: userArn, run: ({ cloud }, input) => {
    const u = user(cloud, input.UserName)
    if (u.keys.length >= 2) fail('LimitExceeded', 'Cannot exceed quota for AccessKeysPerUser: 2')
    const key = { id: newKeyId(cloud, 'AKIA').slice(0, 20), status: 'Active' as const, created: now(cloud) }
    u.keys.push(key)
    return { AccessKey: { UserName: u.name, AccessKeyId: key.id, Status: key.status, SecretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', CreateDate: key.created } }
  } },
  UpdateAccessKey: { resource: userArn, run: ({ cloud }, input) => {
    const u = user(cloud, input.UserName), key = keyOf(u, input.AccessKeyId)
    if (input.Status !== 'Active' && input.Status !== 'Inactive') fail('ValidationError', "The value at 'status' failed to satisfy constraint: Member must satisfy enum value set: [Active, Inactive]")
    if (input.Status === 'Inactive') notYourOwn(u)
    key.status = input.Status as 'Active' | 'Inactive'
    return undefined
  } },
  DeleteAccessKey: { resource: userArn, run: ({ cloud }, input) => { const u = user(cloud, input.UserName), key = keyOf(u, input.AccessKeyId); notYourOwn(u); u.keys = u.keys.filter((k) => k !== key); return undefined } },
  ListRoles: { run: ({ cloud }) => ({ Roles: cloud.roles.map(roleView) }) },
  GetRole: { resource: roles, run: ({ cloud }, input) => ({ Role: { ...roleView(role(cloud, input.RoleName)), RoleLastUsed: {} } }) },
  CreateRole: { resource: roles, run: ({ cloud }, input) => {
    const name = nameFrom(input.RoleName, 'roleName'), trust = documentFrom(input.AssumeRolePolicyDocument, 'trust')
    if (cloud.roles.some((r) => r.name.toLowerCase() === name.toLowerCase())) fail('EntityAlreadyExists', `Role with name ${name} already exists.`)
    const r: Role = { name, id: newKeyId(cloud, 'AROA'), trust, description: text(input.Description), inline: {}, attached: [], created: now(cloud) }
    cloud.roles.push(r)
    return { Role: roleView(r) }
  } },
  DeleteRole: { resource: roles, run: ({ cloud }, input) => {
    const r = role(cloud, input.RoleName)
    if (cloud.profiles.some((p) => p.roles.includes(r.name))) fail('DeleteConflict', 'Cannot delete entity, must remove roles from instance profile first.')
    if (r.attached.length) fail('DeleteConflict', 'Cannot delete entity, must detach all policies first.')
    if (Object.keys(r.inline).length) fail('DeleteConflict', 'Cannot delete entity, must delete policies first.')
    cloud.roles = cloud.roles.filter((x) => x !== r)
    return undefined
  } },
  UpdateAssumeRolePolicy: { resource: roles, run: ({ cloud }, input) => { role(cloud, input.RoleName).trust = documentFrom(input.PolicyDocument, 'trust'); return undefined } },

  ListAttachedRolePolicies: { resource: roles, run: ({ cloud }, input) => ({ AttachedPolicies: role(cloud, input.RoleName).attached.map((arn) => ({ PolicyName: policy(cloud, arn).name, PolicyArn: arn })) }) },
  AttachRolePolicy: { resource: roles, run: ({ cloud }, input) => {
    const r = role(cloud, input.RoleName), p = policy(cloud, input.PolicyArn)
    if (!r.attached.includes(p.arn)) r.attached.push(p.arn)
    return undefined
  } },
  DetachRolePolicy: { resource: roles, run: ({ cloud }, input) => {
    const r = role(cloud, input.RoleName)
    if (!r.attached.includes(text(input.PolicyArn))) nobody(`Policy ${text(input.PolicyArn)} was not found.`)
    r.attached = r.attached.filter((a) => a !== input.PolicyArn)
    return undefined
  } },
  ListRolePolicies: { resource: roles, run: ({ cloud }, input) => ({ PolicyNames: Object.keys(role(cloud, input.RoleName).inline) }) },
  GetRolePolicy: { resource: roles, run: ({ cloud }, input) => {
    const r = role(cloud, input.RoleName), document = r.inline[text(input.PolicyName)] ?? nobody(`The role policy with name ${text(input.PolicyName)} cannot be found.`)
    return { RoleName: r.name, PolicyName: text(input.PolicyName), PolicyDocument: parsed(document) }
  } },
  PutRolePolicy: { resource: roles, run: ({ cloud }, input) => {
    const r = role(cloud, input.RoleName), name = nameFrom(input.PolicyName, 'policyName')
    r.inline[name] = documentFrom(input.PolicyDocument, 'identity')
    return undefined
  } },
  DeleteRolePolicy: { resource: roles, run: ({ cloud }, input) => {
    const r = role(cloud, input.RoleName)
    if (!(text(input.PolicyName) in r.inline)) nobody(`The role policy with name ${text(input.PolicyName)} cannot be found.`)
    delete r.inline[text(input.PolicyName)]
    return undefined
  } },

  ListPolicies: { run: ({ cloud }, input) => {
    const scope = text(input.Scope || 'All')
    return { Policies: cloud.policies.filter((p) => (scope === 'All' || p.aws === (scope === 'AWS')) && (!input.OnlyAttached || cloud.roles.some((r) => r.attached.includes(p.arn)))).map((p) => policyView(cloud, p)) }
  } },
  GetPolicy: { resource: policies, run: ({ cloud }, input) => ({ Policy: policyView(cloud, policy(cloud, input.PolicyArn)) }) },
  GetPolicyVersion: { resource: policies, run: ({ cloud }, input) => { const p = policy(cloud, input.PolicyArn); return { PolicyVersion: versionView(p, versionOf(p, input.VersionId), true) } } },
  ListPolicyVersions: { resource: policies, run: ({ cloud }, input) => { const p = policy(cloud, input.PolicyArn); return { Versions: [...p.versions].reverse().map((v) => versionView(p, v)) } } },
  CreatePolicy: { resource: policies, run: ({ cloud }, input) => {
    const name = nameFrom(input.PolicyName, 'policyName'), document = documentFrom(input.PolicyDocument, 'identity'), arn = `arn:aws:iam::${ACCOUNT}:policy/${name}`
    if (cloud.policies.some((p) => p.arn === arn)) fail('EntityAlreadyExists', `A policy called ${name} already exists. Duplicate names are not allowed.`)
    const created = now(cloud), p: Policy = { arn, name, id: newKeyId(cloud, 'ANPA'), aws: false, description: text(input.Description), versions: [{ id: 'v1', document, created }], current: 'v1', created }
    cloud.policies.push(p)
    return { Policy: policyView(cloud, p) }
  } },
  CreatePolicyVersion: { resource: policies, run: ({ cloud }, input) => {
    const p = own(policy(cloud, input.PolicyArn)), document = documentFrom(input.PolicyDocument, 'identity')
    if (p.versions.length >= 5) fail('LimitExceeded', 'A managed policy can have up to 5 versions. Before you create a new version, you must delete an existing version.')
    cloud.made++
    const v = { id: `v${Math.max(...p.versions.map((x) => Number(x.id.slice(1)))) + 1}`, document, created: now(cloud) }
    p.versions.push(v)
    if (input.SetAsDefault) p.current = v.id
    return { PolicyVersion: versionView(p, v) }
  } },
  SetDefaultPolicyVersion: { resource: policies, run: ({ cloud }, input) => { const p = own(policy(cloud, input.PolicyArn)); p.current = versionOf(p, input.VersionId).id; return undefined } },
  DeletePolicyVersion: { resource: policies, run: ({ cloud }, input) => {
    const p = own(policy(cloud, input.PolicyArn)), v = versionOf(p, input.VersionId)
    if (v.id === p.current) fail('DeleteConflict', 'Cannot delete the default version of a policy.')
    p.versions = p.versions.filter((x) => x !== v)
    return undefined
  } },
  DeletePolicy: { resource: policies, run: ({ cloud }, input) => {
    const p = own(policy(cloud, input.PolicyArn))
    if (cloud.roles.some((r) => r.attached.includes(p.arn))) fail('DeleteConflict', 'Cannot delete a policy attached to entities.')
    if (p.versions.length > 1) fail('DeleteConflict', 'This policy has more than one version. Before you delete a policy, you must delete the policy\'s versions. The default version is deleted with the policy.')
    cloud.policies = cloud.policies.filter((x) => x !== p)
    return undefined
  } },

  ListInstanceProfiles: { run: ({ cloud }) => ({ InstanceProfiles: cloud.profiles.map((p) => profileView(cloud, p)) }) },
  GetInstanceProfile: { run: ({ cloud }, input) => ({ InstanceProfile: profileView(cloud, profile(cloud, input.InstanceProfileName)) }) },
  ListInstanceProfilesForRole: { resource: roles, run: ({ cloud }, input) => { const r = role(cloud, input.RoleName); return { InstanceProfiles: cloud.profiles.filter((p) => p.roles.includes(r.name)).map((p) => profileView(cloud, p)) } } },
  CreateInstanceProfile: { run: ({ cloud }, input) => {
    const name = nameFrom(input.InstanceProfileName, 'instanceProfileName')
    if (cloud.profiles.some((p) => p.name === name)) fail('EntityAlreadyExists', `Instance Profile ${name} already exists.`)
    const p: Profile = { name, id: newKeyId(cloud, 'AIPA'), roles: [], created: now(cloud) }
    cloud.profiles.push(p)
    return { InstanceProfile: profileView(cloud, p) }
  } },
  DeleteInstanceProfile: { run: ({ cloud }, input) => {
    const p = profile(cloud, input.InstanceProfileName)
    if (p.roles.length) fail('DeleteConflict', 'Cannot delete entity, must remove roles from instance profile first.')
    cloud.profiles = cloud.profiles.filter((x) => x !== p)
    return undefined
  } },
  AddRoleToInstanceProfile: { run: ({ cloud }, input) => {
    const p = profile(cloud, input.InstanceProfileName), r = role(cloud, input.RoleName)
    if (p.roles.length) fail('LimitExceeded', 'Cannot exceed quota for InstanceSessionsPerInstanceProfile: 1')
    p.roles.push(r.name)
    return undefined
  } },
  RemoveRoleFromInstanceProfile: { run: ({ cloud }, input) => {
    const p = profile(cloud, input.InstanceProfileName)
    if (!p.roles.includes(text(input.RoleName))) nobody(`Role ${text(input.RoleName)} in Instance Profile ${p.name} cannot be found.`)
    p.roles = []
    return undefined
  } },

  /** Asks what a role's own policies say, without doing anything. As on AWS, a bucket's policy has no say in it. */
  SimulatePrincipalPolicy: { run: ({ cloud }, input) => {
    const arn = text(input.PolicySourceArn), r = cloud.roles.find((x) => roleArn(x) === arn) ?? fail('NoSuchEntity', `The entity ${arn} cannot be found.`)
    const resources = input.ResourceArns as string[] | undefined
    return { EvaluationResults: ((input.ActionNames ?? []) as string[]).flatMap((action) => (resources?.length ? resources : ['*']).map((resource) => {
      if (!/^[a-z0-9-]+:\w+$/i.test(action)) fail('InvalidInput', `Invalid Entry: ActionNames ${action}`)
      const verdict = decide(cloud, { caller: { kind: 'role', role: r, session: 'simulation' }, action, resource })
      const matched = rolePolicies(cloud, r).filter((p) => statements(p.text).some((s) => s.Effect === (verdict === 'explicitDeny' ? 'Deny' : 'Allow') && [s.Action ?? []].flat().some((a) => like(a, action, true)) && [s.Resource ?? []].flat().some((x) => like(x, resource))))
      return { EvalActionName: action, EvalResourceName: resource, EvalDecision: verdict, MatchedStatements: verdict === 'implicitDeny' ? [] : matched.map((p) => ({ SourcePolicyId: p.id, SourcePolicyType: 'IAM Policy' })), MissingContextValues: [] }
    })) }
  } },
}
