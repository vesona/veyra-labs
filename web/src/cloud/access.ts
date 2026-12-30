/**
 * Who may do what. A request is decided the way AWS documents it for one account: any Deny that matches wins, then any
 * Allow in the caller's own policies or in the bucket's, and without one the answer is no. A bucket's public access block
 * is applied on top.
 */
import { holds, network } from './addresses'
import { ACCOUNT, roleArn, type Bucket, type Cloud, type PublicAccessBlock, type Role } from './model'

/** Who asks. `nobody` is a request without a signature, such as a browser's. */
export type Caller =
  | { kind: 'admin' }
  | { kind: 'role'; role: Role; session: string }
  | { kind: 'service'; service: string; source: string }
  | { kind: 'nobody'; ip: string }
export type Decision = 'allowed' | 'explicitDeny' | 'implicitDeny'

type OneOrMany = string | string[]
type Conditions = Record<string, Record<string, OneOrMany | boolean | number>>
export type Statement = {
  Sid?: string; Effect: 'Allow' | 'Deny'; Principal?: '*' | Record<string, OneOrMany>; NotPrincipal?: unknown
  Action?: OneOrMany; NotAction?: OneOrMany; Resource?: OneOrMany; NotResource?: OneOrMany; Condition?: Conditions
}
export type Document = { Version?: string; Statement: Statement | Statement[] }

const many = <T,>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value])
export const statements = (text: string): Statement[] => many((JSON.parse(text) as Document).Statement)

/** * stands for any text and ? for one character. */
export function like(pattern: string, text: string, anyCase = false) {
  const source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')
  return new RegExp(`^${source}$`, anyCase ? 'is' : 's').test(text)
}

/** Everything AWS knows of a request besides who, what and where. The keys are in lower case: they match in any case. */
type Facts = Record<string, string | undefined>

const operators: Record<string, (wanted: string, had: string) => boolean> = {
  StringEquals: (w, h) => w === h, StringNotEquals: (w, h) => w !== h,
  StringEqualsIgnoreCase: (w, h) => w.toLowerCase() === h.toLowerCase(), StringNotEqualsIgnoreCase: (w, h) => w.toLowerCase() !== h.toLowerCase(),
  StringLike: like, StringNotLike: (w, h) => !like(w, h),
  ArnEquals: like, ArnLike: like, ArnNotEquals: (w, h) => !like(w, h), ArnNotLike: (w, h) => !like(w, h),
  Bool: (w, h) => w.toLowerCase() === h.toLowerCase(),
  IpAddress: (w, h) => holds(w.includes('/') ? w : `${w}/32`, h), NotIpAddress: (w, h) => !holds(w.includes('/') ? w : `${w}/32`, h),
}
const isNot = (operator: string) => /Not/.test(operator)
/** The condition operators that are worked out here. */
export const knownOperator = (name: string) => name === 'Null' || name.replace(/IfExists$/, '') in operators

function conditionsHold(conditions: Conditions | undefined, facts: Facts) {
  return Object.entries(conditions ?? {}).every(([name, tests]) => Object.entries(tests).every(([key, value]) => {
    const had = facts[key.toLowerCase()], wanted = many(value as OneOrMany).map(String)
    if (name === 'Null') return wanted.some((w) => (w === 'true') === (had === undefined))
    const operator = name.replace(/IfExists$/, ''), test = operators[operator]
    if (!test) return false
    // A key the request does not have: "is not" holds, "is" does not, and IfExists lets it through.
    if (had === undefined) return isNot(operator) || name.endsWith('IfExists')
    return isNot(operator) ? wanted.every((w) => test(w, had)) : wanted.some((w) => test(w, had))
  }))
}

const covers = (s: Statement, action: string, resource: string) =>
  (s.Action !== undefined ? many(s.Action).some((a) => like(a, action, true)) : !many(s.NotAction).some((a) => like(a, action, true)))
  && (s.Resource !== undefined ? many(s.Resource).some((r) => like(r, resource)) : s.NotResource === undefined || !many(s.NotResource).some((r) => like(r, resource)))

