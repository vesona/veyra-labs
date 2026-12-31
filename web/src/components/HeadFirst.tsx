/** A command in code marks: a command word, or a PowerShell verb and noun, with something after it. */
const COMMAND = /`([a-z][a-z0-9_.-]*|[A-Z][a-z]+-[A-Z][A-Za-z]+) [^`]+`/

/** One line above a set of questions that a terminal would answer at once. Only a note: nothing is locked or counted differently. */
export default function HeadFirst({ questions }: { questions: { prompt: string; options: string[] }[] }) {
  if (!questions.some((q) => [q.prompt, ...q.options].some((text) => COMMAND.test(text)))) return null
  return <p className="mb-4 text-sm text-muted">Try these in your head first. Then check yourself in a terminal.</p>
}
