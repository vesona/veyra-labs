/**
 * Keys and secrets: KMS and Secrets Manager, and the passwords of the practice databases that the secrets are about.
 *
 * Simplified on purpose: no encrypting of your own data, no versions to go back to, no rotation by a Lambda function,
 * and no policy on a secret itself.
 */
import { decide, like, problemIn, type Caller } from './access'
import { ACCOUNT, REGION, now, type Cloud } from './model'
import { AwsError, NotSimulated, type Context, type Input, type Service } from './operations'
import { uuid } from './watch'

export type Key = { id: string; description: string; policy: string; rotation: boolean; created: string }
export type Secret = { name: string; suffix: string; description: string; value?: string; version: string; key?: string; created: string; changed: string }
export type Vault = {
  keys: Key[]; aliases: { name: string; key: string }[]; secrets: Secret[]
  /** The database users of a server, each with its password, by the server's id. */
  databases: Record<string, Record<string, string>>
}
/** Made when first needed, so that jobs saved before there was any of this still open. */
export const vaultOf = (cloud: Cloud): Vault => (cloud.vault ??= { keys: [], aliases: [], secrets: [], databases: {} })

export const keyArn = (k: { id: string }) => `arn:aws:kms:${REGION}:${ACCOUNT}:key/${k.id}`
/** AWS ends a secret's ARN with six characters of its own, which a policy has to allow for. */
export const secretArn = (s: { name: string; suffix: string }) => `arn:aws:secretsmanager:${REGION}:${ACCOUNT}:secret:${s.name}-${s.suffix}`

const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const text = (value: unknown) => (value === undefined ? '' : String(value))

