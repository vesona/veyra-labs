/** Storage: the S3 operations. Access lists (ACLs) are off, as they are on every new bucket. */
import { misfit, policyIsPublic, problemIn, strayResource } from './access'
import { ACCOUNT, REGION, now, type Bucket, type Cloud, type PublicAccessBlock, type Stored } from './model'
import { AwsError, NotSimulated, type Input, type Service } from './operations'

const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const text = (value: unknown) => (value === undefined ? '' : String(value))
export const bucketArn = (input: Input) => `arn:aws:s3:::${text(input.Bucket)}`
const objectArn = (input: Input) => `${bucketArn(input)}/${text(input.Key)}`
const bucket = (cloud: Cloud, input: Input): Bucket => cloud.buckets.find((b) => b.name === input.Bucket) ?? fail('NoSuchBucket', 'The specified bucket does not exist')

/** The mark S3 puts on an object's content. Made up here, but the same content always has the same one. */
export function etag(o: Stored) {
  let a = 0x811c9dc5, out = ''
  for (const c of `${o.body}${o.size}`) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0
  while (out.length < 32) { a = Math.imul(a ^ (a >>> 13), 0x5bd1e995) >>> 0; out += a.toString(16).padStart(8, '0') }
  return `"${out}"`
}
/** Someone who may not list a bucket is not told that a file is missing, only that they have no access. */
const object = (cloud: Cloud, input: Input, may: (action: string, resource: string) => void, head: boolean): Stored => {
  const found = bucket(cloud, input).objects[text(input.Key)]
  if (found) return found
  may('s3:ListBucket', bucketArn(input))
  return fail(head ? '404' : 'NoSuchKey', head ? 'Not Found' : 'The specified key does not exist.')
}
const everything: PublicAccessBlock = { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true }
/** Creating it needs its name to be one that S3 takes, and one that nobody in the world has. */
const usableName = (name: string) => /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name) && !name.includes('..') && !/^\d+\.\d+\.\d+\.\d+$/.test(name)

