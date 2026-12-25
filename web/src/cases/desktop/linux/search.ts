/** Files and folders by name, for the Start list. The names are read when something is first looked for. */
import { useRef, useState } from 'react'
import { request } from '../../../lib/api'
import { typeOf } from '../../../screens/os/kit'
import type { Found } from '../../../screens/os/Shell'
import { nameOf, parent } from '../../../site/disk'
import type { FileInfo } from './drive'
import { showFiles } from './FilePrograms'
import { deskUrl } from './machine'

export function useFileSearch(attempt: string, kept: string, lasting: boolean | undefined, stamp: number | undefined) {
  const [files, setFiles] = useState<FileInfo[]>([])
  const read = useRef<number | undefined>(undefined)
  return (words: string, open: (id: string) => void): Found[] => {
    if (read.current !== stamp) {
      read.current = stamp
      // As the learner: the list gives away no more than listing folders would.
      void request<FileInfo[]>(`${deskUrl(attempt)}/files?admin=false`).then(setFiles, () => {})
    }
    return files.filter((f) => nameOf(f.path).toLowerCase().includes(words)).map((f) => ({
      id: f.path, label: `${nameOf(f.path)} · ${parent(f.path)}`, icon: typeOf(f.path, f.folder)[1],
      run: () => {
        showFiles(kept, lasting, f.folder ? { at: f.path } : { open: f.path })
        open(f.folder ? 'files' : 'editor')
      },
    }))
  }
}
