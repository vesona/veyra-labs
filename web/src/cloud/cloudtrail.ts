/** CloudTrail: the trails that keep a record of the account's changes, and the history of the last 90 days. */
import { ACCOUNT, REGION, now, type Cloud } from './model'
import { AwsError, NotSimulated, type Input, type Service } from './operations'
import { groupArn, logged, mayDeliver, mayLog, trailArn, watchOf, type Trail } from './watch'

const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const text = (value: unknown) => (value === undefined ? '' : String(value))

const trail = (cloud: Cloud, name: unknown) => watchOf(cloud).trails.find((t) => t.name === name || trailArn(t) === name)
  ?? fail('TrailNotFoundException', `Unknown trail: ${trailArn({ name: text(name) })} for the user: ${ACCOUNT}`)
const view = (t: Trail) => ({
  Name: t.name, S3BucketName: t.bucket, ...(t.prefix ? { S3KeyPrefix: t.prefix } : {}), IncludeGlobalServiceEvents: t.global, IsMultiRegionTrail: t.multiRegion, TrailARN: trailArn(t),
  LogFileValidationEnabled: t.validation, ...(t.logGroupArn ? { CloudWatchLogsLogGroupArn: t.logGroupArn, CloudWatchLogsRoleArn: t.roleArn } : {}), IsOrganizationTrail: false,
})
const described = (t: Trail) => ({ ...view(t), HomeRegion: REGION, HasCustomEventSelectors: false, HasInsightSelectors: false })

/** Takes over what was asked, and refuses it as CloudTrail would. */
function change(cloud: Cloud, t: Trail, input: Input) {
  if (input.KmsKeyId || input.SnsTopicName || input.IsOrganizationTrail) throw new NotSimulated('A trail with a KMS key, its own SNS topic or a whole organization')
  if (input.S3BucketName !== undefined) t.bucket = text(input.S3BucketName)
  if (input.S3KeyPrefix !== undefined) t.prefix = text(input.S3KeyPrefix)
  if (input.IsMultiRegionTrail !== undefined) t.multiRegion = !!input.IsMultiRegionTrail
  if (input.IncludeGlobalServiceEvents !== undefined) t.global = !!input.IncludeGlobalServiceEvents
  if (input.EnableLogFileValidation !== undefined) t.validation = !!input.EnableLogFileValidation
  if (t.multiRegion && !t.global) fail('InvalidParameterCombinationException', 'Multi-Region trail must include global service events.')
  if (!cloud.buckets.some((b) => b.name === t.bucket)) fail('S3BucketDoesNotExistException', `S3 bucket ${t.bucket} does not exist!`)
  if (!mayDeliver(cloud, t)) fail('InsufficientS3BucketPolicyException', `Incorrect S3 bucket policy is detected for bucket: ${t.bucket}`)
  if (input.CloudWatchLogsLogGroupArn !== undefined || input.CloudWatchLogsRoleArn !== undefined) {
    const group = text(input.CloudWatchLogsLogGroupArn ?? t.logGroupArn), role = text(input.CloudWatchLogsRoleArn ?? t.roleArn)
    if (!watchOf(cloud).logGroups.some((g) => groupArn(g) === group)) fail('InvalidCloudWatchLogsLogGroupArnException', 'Access denied. Verify the CloudWatch Logs log group ARN.')
    if (!mayLog(cloud, role, group)) fail('InvalidCloudWatchLogsRoleArnException', 'Access denied. Verify in IAM that the role has adequate permissions.')
    t.logGroupArn = group
    t.roleArn = role
  }
}

const lookupBy: Record<string, (e: ReturnType<typeof eventView>, value: string) => boolean> = {
  EventId: (e, v) => e.EventId === v, EventName: (e, v) => e.EventName === v, EventSource: (e, v) => e.EventSource === v, Username: (e, v) => e.Username === v,
  AccessKeyId: (e, v) => e.AccessKeyId === v, ReadOnly: (e, v) => e.ReadOnly === v,
  ResourceName: (e, v) => e.Resources.some((r) => r.ResourceName === v), ResourceType: (e, v) => e.Resources.some((r) => r.ResourceType === v),
}
const eventView = (e: Parameters<typeof logged>[0]) => ({
  EventId: e.id, EventName: e.name, ReadOnly: 'false', AccessKeyId: e.who.keyId, EventTime: e.time.replace('Z', '+00:00'), EventSource: e.source, Username: e.who.name,
  Resources: e.resources.map((r) => ({ ResourceType: r.type, ResourceName: r.name })), CloudTrailEvent: JSON.stringify(logged(e)),
})

