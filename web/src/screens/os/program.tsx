/** A window whose code is fetched when it first opens: `const Firewall = program(() => import('./Firewall'))`. */
import { lazy, Suspense, type ComponentType } from 'react'

export function program<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const Body = lazy(load) as unknown as ComponentType<P>
  return (props: P) => <Suspense fallback={<p role="status">Opening…</p>}><Body {...props} /></Suspense>
}