export const s3: Service = {
  ListBuckets: { action: 's3:ListAllMyBuckets', resource: () => '*', run: ({ cloud }) => ({ Buckets: [...cloud.buckets].sort((a, b) => a.name.localeCompare(b.name)).map((b) => ({ Name: b.name, CreationDate: b.created })), Owner: { ID: '79a59df900b949e55d96a1e698fbacedfd6e09d98eacf8f8d5218e7cd47ef2be' }, Prefix: null }) },
  CreateBucket: { resource: bucketArn, run: ({ cloud }, input) => {
    const name = text(input.Bucket), place = (input.CreateBucketConfiguration as { LocationConstraint?: string } | undefined)?.LocationConstraint
    if (!usableName(name)) fail('InvalidBucketName', 'The specified bucket is not valid.')
    if (place !== REGION) fail('IllegalLocationConstraintException', `The ${place ?? 'unspecified'} location constraint is incompatible for the region specific endpoint this request was sent to.`)
    if (cloud.buckets.some((b) => b.name === name)) fail('BucketAlreadyOwnedByYou', 'Your previous request to create the named bucket succeeded and you already own it.')
    if (['test', 'data', 'backup', 'backups', 'my-bucket', 'bucket', 'reports', 'images'].includes(name)) fail('BucketAlreadyExists', 'The requested bucket name is not available. The bucket namespace is shared by all users of the system. Please select a different name and try again.')
    cloud.made++
    cloud.buckets.push({ name, created: now(cloud), objects: {}, block: { ...everything } })
    return { Location: `http://${name}.s3.amazonaws.com/`, BucketArn: `arn:aws:s3:::${name}` }
  } },
  DeleteBucket: { resource: bucketArn, run: ({ cloud }, input) => {
    const b = bucket(cloud, input)
    if (Object.keys(b.objects).length) fail('BucketNotEmpty', 'The bucket you tried to delete is not empty')
    cloud.buckets = cloud.buckets.filter((x) => x !== b)
    return undefined
  } },
  HeadBucket: { action: 's3:ListBucket', resource: bucketArn, run: ({ cloud }, input) => { if (!cloud.buckets.some((b) => b.name === input.Bucket)) fail('404', 'Not Found'); return { BucketArn: bucketArn(input), BucketRegion: REGION, AccessPointAlias: false } } },
  GetBucketLocation: { resource: bucketArn, run: ({ cloud }, input) => { bucket(cloud, input); return { LocationConstraint: REGION } } },
  GetBucketOwnershipControls: { resource: bucketArn, run: ({ cloud }, input) => { bucket(cloud, input); return { OwnershipControls: { Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }] } } } },

  ListObjectsV2: { action: 's3:ListBucket', resource: bucketArn, run: ({ cloud }, input) => {
    const prefix = text(input.Prefix), found = Object.entries(bucket(cloud, input).objects).filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))
    return found.length ? { Contents: found.map(([Key, o]) => ({ Key, LastModified: o.changed, ETag: etag(o), ChecksumAlgorithm: ['CRC64NVME'], ChecksumType: 'FULL_OBJECT', Size: o.size, StorageClass: 'STANDARD' })), RequestCharged: null, Prefix: prefix } : { RequestCharged: null, Prefix: prefix }
  } },
  HeadObject: { action: 's3:GetObject', resource: objectArn, run: ({ cloud, may }, input) => { const o = object(cloud, input, may, true); return { AcceptRanges: 'bytes', LastModified: o.changed, ContentLength: o.size, ETag: etag(o), ContentType: o.type, ServerSideEncryption: 'AES256', Metadata: {} } } },
  /** The content is under Body, which the command line writes to a file. */
  GetObject: { resource: objectArn, run: ({ cloud, may }, input) => { const o = object(cloud, input, may, false); return { AcceptRanges: 'bytes', LastModified: o.changed, ContentLength: o.size, ETag: etag(o), ContentType: o.type, ServerSideEncryption: 'AES256', Metadata: {}, Body: o.body } } },
  PutObject: { resource: objectArn, run: ({ cloud }, input) => {
    const b = bucket(cloud, input), body = text(input.Body)
    cloud.made++
    b.objects[text(input.Key)] = { body, size: new TextEncoder().encode(body).length, type: text(input.ContentType || 'binary/octet-stream'), changed: now(cloud) }
    return { ETag: etag(b.objects[text(input.Key)]), ChecksumType: 'FULL_OBJECT', ServerSideEncryption: 'AES256' }
  } },
  DeleteObject: { resource: objectArn, run: ({ cloud }, input) => { delete bucket(cloud, input).objects[text(input.Key)]; return undefined } },

  GetBucketPolicy: { resource: bucketArn, run: ({ cloud }, input) => ({ Policy: JSON.stringify(JSON.parse(bucket(cloud, input).policy ?? fail('NoSuchBucketPolicy', 'The bucket policy does not exist'))) }) },
  PutBucketPolicy: { resource: bucketArn, run: ({ cloud }, input) => {
    const b = bucket(cloud, input), document = text(input.Policy), problem = problemIn(document, 'bucket')
    if (problem && 'not' in problem) throw new NotSimulated(`${problem.not} in a policy`)
    if (problem) fail('MalformedPolicy', problem.wrong === 'json' ? 'Policies must be valid JSON and the first byte must be \'{\'' : problem.wrong)
    if (strayResource(document, b.name)) fail('MalformedPolicy', 'Policy has invalid resource')
    if (misfit(document)) fail('MalformedPolicy', 'Action does not apply to any resource(s) in statement')
    const unknown = unknownPrincipal(cloud, document)
    if (unknown) fail('MalformedPolicy', 'Invalid principal in policy')
    if (b.block?.BlockPublicPolicy && policyIsPublic(document)) fail('AccessDenied', `User: arn:aws:iam::${ACCOUNT}:user/you is not authorized to perform: s3:PutBucketPolicy on resource: "arn:aws:s3:::${b.name}" because public policies are prevented by the BlockPublicPolicy setting in S3 Block Public Access.`)
    b.policy = document
    return undefined
  } },
  DeleteBucketPolicy: { resource: bucketArn, run: ({ cloud }, input) => { delete bucket(cloud, input).policy; return undefined } },
  GetBucketPolicyStatus: { resource: bucketArn, run: ({ cloud }, input) => ({ PolicyStatus: { IsPublic: policyIsPublic(bucket(cloud, input).policy ?? fail('NoSuchBucketPolicy', 'The bucket policy does not exist')) } }) },
  GetPublicAccessBlock: { action: 's3:GetBucketPublicAccessBlock', resource: bucketArn, run: ({ cloud }, input) => ({ PublicAccessBlockConfiguration: { ...(bucket(cloud, input).block ?? fail('NoSuchPublicAccessBlockConfiguration', 'The public access block configuration was not found')) } }) },
  /** What is left out counts as false. */
  PutPublicAccessBlock: { action: 's3:PutBucketPublicAccessBlock', resource: bucketArn, run: ({ cloud }, input) => {
    const asked = input.PublicAccessBlockConfiguration as Partial<PublicAccessBlock>
    bucket(cloud, input).block = { BlockPublicAcls: !!asked.BlockPublicAcls, IgnorePublicAcls: !!asked.IgnorePublicAcls, BlockPublicPolicy: !!asked.BlockPublicPolicy, RestrictPublicBuckets: !!asked.RestrictPublicBuckets }
    return undefined
  } },
  DeletePublicAccessBlock: { action: 's3:PutBucketPublicAccessBlock', resource: bucketArn, run: ({ cloud }, input) => { delete bucket(cloud, input).block; return undefined } },
}

/** A role that is named has to exist. */
function unknownPrincipal(cloud: Cloud, document: string) {
  const all = [(JSON.parse(document) as { Statement: unknown }).Statement].flat() as { Principal?: { AWS?: string | string[] } }[]
  return all.flatMap((s) => (typeof s.Principal === 'object' ? [s.Principal.AWS ?? []].flat() : []))
    .some((p) => p !== '*' && !/^\d{12}$/.test(p) && !/^arn:aws:iam::\d{12}:(root|user\/you)$/.test(p) && !cloud.roles.some((r) => p === `arn:aws:iam::${ACCOUNT}:role/${r.name}` || p.startsWith(`arn:aws:sts::${ACCOUNT}:assumed-role/${r.name}/`)))
}