function names(s: Statement, caller: Caller) {
  if (s.Principal === '*') return true
  const { AWS, Service } = (s.Principal ?? {}) as Record<string, OneOrMany | undefined>
  if (caller.kind === 'service') return many(Service).includes(caller.service)
  const wanted = many(AWS)
  if (wanted.includes('*')) return true
  if (caller.kind === 'nobody') return false
  // Naming the account hands the decision to its own policies, so it lets nobody in by itself.
  return caller.kind === 'role' && wanted.some((w) => w === roleArn(caller.role) || w === `arn:aws:sts::${ACCOUNT}:assumed-role/${caller.role.name}/${caller.session}`)
}
/** A Deny that names the account covers everyone in it. */
const deniesAccount = (s: Statement, caller: Caller) =>
  (caller.kind === 'role' || caller.kind === 'admin') && s.Effect === 'Deny' && typeof s.Principal === 'object' && many(s.Principal.AWS).some((w) => w === ACCOUNT || w === `arn:aws:iam::${ACCOUNT}:root`)

export function rolePolicies(cloud: Cloud, role: Role): { id: string; text: string }[] {
  return [
    ...Object.entries(role.inline).map(([id, text]) => ({ id, text })),
    ...role.attached.flatMap((arn) => {
      const policy = cloud.policies.find((p) => p.arn === arn), version = policy?.versions.find((v) => v.id === policy.current)
      return version ? [{ id: policy!.name, text: version.document }] : []
    }),
  ]
}

export type Ask = { caller: Caller; action: string; resource: string; facts?: Facts }

const factsOf = ({ caller, facts }: Ask): Facts => ({
  'aws:securetransport': 'true', 'aws:requestedregion': 'eu-west-2',
  ...(caller.kind === 'role' ? { 'aws:principalarn': roleArn(caller.role), 'aws:principalaccount': ACCOUNT, 'aws:principaltype': 'AssumedRole' } : {}),
  ...(caller.kind === 'admin' ? { 'aws:principalarn': `arn:aws:iam::${ACCOUNT}:user/you`, 'aws:principalaccount': ACCOUNT, 'aws:principaltype': 'User', 'aws:username': 'you' } : {}),
  ...(caller.kind === 'service' ? { 'aws:sourcearn': caller.source, 'aws:sourceaccount': ACCOUNT, 'aws:principalisawsservice': 'true' } : {}),
  ...(caller.kind === 'nobody' ? { 'aws:sourceip': caller.ip } : {}),
  ...facts,
})

/** Decides one request. `bucket` is the one it is about, if any, whose own policy then has a say. */
export function decide(cloud: Cloud, ask: Ask, bucket?: Bucket): Decision {
  const facts = factsOf(ask), { caller, action, resource } = ask
  const matches = (s: Statement) => covers(s, action, resource) && conditionsHold(s.Condition, facts)
  const own = caller.kind === 'role' ? rolePolicies(cloud, caller.role).flatMap((p) => statements(p.text)).filter(matches) : []
  const theirs = bucket?.policy ? statements(bucket.policy).filter((s) => (names(s, caller) || deniesAccount(s, caller)) && matches(s)) : []
  if ([...own, ...theirs].some((s) => s.Effect === 'Deny')) return 'explicitDeny'
  if (caller.kind === 'admin' || own.some((s) => s.Effect === 'Allow')) return 'allowed'
  if (!theirs.some((s) => s.Effect === 'Allow')) return 'implicitDeny'
  // A bucket whose policy is public can be shut to everyone but this account and AWS's own services.
  const shut = caller.kind === 'nobody' && !!bucket?.block?.RestrictPublicBuckets && policyIsPublic(bucket.policy!)
  return shut ? 'implicitDeny' : 'allowed'
}

