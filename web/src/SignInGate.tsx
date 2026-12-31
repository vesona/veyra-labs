import { useEffect, useState, type ReactNode } from 'react'
import CopyButton from './components/CopyButton'
import { Alert, Button } from './components/ui'
import { post, request } from './lib/api'

type State = { signedIn: boolean; codeFile: string }

/** Shows the app to a browser that has signed in. Opening Veyra Labs signs in by itself, so most people never see this. */
export default function SignInGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>()
  const [code, setCode] = useState('')
  const [failure, setFailure] = useState('')

  useEffect(() => {
    // A copy without sign-in, such as one a test started, has no such page and goes straight on.
    request<State>('/api/signin').then(setState, () => setState({ signedIn: true, codeFile: '' }))
  }, [])

  // The chosen theme is only known after signing in, so this screen wears the usual one.
  useEffect(() => {
    if (state && !state.signedIn) Object.assign(document.documentElement.dataset, { theme: 'dark', scheme: 'dark' })
  }, [state])

  if (!state) return null
  if (state.signedIn) return children
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="font-serif text-2xl">Sign in to Veyra Labs</h1>
      <p className="mt-2">Veyra Labs runs on this computer. The code stops other users of this computer from opening your work. This browser asks only once.</p>
      <form className="mt-5" onSubmit={(e) => {
        e.preventDefault()
        post('/api/signin', { code: code.trim() }).then(() => location.reload(), (problem: Error) => setFailure(problem.message))
      }}>
        <ol className="list-decimal space-y-4 pl-5">
          <li>
            Open this file and copy the code in it. Only your account can read it.
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm break-all select-all">{state.codeFile}</span>
              <CopyButton text={state.codeFile} what="the path" />
            </span>
            {state.codeFile.includes('\\') && <span className="mt-1 block text-sm text-muted">To open it, press Windows+R, paste the path and press Enter.</span>}
          </li>
          <li>
            <label htmlFor="sign-in-code" className="block">Paste the code here.</label>
            <input id="sign-in-code" data-quiet value={code} onChange={(e) => setCode(e.target.value)} autoFocus spellCheck={false} autoComplete="off" autoCapitalize="off" className="mt-1 w-full font-mono text-sm" />
            <Button type="submit" className="mt-3" disabled={!code.trim()}>Sign in</Button>
          </li>
        </ol>
        <p className="mt-4 text-muted">Or start Veyra Labs again the way you usually do. It opens a page that is already signed in.</p>
        <div className="mt-3 empty:hidden"><Alert>{failure}</Alert></div>
      </form>
    </main>
  )
}
