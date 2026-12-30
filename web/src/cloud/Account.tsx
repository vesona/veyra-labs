/**
 * What is in the practice account, drawn from its data: networks with their subnets and servers, storage and roles.
 * It shows what exists and never what is wrong with it: routes, rules and policies are for the learner to look up.
 */
import { distributionArn, roleOf, type Cloud, type Tags } from './model'

const nameOf = (x: { id: string; tags: Tags }) => x.tags.Name
/** A name when it has one, and always the id that commands take. */
const Name = ({ of }: { of: { id: string; tags: Tags } }) => <>{nameOf(of) && <b>{nameOf(of)} </b>}<span className="cloud-id">{of.id}</span></>

export default function Account({ cloud }: { cloud: Cloud }) {
  const loose = cloud.internetGateways.filter((g) => !g.vpc), roles = cloud.roles
  if (!cloud.vpcs.length && !cloud.buckets.length && !roles.length && !loose.length) return <p className="text-sm text-muted">Nothing yet. What you make shows up here.</p>
  return (
    <div className="cloud-map">
      {cloud.vpcs.map((vpc) => (
        <section key={vpc.id} className="cloud-vpc" aria-label={`Network ${nameOf(vpc) ?? vpc.id}`}>
          <p className="cloud-head"><span><Name of={vpc} /></span><span>{vpc.cidr}</span></p>
          {cloud.internetGateways.filter((g) => g.vpc === vpc.id).map((g) => <p key={g.id} className="cloud-gate">Internet gateway <Name of={g} /></p>)}
          <div className="cloud-subnets">
            {cloud.subnets.filter((s) => s.vpc === vpc.id).map((subnet) => (
              <section key={subnet.id} className="cloud-subnet" aria-label={`Subnet ${nameOf(subnet) ?? subnet.id}`}>
                <p className="cloud-head"><span><Name of={subnet} /></span><span>{subnet.cidr}</span></p>
                {cloud.natGateways.filter((n) => n.subnet === subnet.id).map((n) => <p key={n.id} className="cloud-gate">NAT gateway <Name of={n} />{n.publicIp && <span className="cloud-ip">{n.publicIp}</span>}</p>)}
                {cloud.instances.filter((i) => i.subnet === subnet.id && i.state !== 'terminated').map((i) => (
                  <dl key={i.id} className="cloud-server" data-state={i.state}>
                    <dt><Name of={i} />{i.state === 'stopped' && ' (stopped)'}</dt>
                    <dd className="cloud-ip">{i.privateIp}{i.publicIp && ` and ${i.publicIp}`}</dd>
                    <dd>{i.groups.map((id) => cloud.groups.find((g) => g.id === id)?.name).join(', ')}{roleOf(cloud, i) && `, role ${roleOf(cloud, i)!.name}`}</dd>
                  </dl>
                ))}
              </section>
            ))}
          </div>
        </section>
      ))}
      {loose.map((g) => <p key={g.id} className="cloud-gate">Internet gateway <Name of={g} />, not attached</p>)}
      {!!cloud.buckets.length && (
        <section aria-label="Storage">
          <h3 className="cloud-kind">Storage</h3>
          <ul className="cloud-list">
            {cloud.buckets.map((b) => {
              const keys = Object.keys(b.objects), folders = [...new Set(keys.map((k) => (k.includes('/') ? `${k.split('/')[0]}/` : k)))]
              return <li key={b.name}><b>{b.name}</b> <span className="cloud-ip">{folders.join('  ') || 'empty'}</span></li>
            })}
          </ul>
        </section>
      )}
      {!!cloud.distributions.length && (
        <section aria-label="CloudFront">
          <h3 className="cloud-kind">CloudFront</h3>
          <ul className="cloud-list">{cloud.distributions.map((d) => <li key={distributionArn(d.id)}><b>{d.alias}</b> <span className="cloud-id">{d.id}</span> in front of {d.bucket}</li>)}</ul>
        </section>
      )}
    </div>
  )
}
