import { useEffect, useRef } from 'react'

/** Runs `send` when the tab is closed or reloaded, which skips the usual clean-up. It should use `sendOnClose`. */
export function useSaveOnClose(send: () => void) {
  const latest = useRef(send)
  latest.current = send
  useEffect(() => {
    const leaving = () => latest.current()
    window.addEventListener('pagehide', leaving)
    return () => window.removeEventListener('pagehide', leaving)
  }, [])
}
