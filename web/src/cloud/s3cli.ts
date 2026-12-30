/** The `aws s3` commands: copying and listing files by address, on top of the same S3 operations. */
import { failure, clean, type Printed, type Seat, Usage } from './cli'
import { AwsError, NotSimulated, call, type Input } from './operations'
import { REGION } from './model'

const place = (address: string) => { const found = /^s3:\/\/([^/]*)\/?(.*)$/s.exec(address); return found ? { bucket: found[1], key: found[2] } : undefined }
/** 2026-12-30T09:01:10+00:00 as the tool shows it. */
const stamp = (iso: string) => iso.slice(0, 19).replace('T', ' ')
const size = (n: number) => String(n).padStart(10)
const kinds: Record<string, string> = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', csv: 'text/csv', txt: 'text/plain', pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }
const ending = (key: string) => key.split('/').at(-1)!

export function storage(seat: Seat, command: string | undefined, words: string[], options: Record<string, string[]>): Printed {
  let operation = ''
  const ask = (name: string, input: Input = {}) => { operation = name; return call(seat.cloud, seat.caller, 's3', name, input) as Record<string, unknown> | undefined }
  const listed = (bucket: string, prefix: string) => (ask('ListObjectsV2', { Bucket: bucket, Prefix: prefix })?.Contents ?? []) as { Key: string; Size: number; LastModified: string }[]
  const allowed: Record<string, string[]> = { ls: ['recursive', 'human-readable', 'summarize'], cp: ['recursive'], mv: ['recursive'], rm: ['recursive'], mb: [], rb: ['force'] }
  const extra = Object.keys(options).find((o) => !['region', 'output', 'profile', 'no-cli-pager', ...allowed[command ?? ''] ?? []].includes(o))
  try {
    if (!command || !(command in allowed)) {
      if (['sync', 'presign', 'website'].includes(command ?? '')) throw new NotSimulated(`aws s3 ${command}`)
      throw new Usage(`\nusage: aws s3 <command> <address> [...]\n\naws: error: argument subcommand: Invalid choice, valid choices are:\n\n${Object.keys(allowed).join(' | ')}`)
    }
    if (extra) throw new NotSimulated(`The option --${extra} of aws s3 ${command}`)
    const [from, to] = words, a = place(from ?? ''), all = 'recursive' in options
    if (command === 'ls') {
      const where = from === undefined ? undefined : a ?? { bucket: from.split('/')[0], key: from.split('/').slice(1).join('/') }
      if (!where?.bucket) return { out: ((ask('ListBuckets')?.Buckets ?? []) as { Name: string; CreationDate: string }[]).map((b) => `${stamp(b.CreationDate)} ${b.Name}`) }
      const found = listed(where.bucket, where.key)
      if (!found.length) return { out: [], failed: !!where.key }
      if (all) return { out: found.map((o) => `${stamp(o.LastModified)} ${size(o.Size)} ${o.Key}`) }
      // Without --recursive, what lies deeper is shown as the folder it seems to be in.
      const base = where.key.slice(0, where.key.lastIndexOf('/') + 1), folders = new Set<string>(), files: string[] = []
      for (const o of found) { const rest = o.Key.slice(base.length), cut = rest.indexOf('/', where.key.length - base.length); if (cut >= 0) folders.add(rest.slice(0, cut + 1)); else files.push(`${stamp(o.LastModified)} ${size(o.Size)} ${rest}`) }
      return { out: [...[...folders].map((f) => `${'PRE'.padStart(30)} ${f}`), ...files] }
    }
    if (command === 'mb' || command === 'rb') {
      if (!a?.bucket) throw new Usage(`\nusage: aws s3 ${command} <S3Uri>\nError: Invalid argument type`)
      const refused = (verb: string, error: unknown): Printed => ({ out: [`${verb} failed: s3://${a.bucket} ${failure(error, operation).out.at(-1)}`], failed: true })
      if (command === 'mb') {
        try { ask('CreateBucket', { Bucket: a.bucket, CreateBucketConfiguration: { LocationConstraint: REGION } }) } catch (error) { return refused('make_bucket', error) }
        return { out: [`make_bucket: ${a.bucket}`] }
      }
      const gone = 'force' in options ? listed(a.bucket, '').map((o) => { ask('DeleteObject', { Bucket: a.bucket, Key: o.Key }); return `delete: s3://${a.bucket}/${o.Key}` }) : []
      try { ask('DeleteBucket', { Bucket: a.bucket }) } catch (error) { return refused('remove_bucket', error) }
      return { out: [...gone, `remove_bucket: ${a.bucket}`] }
    }
    if (command === 'rm') {
      if (!a?.bucket) throw new Usage('\nusage: aws s3 rm <S3Uri>\nError: Invalid argument type')
      const keys = all ? listed(a.bucket, a.key).map((o) => o.Key) : [a.key]
      const out: string[] = []
      for (const key of keys) {
        try { ask('DeleteObject', { Bucket: a.bucket, Key: key }); out.push(`delete: s3://${a.bucket}/${key}`) } catch (error) { return { out: [...out, `delete failed: s3://${a.bucket}/${key} ${failure(error, operation).out.at(-1)}`], failed: true } }
      }
      return { out }
    }
    const b = place(to ?? '')
    if (!from || !to || (!a && !b)) throw new Usage(`\nusage: aws s3 ${command} <LocalPath> <S3Uri> or <S3Uri> <LocalPath> or <S3Uri> <S3Uri>\nError: Invalid argument type`)
    if (all) throw new NotSimulated(`aws s3 ${command} --recursive`)
    const file = clean(from)
    if (!a) {
      if (!(file in seat.files)) return { out: ['', `The user-provided path ${from} does not exist.`], failed: true }
      const key = !b!.key || b!.key.endsWith('/') ? b!.key + ending(file) : b!.key, target = `s3://${b!.bucket}/${key}`
      try { ask('PutObject', { Bucket: b!.bucket, Key: key, Body: seat.files[file], ContentType: kinds[key.split('.').at(-1)!] }) } catch (error) { return { out: [`upload failed: ./${file} to ${target} ${failure(error, operation).out.at(-1)}`], failed: true } }
      if (command === 'mv') delete seat.files[file]
      return { out: [`${command === 'mv' ? 'move' : 'upload'}: ./${file} to ${target}`] }
    }
    // The tool looks at the object before it fetches it, so a refusal comes from that first look.
    try { ask('HeadObject', { Bucket: a.bucket, Key: a.key }) } catch (error) {
      const said = error instanceof AwsError && error.code === '404' ? `An error occurred (404) when calling the HeadObject operation: Key "${a.key}" does not exist` : failure(error, operation).out.at(-1)
      return { out: [`fatal error: ${said}`], failed: true }
    }
    const body = String(ask('GetObject', { Bucket: a.bucket, Key: a.key })?.Body ?? '')
    if (b) {
      const key = !b.key || b.key.endsWith('/') ? b.key + ending(a.key) : b.key
      ask('PutObject', { Bucket: b.bucket, Key: key, Body: body, ContentType: kinds[key.split('.').at(-1)!] })
      if (command === 'mv') ask('DeleteObject', { Bucket: a.bucket, Key: a.key })
      return { out: [`${command === 'mv' ? 'move' : 'copy'}: ${from} to s3://${b.bucket}/${key}`] }
    }
    if (to === '-') return { out: body.replace(/\n$/, '').split('\n') }
    const name = to === '.' || to.endsWith('/') ? clean(to === '.' ? ending(a.key) : to + ending(a.key)) : clean(to)
    seat.files[name] = body
    if (command === 'mv') ask('DeleteObject', { Bucket: a.bucket, Key: a.key })
    return { out: [`${command === 'mv' ? 'move' : 'download'}: ${from} to ./${name}`] }
  } catch (error) {
    return failure(error, operation)
  }
}
