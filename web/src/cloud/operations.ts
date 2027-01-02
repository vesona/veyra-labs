/**
 * The front door of the practice account. Everything that changes or reads it, whoever asks, goes through `call` with a
 * service, an operation and the JSON that AWS's own interface takes, and gets the JSON it gives back. The command line
 * (cli.ts) is one user of it. An infrastructure tool would be another.
 */
import { decide, type Caller } from './access'
import { cloudwatch, events, logs, sns } from './alerting'
import { cloudfront } from './cloudfront'
import { cloudtrail } from './cloudtrail'
import { ec2 } from './ec2'
import { iam } from './iam'
import { ACCOUNT, REGION, roleArn, type Cloud } from './model'
import { s3 } from './s3'
import { kms, secretsmanager } from './vault'
import { deliver, kept, record, whoIs } from './watch'

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined }
export type Input = Record<string, unknown>
export type Output = { [key: string]: Json | undefined } | undefined

/** What AWS answers when it will not do something. */
export class AwsError extends Error {
  readonly code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}
/** Something AWS does and this practice account does not. */
export class NotSimulated extends Error {}

export type Context = { cloud: Cloud; caller: Caller; /** Stops the operation unless the caller may do this. Only needed where the action or resource differs from the usual. */ may: (action: string, resource: string) => void }
export type Operation = {
  /** The name of the permission, where it is not the operation's own, and what it is asked for. */
  action?: string
  resource?: (input: Input, cloud: Cloud) => string
  run: (context: Context, input: Input) => Output
}
export type Service = Record<string, Operation>

const sts: Service = {
  GetCallerIdentity: {
    run: ({ caller }) => caller.kind === 'role'
      ? { UserId: `${caller.role.id}:${caller.session}`, Account: ACCOUNT, Arn: `arn:aws:sts::${ACCOUNT}:assumed-role/${caller.role.name}/${caller.session}` }
      : { UserId: 'AIDAEXAMPLEYOU000000', Account: ACCOUNT, Arn: `arn:aws:iam::${ACCOUNT}:user/you` },
  },
}
const services: Record<string, Service> = { ec2, iam, s3, cloudfront, sts, cloudtrail, events, sns, logs, cloudwatch, kms, secretsmanager }

/** What the permission is asked for when the operation does not say. */
const anything: Record<string, string> = { iam: `arn:aws:iam::${ACCOUNT}:*`, ec2: `arn:aws:ec2:${REGION}:${ACCOUNT}:*` }
const nameOf = (caller: Caller) => caller.kind === 'role' ? roleArn(caller.role).replace(':iam:', ':sts:').replace(':role/', ':assumed-role/') + `/${caller.session}` : `arn:aws:iam::${ACCOUNT}:user/you`

/** Runs one operation. It changes `cloud` itself: a caller that wants to keep the old one copies it first. */
export function call(cloud: Cloud, caller: Caller, service: string, name: string, input: Input = {}): Output {
  const operation = services[service]?.[name]
  if (!operation) throw new NotSimulated(`${service} ${name}`)
  const may = (action: string, resource: string) => {
    // A bucket's own policy is asked too.
    const bucket = resource.startsWith('arn:aws:s3:::') ? cloud.buckets.find((b) => b.name === resource.slice('arn:aws:s3:::'.length).split('/')[0]) : undefined
    const decision = decide(cloud, { caller, action, resource, facts: action === 's3:ListBucket' ? { 's3:prefix': String(input.Prefix ?? '') } : undefined }, bucket)
    if (decision === 'allowed') return
    const why = decision === 'explicitDeny' ? 'with an explicit deny in a policy' : `because no identity-based policy allows the ${action} action`
    if (service === 'ec2') throw new AwsError('UnauthorizedOperation', `You are not authorized to perform this operation. User: ${nameOf(caller)} is not authorized to perform: ${action} on resource: ${resource} ${why}`)
    if (service === 'kms' || service === 'secretsmanager') throw new AwsError('AccessDeniedException', `User: ${nameOf(caller)} is not authorized to perform: ${action} on resource: ${resource} ${why}`)
    throw new AwsError(service === 's3' ? name.startsWith('Head') ? '403' : 'AccessDenied' : 'AccessDenied', service === 's3' && name.startsWith('Head') ? 'Forbidden' : `User: ${nameOf(caller)} is not authorized to perform: ${action} on resource: ${resource.replace(/^\*$/, '*')} ${why}`)
  }
  // Anyone may ask who they are.
  if (service !== 'sts') may(operation.action ?? `${service}:${name}`, operation.resource?.(input, cloud) ?? anything[service] ?? '*')
  // What is there to hear of the change is taken before it, so that a trail that is stopped or deleted still says so.
  const before = (cloud.watch?.trails ?? []).map((t) => ({ ...t }))
  const answer = operation.run({ cloud, caller, may }, input)
  if (cloud.watch && kept(service, name)) deliver(cloud, record(cloud, whoIs(cloud, caller), service, name, input), [...before.filter((t) => !cloud.watch!.trails.some((x) => x.name === t.name && x.logging)), ...cloud.watch.trails])
  return answer
}
