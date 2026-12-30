/** SOC and NOC: the three kinds of work, each with its own pages. */
import { Link } from 'react-router'
import { Button, Page } from '../components/ui'
import { tabs } from '../lib/menus'

const AREAS = [
  { title: 'Security operations', note: 'Work a queue of alerts, investigate one case, or tune the rules that raise them.', to: '/soc', open: 'Open the alert queue', more: tabs.SOC.slice(1) },
  { title: 'Network operations', note: 'Keep a company’s network working for a shift, or make one planned change at night.', to: '/noc', open: 'Open network operations', more: [] },
  { title: 'Network builder', note: 'Set up offices yourself, with cables, VLANs and routes, then test that everyone can work.', to: '/builder', open: 'Open the builder', more: [] },
]

export default function OperationsPage() {
  return (
    <Page title="SOC and NOC" subtitle="A SOC (security operations center) watches for attacks. A NOC (network operations center) keeps a network working."
      actions={<Link to="/practice" className="link text-sm">Find practice by topic</Link>}>
      {/* The three share their rows, so the buttons line up whatever the length of the text. */}
      <div className="grid gap-x-10 gap-y-10 md:grid-cols-3 md:grid-rows-[auto_auto_auto_auto] md:gap-y-0">
        {AREAS.map((a) => (
          <section key={a.to} aria-label={a.title} className="grid content-start justify-items-start md:row-span-4 md:grid-rows-subgrid">
            <h2 className="font-serif text-xl font-semibold">{a.title}</h2>
            <p className="mt-1 mb-4 text-muted">{a.note}</p>
            <Button asChild><Link to={a.to}>{a.open}</Link></Button>
            {a.more.length > 0 && (
              <ul className="mt-4 w-full text-sm">
                {a.more.map(([label, to]) => <li key={to}><Link to={to} className="block py-1.5 font-semibold hover:text-accent">{label}</Link></li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </Page>
  )
}
