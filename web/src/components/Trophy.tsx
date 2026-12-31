/** A small drawn object for each achievement: grey until it is earned. The lines are what the object is made of. */
const DRAWN: Record<string, string> = {
  'first-fix': 'M20 4a6 6 0 0 0-7 8L4 21a2.5 2.5 0 0 0 3.500 3.500l9-9a6 6 0 0 0 8-7l-4 4-4-1-1-4z',
  independent: 'M7 4h8l4 7H9zM13 11l-4 8 4 5M6 24h15',
  clean: 'M14 3l9 4v7c0 6-4 9-9 11-5-2-9-5-9-11V7zM10 14l3 3 6-7',
  comeback: 'M7 10a9 8 0 1 1-1 8M6 5v6h6M10 24h9',
  builder: 'M6 3h16v22H6zM6 10h16M6 17h16M9 6.500h2M9 13.500h2M9 21h2',
  breadth: 'M3 6h10v17H3zM16 11h9v12h-9zM3 12h10M16 16h9M6 9h2M19 13.500h2',
}

export default function Trophy({ id, earned }: { id: string; earned: boolean }) {
  return (
    <span className="trophy" data-earned={earned}>
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d={DRAWN[id] ?? DRAWN.builder} /></svg>
    </span>
  )
}
