/**
 * The RHCSA topics as a map: where each stands, and which builds on which. The links follow the lessons: a lesson's
 * `after`, and for Software the lesson that sends the reader to it. Places are [column, row] in a grid of four by four.
 */
export const PLACES: Record<string, [column: number, row: number]> = {
  docs: [0, 1], software: [0, 2.5],
  tools: [1, 0.3], users: [1, 1.8],
  scripts: [2, 0], files: [2, 1.2], systems: [2, 2.6],
  security: [3, 0.2], storage: [3, 1.2], deploy: [3, 2.2], network: [3, 3],
}

export const LINKS: [string, string][] = [
  ['docs', 'tools'], ['docs', 'users'], ['docs', 'software'], ['tools', 'scripts'], ['tools', 'users'], ['tools', 'files'],
  ['users', 'files'], ['users', 'systems'], ['files', 'scripts'], ['files', 'security'], ['storage', 'files'],
  ['systems', 'storage'], ['systems', 'security'], ['systems', 'deploy'], ['systems', 'network'],
]