const fixed = (value: string) => !/[*?]|\$\{/.test(value)
/** The condition keys that keep a policy from being public when they are held to a fixed value (S3's meaning of "public"). */
const narrowing = ['aws:sourcearn', 'aws:sourcevpc', 'aws:sourcevpce', 'aws:sourceowner', 'aws:sourceaccount', 'aws:principalorgid', 'aws:principalarn', 'aws:principalaccount', 'aws:userid', 's3:dataaccesspointarn', 's3:dataaccesspointaccount']
const narrows = (conditions: Conditions | undefined) => Object.entries(conditions ?? {}).some(([operator, tests]) =>
  !/Not|IfExists|Null/.test(operator) && Object.entries(tests).some(([key, value]) => {
    const values = many(value as OneOrMany).map(String)
    if (key.toLowerCase() === 'aws:sourceip') return operator === 'IpAddress' && values.every((v) => (network(v.includes('/') ? v : `${v}/32`)?.bits ?? 0) >= 8)
    return narrowing.includes(key.toLowerCase()) && values.every(fixed)
  }))

/** Whether S3 would call this bucket policy public. */
export const policyIsPublic = (text: string) => statements(text).some((s) =>
  s.Effect === 'Allow' && (s.Principal === '*' || many((s.Principal as Record<string, OneOrMany> | undefined)?.AWS).some((w) => !fixed(w))) && !narrows(s.Condition))

export const blockAll = (block?: PublicAccessBlock) => !!block && block.BlockPublicAcls && block.IgnorePublicAcls && block.BlockPublicPolicy && block.RestrictPublicBuckets

/**
 * What is wrong with a policy document, or nothing. `wants` says where it is going: a bucket's and a role's trust name
 * who, an identity's never does. `not` is something real that is not worked out here, so it is turned away, not ignored.
 */
export function problemIn(text: string, wants: 'identity' | 'bucket' | 'trust'): { wrong: string } | { not: string } | undefined {
  let document: Document
  try { document = JSON.parse(text) as Document } catch { return { wrong: 'json' } }
  if (!document || typeof document !== 'object' || Array.isArray(document) || !document.Statement) return { wrong: 'Missing required field Statement' }
  if (document.Version && !['2012-10-17', '2008-10-17'].includes(document.Version)) return { wrong: 'The policy must contain a valid version string' }
  for (const s of many(document.Statement)) {
    const stray = Object.keys(s).find((k) => !['Sid', 'Effect', 'Principal', 'NotPrincipal', 'Action', 'NotAction', 'Resource', 'NotResource', 'Condition'].includes(k))
    if (stray) return { wrong: `Syntax errors in policy: Unknown field ${stray}` }
    if (s.Effect !== 'Allow' && s.Effect !== 'Deny') return { wrong: `Invalid effect: ${s.Effect ?? ''}`.trimEnd() }
    if (s.Action === undefined && s.NotAction === undefined) return { wrong: 'Missing required field Action' }
    if ((wants !== 'trust') && s.Resource === undefined && s.NotResource === undefined) return { wrong: 'Missing required field Resource' }
    if (wants !== 'identity' && s.Principal === undefined && s.NotPrincipal === undefined) return { wrong: 'Missing required field Principal' }
    if (wants === 'identity' && (s.Principal !== undefined || s.NotPrincipal !== undefined)) return { wrong: 'Policy document should not specify a principal.' }
    if (typeof s.Principal === 'string' && s.Principal !== '*') return { wrong: 'Invalid principal in policy' }
    if (s.NotPrincipal !== undefined) return { not: 'NotPrincipal' }
    const action = [...many(s.Action), ...many(s.NotAction)].find((a) => a !== '*' && !/^[a-z0-9-]+:[\w*?]+$/i.test(a))
    if (action !== undefined) return { wrong: wants === 'bucket' ? 'Policy has invalid action' : 'Actions/Conditions must be prefaced by a vendor, e.g., iam, sdb, ec2, etc.' }
    const resource = [...many(s.Resource), ...many(s.NotResource)].find((r) => r !== '*' && !/^arn:/.test(r))
    if (resource !== undefined) return { wrong: wants === 'bucket' ? 'Policy has invalid resource' : `Resource ${resource} must be in ARN format or "*".` }
    if ([...many(s.Resource), ...many(s.NotResource)].some((r) => r.includes('${'))) return { not: 'A policy variable such as ${aws:username}' }
    const operator = Object.keys(s.Condition ?? {}).find((o) => !knownOperator(o))
    if (operator) return { not: `The condition ${operator}` }
  }
}
/** The bucket a policy talks about has to be the one it is put on. */
export const strayResource = (text: string, bucket: string) => statements(text).flatMap((s) => [...many(s.Resource), ...many(s.NotResource)])
  .some((r) => { const base = r.split(':')[5]?.split('/')[0] ?? ''; return !like(base, bucket) })
/** S3 refuses an action that fits none of the resources, such as reading an object of the bucket itself. */
export const misfit = (text: string) => statements(text).some((s) => {
  const actions = many(s.Action), resources = many(s.Resource)
  if (!actions.length || !resources.length || actions.some((a) => a.includes('*'))) return false
  const onObjects = (a: string) => /^s3:(Get|Put|Delete|Restore|Abort|List)(Object|MultipartUploadParts|.*MultipartUpload$)/i.test(a)
  const objects = resources.some((r) => r.includes('/')), buckets = resources.some((r) => !r.includes('/'))
  return actions.some((a) => (onObjects(a) ? !objects : !buckets && /^s3:(ListBucket|GetBucket|PutBucket|DeleteBucket)/i.test(a)))
})