export const cloudtrail: Service = {
  CreateTrail: { run: ({ cloud }, input) => {
    const name = text(input.Name), watch = watchOf(cloud)
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,126}[A-Za-z0-9]$/.test(name)) fail('InvalidTrailNameException', 'Trail name must be 3 to 128 letters, numbers, periods, underscores or dashes, and start and end with a letter or number.')
    if (watch.trails.some((t) => t.name === name)) fail('TrailAlreadyExistsException', `Trail ${name} already exists for customer: ${ACCOUNT}`)
    // From the command line a trail records one region, checks no files and does not start by itself.
    const t: Trail = { name, bucket: '', prefix: '', multiRegion: false, global: true, validation: false, logging: false }
    change(cloud, t, input)
    cloud.made++
    watch.trails.push(t)
    return view(t)
  } },
  UpdateTrail: { run: ({ cloud }, input) => {
    const t = trail(cloud, input.Name), next = { ...t }
    change(cloud, next, input)
    Object.assign(t, next)
    return view(t)
  } },
  DeleteTrail: { run: ({ cloud }, input) => { const t = trail(cloud, input.Name); watchOf(cloud).trails = watchOf(cloud).trails.filter((x) => x !== t); return {} } },
  DescribeTrails: { run: ({ cloud }, input) => {
    const asked = input.trailNameList as string[] | undefined
    return { trailList: watchOf(cloud).trails.filter((t) => !asked || asked.includes(t.name) || asked.includes(trailArn(t))).map(described) }
  } },
  GetTrail: { run: ({ cloud }, input) => ({ Trail: described(trail(cloud, input.Name)) }) },
  GetTrailStatus: { run: ({ cloud }, input) => {
    const t = trail(cloud, input.Name)
    return { IsLogging: t.logging, ...(t.started ? { StartLoggingTime: t.started } : {}), ...(t.stopped ? { StopLoggingTime: t.stopped } : {}) }
  } },
  StartLogging: { run: ({ cloud }, input) => { const t = trail(cloud, input.Name); t.logging = true; t.started = now(cloud); return {} } },
  StopLogging: { run: ({ cloud }, input) => { const t = trail(cloud, input.Name); t.logging = false; t.stopped = now(cloud); return {} } },
  /** Newest first, and only the region that is asked. The history needs no trail. */
  LookupEvents: { run: ({ cloud }, input) => {
    const region = text(input.Region || REGION), asked = (input.LookupAttributes ?? []) as { AttributeKey?: string; AttributeValue?: string }[]
    if (asked.length > 1) fail('InvalidLookupAttributesException', 'You can only specify one lookup attribute.')
    const [by] = asked
    if (by && !lookupBy[text(by.AttributeKey)]) fail('InvalidLookupAttributesException', `Invalid lookup attribute key: ${text(by.AttributeKey)}`)
    const start = input.StartTime ? Date.parse(text(input.StartTime)) : -Infinity, end = input.EndTime ? Date.parse(text(input.EndTime)) : Infinity
    if (Number.isNaN(start) || Number.isNaN(end)) fail('InvalidTimeRangeException', 'Write a time such as 2026-12-29T00:00:00Z.')
    const found = watchOf(cloud).events.filter((e) => e.region === region && Date.parse(e.time) >= start && Date.parse(e.time) <= end).map(eventView)
      .filter((e) => !by || lookupBy[text(by.AttributeKey)](e, text(by.AttributeValue))).sort((a, b) => b.EventTime.localeCompare(a.EventTime))
    return { Events: found.slice(0, Number(input.MaxResults ?? 50)) }
  } },
}
