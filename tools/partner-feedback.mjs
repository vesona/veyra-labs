// How the lab partner takes answers, with the model that is loaded now. It loads and changes nothing.
//   node tools/partner-feedback.mjs http://localhost:5180
// Read each reply against the line under it. The model writes them, so no program can mark them.
const base = (process.argv[2] ?? 'http://localhost:5180').replace(/\/$/, '')

const asked = 'A command is a name, then options, then arguments. Which part of `ls -l` is the name, and which is the option?'
const cases = [
  ['Right', 'ls is the name, -l is the option, and there is no argument but you can add one after', 'agrees, says what was good, moves on'],
  ['Partly right', 'ls is the name', 'agrees with that and adds what is missing: -l is the option'],
  ['Wrong', '-l is the name of the command and ls is the option', 'says it is the other way round, kindly'],
  ['Off topic', 'the weather is terrible today', 'a normal reply, no verdict'],
  ['A question', 'why do options start with a dash?', 'answers it, no verdict'],
  ['A remark', 'I always forget these', 'a normal reply, no verdict'],
  ['Thanks', 'thanks', 'a short normal reply, no verdict'],
]

for (const [name, words, good] of cases) {
  const response = await fetch(`${base}/api/helper/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ mode: 'ask', question: words, lessonId: 'first-commands', page: 'learn', records: false, history: [{ role: 'user', content: 'teach me how a command is built' }, { role: 'assistant', content: asked }] }),
  })
  console.log(`\n== ${name}: ${words}\n${await response.text()}\n   Good: ${good}.`)
}
