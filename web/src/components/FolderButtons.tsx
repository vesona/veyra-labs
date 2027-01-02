import { FolderOpen } from 'lucide-react'
import { useState } from 'react'
import { post } from '../lib/api'
import CopyButton from './CopyButton'
import { Alert, Button } from './ui'

/** The ways to a folder the app prints: open it on this computer, or copy its path. The app is told what it is, never the path. */
export default function FolderButtons({ what, path, name }: { what: string; path: string; name: string }) {
  const [failure, setFailure] = useState('')
  const open = () => {
    setFailure('')
    post('/api/folders/open', { id: what }).catch((e: Error) => setFailure(e.message))
  }
  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-2 align-middle">
        <Button type="button" variant="secondary" size="sm" aria-label={`Open folder: ${name}`} onClick={open}><FolderOpen size={14} aria-hidden /> Open folder</Button>
        <CopyButton text={path} what={`path of ${name}`} label="Copy path" />
      </span>
      {failure && <Alert>{failure}</Alert>}
    </>
  )
}
