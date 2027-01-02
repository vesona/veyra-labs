/**
 * What the account records and who hears of it: the users and their keys, the history of changes (CloudTrail), and the
 * two ways to an alert. An EventBridge rule hands a recorded call to a topic. Or the trail copies its events to a log
 * group, where a metric filter counts them and an alarm on the count tells a topic. A topic mails those who confirmed.
 *
 * Simplified on purpose: only changes are kept, not reads or refused calls. Delivery takes no time, and an alarm mails
 * for every event it counts, without waiting to be quiet again first.
 */
import { decide, statements, type Caller } from './access'
import { filterMatches, patternMatches } from './patterns'
import { ACCOUNT, REGION, now, roleArn, type Cloud } from './model'

export const GLOBAL_REGION = 'us-east-1'

export type AccessKey = { id: string; status: 'Active' | 'Inactive'; created: string; lastUsed?: { date: string; service: string; region: string } }
export type User = { name: string; id: string; created: string; keys: AccessKey[] }
export type Who = { type: 'IAMUser' | 'AssumedRole'; name: string; arn: string; id: string; keyId: string; ip: string; agent: string }
export type Recorded = { id: string; time: string; source: string; name: string; region: string; who: Who; request: unknown; resources: { type: string; name: string }[] }
export type Trail = {
  name: string; bucket: string; prefix: string; multiRegion: boolean; global: boolean; validation: boolean
  logging: boolean; started?: string; stopped?: string; logGroupArn?: string; roleArn?: string
}
export type Rule = { name: string; pattern: string; enabled: boolean; description: string; targets: { Id: string; Arn: string }[] }
export type Subscription = { arn: string; protocol: string; endpoint: string; confirmed: boolean; token: string }
export type Topic = { name: string; policy: string; subscriptions: Subscription[] }
export type MetricFilter = { name: string; pattern: string; metric: string; namespace: string; value: string; created: string }
export type LogGroup = { name: string; filters: MetricFilter[]; created: string }
export type Alarm = { name: string; description: string; metric: string; namespace: string; statistic: string; comparison: string; threshold: number; period: number; periods: number; actions: string[]; enabled: boolean; missing: string }
export type Mail = { time: string; to: string; from: string; subject: string; body: string }

export type Watch = { users: User[]; events: Recorded[]; trails: Trail[]; rules: Rule[]; topics: Topic[]; logGroups: LogGroup[]; alarms: Alarm[]; mail: Mail[] }
/** Made when first needed, so that jobs saved before there was any of this still open. */
export const watchOf = (cloud: Cloud): Watch => (cloud.watch ??= { users: [], events: [], trails: [], rules: [], topics: [], logGroups: [], alarms: [], mail: [] })

export const trailArn = (t: { name: string }) => `arn:aws:cloudtrail:${REGION}:${ACCOUNT}:trail/${t.name}`
export const topicArn = (t: { name: string }) => `arn:aws:sns:${REGION}:${ACCOUNT}:${t.name}`
export const ruleArn = (r: { name: string }) => `arn:aws:events:${REGION}:${ACCOUNT}:rule/${r.name}`
export const groupArn = (g: { name: string }) => `arn:aws:logs:${REGION}:${ACCOUNT}:log-group:${g.name}:*`

const hex = (seed: string, length: number) => {
  let a = 0x811c9dc5, out = ''
  for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0
  while (out.length < length) { a = Math.imul(a ^ (a >>> 13), 0x5bd1e995) >>> 0; out += a.toString(16).padStart(8, '0') }
  return out.slice(0, length)
}
export const uuid = (seed: string) => hex(seed, 32).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
export const token = (seed: string) => hex(seed, 64)

/** IAM and STS belong to no region: their calls are recorded in us-east-1. */
const regionOf = (service: string) => (service === 'iam' || service === 'sts' ? GLOBAL_REGION : REGION)
/** The names AWS uses for where a call went. */
const sourceOf = (service: string) => `${({ logs: 'logs', cloudwatch: 'monitoring' } as Record<string, string>)[service] ?? service}.amazonaws.com`

const reads = /^(Describe|Get|List|Head|Lookup|Simulate|Test|Filter)/
/** Whether the history keeps a call. Reading and writing files are data events, which a trail leaves out unless asked. */
export const kept = (service: string, name: string) => !reads.test(name) && !(service === 's3' && /Object/.test(name)) && name !== 'ConfirmSubscription'