/** A key named by its id, its ARN or an alias. */
export function findKey(cloud: Cloud, name: unknown): Key | undefined {
  const vault = vaultOf(cloud), said = text(name).replace(/^arn:aws:kms:[^:]+:\d+:/, '').replace(/^key\//, '')
  const id = said.startsWith('alias/') ? vault.aliases.find((a) => a.name === said)?.key : said
  return vault.keys.find((k) => k.id === id)
}
const key = (cloud: Cloud, name: unknown) => findKey(cloud, name) ?? fail('NotFoundException', `Invalid keyId ${text(name)}`)

/**
 * Who may use a key. Its own policy is the first word: what that policy does not allow, no other policy can. It allows a
 * caller by naming them, or by naming the account, which hands the question on to the caller's own policies.
 */
export function keyAllows(cloud: Cloud, caller: Caller, action: string, k: Key) {
  const resource = keyArn(k), asPolicy = { name: k.id, created: '', objects: {}, policy: k.policy }
  // The key's policy alone: a role with no policies of its own, so that only what names it counts.
  const bare: Caller = caller.kind === 'role' ? { ...caller, role: { ...caller.role, inline: {}, attached: [] } } : { kind: 'nobody', ip: '' }
  const byKey = decide(cloud, { caller: bare, action, resource }, asPolicy)
  const own = decide(cloud, { caller, action, resource })
  if (byKey === 'explicitDeny' || own === 'explicitDeny') return false
  const statements = [(JSON.parse(k.policy) as { Statement: unknown }).Statement].flat() as { Effect?: string; Principal?: { AWS?: string | string[] }; Action?: string | string[] }[]
  const named = (who: string) => statements.some((s) => s.Effect === 'Allow' && [s.Principal?.AWS ?? []].flat().includes(who)
    && [s.Action ?? []].flat().some((a) => like(a.toLowerCase(), action.toLowerCase())))
  if (byKey === 'allowed' || (caller.kind === 'admin' && named(`arn:aws:iam::${ACCOUNT}:user/you`))) return true
  return own === 'allowed' && (named(`arn:aws:iam::${ACCOUNT}:root`) || named(ACCOUNT))
}

/** What a new key says: the account decides, through its own policies. */
const defaultPolicy = JSON.stringify({ Version: '2012-10-17', Id: 'key-default-1', Statement: [{ Sid: 'Enable IAM User Permissions', Effect: 'Allow', Principal: { AWS: `arn:aws:iam::${ACCOUNT}:root` }, Action: 'kms:*', Resource: '*' }] }, null, 2)

/** Refuses what the key's policy does not let the caller do. */
function mayUse({ cloud, caller }: Context, action: string, k: Key) {
  if (!keyAllows(cloud, caller, action, k)) fail('AccessDeniedException', `The ciphertext refers to a customer master key that does not exist, does not exist in this region, or you are not allowed to access: ${keyArn(k)} (${action})`)
}
/** A policy for a key, once it is one that leaves the caller able to change it again. */
function usablePolicy(context: Context, k: Key, document: string) {
  const problem = problemIn(document, 'bucket')
  if (problem && 'not' in problem) throw new NotSimulated(`${problem.not} in a policy`)
  if (problem) fail('MalformedPolicyDocumentException', problem.wrong === 'json' ? 'The policy is not valid JSON.' : problem.wrong)
  if (!keyAllows(context.cloud, context.caller, 'kms:PutKeyPolicy', { ...k, policy: document })) fail('MalformedPolicyDocumentException', 'The new key policy will not allow you to update the key policy in the future.')
  return document
}

const metadata = (k: Key) => ({ AWSAccountId: ACCOUNT, KeyId: k.id, Arn: keyArn(k), CreationDate: k.created, Enabled: true, Description: k.description, KeyUsage: 'ENCRYPT_DECRYPT', KeyState: 'Enabled', Origin: 'AWS_KMS', KeyManager: 'CUSTOMER', CustomerMasterKeySpec: 'SYMMETRIC_DEFAULT', KeySpec: 'SYMMETRIC_DEFAULT', EncryptionAlgorithms: ['SYMMETRIC_DEFAULT'], MultiRegion: false })
const oneKey = (input: Input, cloud: Cloud) => { const k = findKey(cloud, input.KeyId); return k ? keyArn(k) : '*' }

export const kms: Service = {
  CreateKey: { run: (context, input) => {
    const { cloud } = context
    cloud.made++
    const k: Key = { id: uuid(`key${cloud.made}`), description: text(input.Description), policy: defaultPolicy, rotation: false, created: now(cloud) }
    if (input.Policy !== undefined) k.policy = usablePolicy(context, k, text(input.Policy))
    vaultOf(cloud).keys.push(k)
    return { KeyMetadata: metadata(k) }
  } },
  ListKeys: { run: ({ cloud }) => ({ Keys: vaultOf(cloud).keys.map((k) => ({ KeyId: k.id, KeyArn: keyArn(k) })), Truncated: false }) },
  DescribeKey: { resource: oneKey, run: ({ cloud }, input) => ({ KeyMetadata: metadata(key(cloud, input.KeyId)) }) },
  CreateAlias: { run: ({ cloud }, input) => {
    const name = text(input.AliasName), k = key(cloud, input.TargetKeyId)
    if (!/^alias\/[\w/-]+$/.test(name)) fail('ValidationException', 'Alias must start with the prefix "alias/".')
    if (name.startsWith('alias/aws/')) fail('NotAuthorizedException', 'Alias names that begin with alias/aws/ are reserved.')
    if (vaultOf(cloud).aliases.some((a) => a.name === name)) fail('AlreadyExistsException', `An alias with the name arn:aws:kms:${REGION}:${ACCOUNT}:${name} already exists`)
    vaultOf(cloud).aliases.push({ name, key: k.id })
    return undefined
  } },
  ListAliases: { run: ({ cloud }) => ({ Aliases: vaultOf(cloud).aliases.map((a) => ({ AliasName: a.name, AliasArn: `arn:aws:kms:${REGION}:${ACCOUNT}:${a.name}`, TargetKeyId: a.key })), Truncated: false }) },
  EnableKeyRotation: { resource: oneKey, run: (context, input) => { const k = key(context.cloud, input.KeyId); mayUse(context, 'kms:EnableKeyRotation', k); k.rotation = true; return undefined } },
  GetKeyRotationStatus: { resource: oneKey, run: ({ cloud }, input) => { const k = key(cloud, input.KeyId); return { KeyRotationEnabled: k.rotation, KeyId: keyArn(k), ...(k.rotation ? { RotationPeriodInDays: 365 } : {}) } } },
  GetKeyPolicy: { resource: oneKey, run: ({ cloud }, input) => ({ Policy: key(cloud, input.KeyId).policy, PolicyName: 'default' }) },
  PutKeyPolicy: { resource: oneKey, run: (context, input) => {
    const k = key(context.cloud, input.KeyId)
    mayUse(context, 'kms:PutKeyPolicy', k)
    k.policy = usablePolicy(context, k, text(input.Policy))
    return undefined
  } },
}

/** A secret named by its name or its ARN. */
export const findSecret = (cloud: Cloud, id: unknown) => vaultOf(cloud).secrets.find((s) => s.name === id || secretArn(s) === id)
const secret = (cloud: Cloud, id: unknown) => findSecret(cloud, id) ?? fail('ResourceNotFoundException', "Secrets Manager can't find the specified secret.")
const oneSecret = (input: Input, cloud: Cloud) => { const s = findSecret(cloud, input.SecretId); return s ? secretArn(s) : '*' }
const keyFor = (cloud: Cloud, name: unknown) => (text(name) === 'alias/aws/secretsmanager' ? undefined : key(cloud, name).id)
const seal = (context: Context, s: Secret, value: string) => {
  const k = s.key ? findKey(context.cloud, s.key) : undefined
  if (k) mayUse(context, 'kms:GenerateDataKey', k)
  context.cloud.made++
  s.value = value
  s.version = uuid(`version${context.cloud.made}`)
  s.changed = now(context.cloud)
}
const view = (cloud: Cloud, s: Secret) => {
  const k = s.key ? findKey(cloud, s.key) : undefined
  return { ARN: secretArn(s), Name: s.name, ...(s.description ? { Description: s.description } : {}), ...(k ? { KmsKeyId: keyArn(k) } : {}), LastChangedDate: s.changed, CreatedDate: s.created }
}
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const PUNCTUATION = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'

export const secretsmanager: Service = {
  CreateSecret: { run: (context, input) => {
    const { cloud } = context, name = text(input.Name)
    if (!/^[\w/+=.@-]{1,512}$/.test(name)) fail('ValidationException', 'Invalid name. Must be a valid name containing alphanumeric characters, or any of the following: -/_+=.@!')
    if (findSecret(cloud, name)) fail('ResourceExistsException', `The operation failed because the secret ${name} already exists.`)
    cloud.made++
    const s: Secret = { name, suffix: uuid(name + cloud.made).replaceAll('-', '').slice(0, 6), description: text(input.Description), version: '', key: input.KmsKeyId === undefined ? undefined : keyFor(cloud, input.KmsKeyId), created: now(cloud), changed: now(cloud) }
    if (input.SecretString !== undefined) seal(context, s, text(input.SecretString))
    vaultOf(cloud).secrets.push(s)
    return { ARN: secretArn(s), Name: name, ...(s.version ? { VersionId: s.version } : {}) }
  } },
  GetSecretValue: { resource: oneSecret, run: (context, input) => {
    const s = secret(context.cloud, input.SecretId), k = s.key ? findKey(context.cloud, s.key) : undefined
    if (k && !keyAllows(context.cloud, context.caller, 'kms:Decrypt', k)) fail('AccessDeniedException', 'Access to KMS is not allowed')
    if (s.value === undefined) fail('ResourceNotFoundException', "Secrets Manager can't find the specified secret value for staging label: AWSCURRENT")
    return { ARN: secretArn(s), Name: s.name, VersionId: s.version, SecretString: s.value!, VersionStages: ['AWSCURRENT'], CreatedDate: s.changed }
  } },
  PutSecretValue: { resource: oneSecret, run: (context, input) => {
    const s = secret(context.cloud, input.SecretId)
    if (input.SecretString === undefined) fail('InvalidRequestException', 'You must provide either SecretString or SecretBinary.')
    seal(context, s, text(input.SecretString))
    return { ARN: secretArn(s), Name: s.name, VersionId: s.version, VersionStages: ['AWSCURRENT'] }
  } },
  UpdateSecret: { resource: oneSecret, run: (context, input) => {
    const s = secret(context.cloud, input.SecretId)
    if (input.KmsKeyId !== undefined) s.key = keyFor(context.cloud, input.KmsKeyId)
    if (input.Description !== undefined) s.description = text(input.Description)
    if (input.SecretString !== undefined) seal(context, s, text(input.SecretString))
    return { ARN: secretArn(s), Name: s.name, ...(input.SecretString === undefined ? {} : { VersionId: s.version }) }
  } },
  DescribeSecret: { resource: oneSecret, run: ({ cloud }, input) => { const s = secret(cloud, input.SecretId); return { ...view(cloud, s), VersionIdsToStages: s.version ? { [s.version]: ['AWSCURRENT'] } : {} } } },
  ListSecrets: { run: ({ cloud }) => ({ SecretList: vaultOf(cloud).secrets.map((s) => view(cloud, s)) }) },
  GetRandomPassword: { run: ({ cloud }, input) => {
    const length = Number(input.PasswordLength ?? 32)
    if (!(length >= 1 && length <= 4096)) fail('InvalidParameterException', 'Password length must be between 1 and 4096.')
    const from = [...LETTERS + (input.ExcludePunctuation ? '' : PUNCTUATION)].filter((c) => !(input.ExcludeNumbers && /\d/.test(c)) && !text(input.ExcludeCharacters).includes(c))
    cloud.made++
    let seed = uuid(`password${cloud.made}`).replaceAll('-', '')
    while (seed.length < length * 4) seed += uuid(seed).replaceAll('-', '')
    return { RandomPassword: Array.from({ length }, (_, i) => from[parseInt(seed.slice(i * 4, i * 4 + 4), 16) % from.length]).join('') }
  } },
}

/** What a psql statement does on a database server. Only what the jobs need is understood. */
export function query(users: Record<string, string>, user: string, sql: string, waiting: number): string[] {
  const statement = sql.trim().replace(/;$/, '').trim()
  const change = /^ALTER (?:USER|ROLE) "?(\w+)"? (?:WITH )?PASSWORD '((?:[^']|'')+)'$/i.exec(statement)
  if (change) {
    if (change[1] !== user) return ['ERROR:  permission denied to alter role']
    users[user] = change[2].replaceAll("''", "'")
    return ['ALTER ROLE']
  }
  if (/^SELECT count\(\*\) FROM orders\b/i.test(statement)) return [' count ', '-------', String(waiting).padStart(6), '(1 row)', '']
  if (/^SELECT 1$/i.test(statement)) return [' ?column? ', '----------', '        1', '(1 row)', '']
  throw new NotSimulated(`The statement ${statement.split(/\s+/).slice(0, 2).join(' ')}`)
}
