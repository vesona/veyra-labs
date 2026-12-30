/** The content network in front of a bucket: the few CloudFront operations that read it. */
import { ACCOUNT, REGION, distributionArn, type Cloud, type Distribution } from './model'
import { AwsError, type Service } from './operations'

const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const origins = (d: Distribution) => ({ Quantity: 1, Items: [{ Id: `${d.bucket}-s3`, DomainName: `${d.bucket}.s3.${REGION}.amazonaws.com`, OriginPath: '', CustomHeaders: { Quantity: 0 }, S3OriginConfig: { OriginAccessIdentity: '' }, ConnectionAttempts: 3, ConnectionTimeout: 10, OriginShield: { Enabled: false }, OriginAccessControlId: d.control }] })
const behaviour = (d: Distribution) => ({ TargetOriginId: `${d.bucket}-s3`, ViewerProtocolPolicy: 'redirect-to-https', Compress: true })
const common = (d: Distribution) => ({ Aliases: { Quantity: 1, Items: [d.alias] }, Origins: origins(d), DefaultCacheBehavior: behaviour(d), Comment: d.comment, PriceClass: 'PriceClass_100', Enabled: true })
const distribution = (cloud: Cloud, id: unknown) => cloud.distributions.find((d) => d.id === id) ?? fail('NoSuchDistribution', 'The specified distribution does not exist.')
const control = (d: Distribution) => ({ Name: d.controlName, Description: '', SigningProtocol: 'sigv4', SigningBehavior: 'always', OriginAccessControlOriginType: 's3' })
const one = (input: Record<string, unknown>) => distributionArn(String(input.Id ?? ''))

export const cloudfront: Service = {
  ListDistributions: { run: ({ cloud }) => ({ DistributionList: { ...(cloud.distributions.length ? { Items: cloud.distributions.map((d) => ({ Id: d.id, ARN: distributionArn(d.id), Status: 'Deployed', DomainName: d.domain, ...common(d) })) } : {}) } }) },
  GetDistribution: { resource: one, run: ({ cloud }, input) => {
    const d = distribution(cloud, input.Id)
    return { ETag: 'E2QWRUHEXAMPLE', Distribution: { Id: d.id, ARN: distributionArn(d.id), Status: 'Deployed', InProgressInvalidationBatches: 0, DomainName: d.domain, DistributionConfig: { CallerReference: d.id.toLowerCase(), ...common(d) } } }
  } },
  ListOriginAccessControls: { run: ({ cloud }) => ({ OriginAccessControlList: { ...(cloud.distributions.length ? { Items: cloud.distributions.map((d) => ({ Id: d.control, ...control(d) })) } : {}) } }) },
  GetOriginAccessControl: { resource: (input) => `arn:aws:cloudfront::${ACCOUNT}:origin-access-control/${String(input.Id ?? '')}`, run: ({ cloud }, input) => {
    const d = cloud.distributions.find((x) => x.control === input.Id) ?? fail('NoSuchOriginAccessControl', 'The specified origin access control does not exist.')
    return { ETag: 'ETVPDKIKX0DER', OriginAccessControl: { Id: d.control, OriginAccessControlConfig: control(d) } }
  } },
}