/** The signed-in user of the laptop, or the role of a server. */
export function whoIs(cloud: Cloud, caller: Caller): Who {
  if (caller.kind === 'role') {
    const server = cloud.instances.find((i) => i.id === caller.session)
    return { type: 'AssumedRole', name: caller.session, arn: `${roleArn(caller.role).replace(':iam:', ':sts:').replace(':role/', ':assumed-role/')}/${caller.session}`, id: `${caller.role.id}:${caller.session}`, keyId: `ASIA${token(caller.session).slice(0, 16).toUpperCase()}`, ip: server?.publicIp ?? server?.privateIp ?? '', agent: 'aws-cli/2.33.0' }
  }
  const you = cloud.watch?.users.find((u) => u.name === 'you')
  return { type: 'IAMUser', name: 'you', arn: `arn:aws:iam::${ACCOUNT}:user/you`, id: you?.id ?? 'AIDAEXAMPLEYOU000000', keyId: you?.keys[0]?.id ?? 'AKIAEXAMPLEYOU000000', ip: '203.0.113.40', agent: 'aws-cli/2.33.0' }
}

/** ResourceGroupName in a request is written resourceGroupName, and a list is wrapped in `items`, as CloudTrail does. */
function asLogged(value: unknown): unknown {
  if (Array.isArray(value)) return { items: value.map(asLogged) }
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k[0].toLowerCase() + k.slice(1), asLogged(v)]))
}
const resourcesOf = (input: Record<string, unknown>) => ([
  ['GroupId', 'AWS::EC2::SecurityGroup'], ['InstanceId', 'AWS::EC2::Instance'], ['AccessKeyId', 'AWS::IAM::AccessKey'], ['UserName', 'AWS::IAM::User'],
  ['RoleName', 'AWS::IAM::Role'], ['Bucket', 'AWS::S3::Bucket'], ['Name', 'AWS::CloudTrail::Trail'],
] as const).flatMap(([key, type]) => (typeof input[key] === 'string' ? [{ type, name: input[key] }] : []))

export function record(cloud: Cloud, who: Who, service: string, name: string, input: Record<string, unknown>, time = now(cloud)): Recorded {
  const watch = watchOf(cloud)
  cloud.made++
  const event: Recorded = { id: uuid(`${time}${name}${cloud.made}`), time: time.replace('+00:00', 'Z'), source: sourceOf(service), name, region: regionOf(service), who, request: asLogged(input), resources: resourcesOf(input) }
  watch.events.push(event)
  return event
}

/** The event as CloudTrail writes it. */
export const logged = (e: Recorded) => ({
  eventVersion: '1.11',
  userIdentity: { type: e.who.type, principalId: e.who.id, arn: e.who.arn, accountId: ACCOUNT, accessKeyId: e.who.keyId, ...(e.who.type === 'IAMUser' ? { userName: e.who.name } : {}) },
  eventTime: e.time, eventSource: e.source, eventName: e.name, awsRegion: e.region, sourceIPAddress: e.who.ip, userAgent: e.who.agent,
  requestParameters: e.request, responseElements: null, eventID: e.id, readOnly: false, eventType: 'AwsApiCall', managementEvent: true, recipientAccountId: ACCOUNT, eventCategory: 'Management',
})
/** The same event as EventBridge hands it to its rules. */
export const bridged = (e: Recorded) => ({
  version: '0', id: uuid(`bridge${e.id}`), 'detail-type': 'AWS API Call via CloudTrail', source: `aws.${e.source.split('.')[0]}`, account: ACCOUNT, time: e.time, region: e.region, resources: [], detail: logged(e),
})

/** Whether CloudTrail may put its files in the trail's bucket, as the bucket's policy says. */
export function mayDeliver(cloud: Cloud, trail: Pick<Trail, 'name' | 'bucket' | 'prefix'>) {
  const bucket = cloud.buckets.find((b) => b.name === trail.bucket)
  if (!bucket) return false
  const caller: Caller = { kind: 'service', service: 'cloudtrail.amazonaws.com', source: trailArn(trail) }
  const may = (action: string, resource: string, facts?: Record<string, string>) => decide(cloud, { caller, action, resource, facts }, bucket) === 'allowed'
  return may('s3:GetBucketAcl', `arn:aws:s3:::${bucket.name}`)
    && may('s3:PutObject', `arn:aws:s3:::${bucket.name}/${trail.prefix ? `${trail.prefix}/` : ''}AWSLogs/${ACCOUNT}/CloudTrail/file.json.gz`, { 's3:x-amz-acl': 'bucket-owner-full-control' })
}
/** Whether the role a trail was given lets CloudTrail write into the log group. */
export function mayLog(cloud: Cloud, roleName: string, group: string) {
  const role = cloud.roles.find((r) => roleArn(r) === roleName)
  if (!role) return false
  const trusted = statements(role.trust).some((s) => s.Effect === 'Allow' && [typeof s.Principal === 'object' ? s.Principal.Service ?? [] : []].flat().includes('cloudtrail.amazonaws.com'))
  const stream = `${group.replace(/:\*$/, '')}:log-stream:${ACCOUNT}_CloudTrail_${REGION}`
  return trusted && ['logs:CreateLogStream', 'logs:PutLogEvents'].every((action) => decide(cloud, { caller: { kind: 'role', role, session: 'cloudtrail' }, action, resource: stream }) === 'allowed')
}

