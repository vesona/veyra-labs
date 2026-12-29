import * as Dialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'

/**
 * Something over the whole window: a dialog, so that the keyboard stays inside it. Escape closes it, unless what is
 * inside used the key for itself.
 */
export default function Overlay({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Content asChild aria-describedby={undefined} onEscapeKeyDown={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}>
          <div className="fixed inset-0 z-50" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
