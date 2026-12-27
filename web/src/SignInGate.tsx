import { useEffect, useState, type ReactNode } from 'react'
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
      <h1 className="font-serif text-2xl">Sign in</h1>
      <form className="mt-4" onSubmit={(e) => {
        e.preventDefault()
        post('/api/signin', { code: code.trim() }).then(() => location.reload(), (problem: Error) => setFailure(problem.message))
      }}>
        <label htmlFor="sign-in-code" className="block">Paste the code from <span className="font-mono break-all select-all">{state.codeFile}</span>. Only your account can read that file. This browser asks only once.</label>
        <p className="mt-2 text-muted">Or start Veyra Labs again the way you usually do. It opens a page that is already signed in.</p>
        <input id="sign-in-code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus spellCheck={false} autoComplete="off" autoCapitalize="off" className="mt-2 w-full font-mono text-sm" />
        <Button type="submit" className="mt-3" disabled={!code.trim()}>Sign in</Button>
        <Alert>{failure}</Alert>
      </form>
    </main>
  )
}