const records = (trail: Trail, e: Recorded) => trail.logging && (trail.multiRegion || e.region === REGION) && (trail.global || e.region !== GLOBAL_REGION)

/** A topic lets a service publish only when its policy says so. */
function serviceMayPublish(cloud: Cloud, topic: Topic, service: string) {
  const bucket = { name: topic.name, created: '', objects: {}, policy: topic.policy }
  return decide(cloud, { caller: { kind: 'service', service, source: '' }, action: 'sns:Publish', resource: topicArn(topic), facts: { 'aws:sourcearn': undefined, 'aws:sourceaccount': undefined } }, bucket) === 'allowed'
}

function send(cloud: Cloud, topic: Topic, subject: string, body: string, time: string) {
  for (const s of topic.subscriptions.filter((x) => x.confirmed)) watchOf(cloud).mail.push({ time, to: s.endpoint, from: `${topic.name} <no-reply@sns.amazonaws.com>`, subject, body })
}

const compares: Record<string, (count: number, threshold: number) => boolean> = {
  GreaterThanOrEqualToThreshold: (c, t) => c >= t, GreaterThanThreshold: (c, t) => c > t,
  LessThanThreshold: (c, t) => c < t, LessThanOrEqualToThreshold: (c, t) => c <= t,
}

/**
 * Carries one recorded event to everything that listens. `trails` are the ones that were there when the call was made
 * and the ones there after it, so that stopping or deleting a trail is still heard of.
 */
export function deliver(cloud: Cloud, e: Recorded, trails: Trail[]) {
  const watch = watchOf(cloud), seeing = trails.filter((t) => records(t, e))
  if (!seeing.length) return
  for (const trail of seeing) {
    const bucket = cloud.buckets.find((b) => b.name === trail.bucket)
    if (bucket && mayDeliver(cloud, trail)) {
      const day = e.time.slice(0, 10).replaceAll('-', '/'), stamp = e.time.slice(0, 16).replaceAll('-', '').replace(':', '')
      bucket.objects[`${trail.prefix ? `${trail.prefix}/` : ''}AWSLogs/${ACCOUNT}/CloudTrail/${e.region}/${day}/${ACCOUNT}_CloudTrail_${e.region}_${stamp}Z_${e.id.slice(0, 8)}.json.gz`] = { body: '(a compressed log file)\n', size: 1240, type: 'application/json', changed: e.time.replace('Z', '+00:00') }
    }
  }
  // EventBridge only hears of the calls made in its own region.
  if (e.region === REGION) for (const rule of watch.rules) {
    if (!rule.enabled || !patternMatches(rule.pattern, bridged(e))) continue
    for (const target of rule.targets) {
      const topic = watch.topics.find((t) => topicArn(t) === target.Arn)
      if (topic && serviceMayPublish(cloud, topic, 'events.amazonaws.com')) send(cloud, topic, 'AWS Notification Message', JSON.stringify(bridged(e)), e.time)
    }
  }
  const groups = new Set(seeing.filter((t) => t.logGroupArn && mayLog(cloud, t.roleArn ?? '', t.logGroupArn)).map((t) => t.logGroupArn))
  for (const group of watch.logGroups.filter((g) => groups.has(groupArn(g)))) for (const filter of group.filters) {
    if (!filterMatches(filter.pattern, logged(e))) continue
    const value = Number(filter.value)
    for (const alarm of watch.alarms.filter((a) => a.enabled && a.metric === filter.metric && a.namespace === filter.namespace)) {
      const count = alarm.statistic === 'SampleCount' ? 1 : value
      if (!compares[alarm.comparison]?.(count, alarm.threshold)) continue
      for (const topic of watch.topics.filter((t) => alarm.actions.includes(topicArn(t)))) send(cloud, topic, `ALARM: "${alarm.name}" in EU (London)`, `Threshold Crossed: 1 datapoint [${count}] was ${alarm.comparison} the threshold (${alarm.threshold}).\nMetric: ${alarm.namespace}/${alarm.metric}`, e.time)
    }
  }
}
