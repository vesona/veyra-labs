// How the lab partner takes answers, with the model that is loaded now. It loads and changes nothing.
//   node tools/partner-feedback.mjs http://localhost:5180 [times each, 3]
// Each reply is written by the model, so read them. Lines marked CHECK look like a wrong verdict or a repeat.
const base = (process.argv[2] ?? 'http://localhost:5180').replace(/\/$/, '')
const times = Number(process.argv[3] ?? 3)

const topics = [
  {
    lesson: 'first-commands', asked: 'A command is a name, then options, then arguments.\n\nWhich part of `ls -l` is the name, and which is the option?',
    right: 'ls is the name and -l is the option', partly: 'ls is the name', wrong: '-l is the name of the command and ls is the option',
  },
  {
    lesson: 'first-commands', asked: '`pwd` prints the folder you are in, and `ls` lists what is in it.\n\nWhich command would you type to see where you are?',
    right: 'pwd', partly: 'pwd or ls, one of them', wrong: 'ls shows where I am',
  },
  {
    lesson: 'rhcsa-processes', asked: '`kill PID` asks a process to stop, and `kill -9 PID` ends it at once without letting it tidy up.\n\nWhich would you try first, and why?',
    right: 'plain kill first, so it can save and close its files', partly: 'plain kill first', wrong: 'kill -9 first because it is the gentle one',
  },
]
const others = [['question', 'why do people care about this?'], ['remark', 'I always forget these'], ['off topic', 'the weather is terrible today'], ['thanks', 'thanks']]

// A plain reading of the first sentence. It only picks what to look at first.
const praises = /^(yes|yep|right|correct|exactly|that's right|that is right|good|great|nice|spot on|you('| a)re right|well done)/i
const denies = /\b(not quite|not right|incorrect|wrong|other way|swapped|actually|no,)/i

let checks = 0
let total = 0
for (const topic of topics) {
  for (const [kind, words] of [['right', topic.right], ['partly', topic.partly], ['wrong', topic.wrong], ...others]) {
    for (let n = 0; n < times; n++) {
      const response = await fetch(`${base}/api/helper/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
        body: JSON.stringify({ mode: 'ask', question: words, lessonId: topic.lesson, page: 'learn', records: false, history: [{ role: 'user', content: 'teach me this' }, { role: 'assistant', content: topic.asked }] }),
      })
      const text = (await response.text()).trim()
      const bad = kind === 'right' ? denies.test(text) || /partly/i.test(text)
        : kind === 'wrong' ? praises.test(text) || !denies.test(text)
          : kind === 'remark' || kind === 'thanks' || kind === 'off topic' ? praises.test(text) && kind !== 'thanks' || text.includes('?') || text.length > 300
            : false
      total++
      if (bad) checks++
      console.log(`\n== ${kind}: ${words}${bad ? '   CHECK' : ''}\n${text}`)
    }
  }
}
console.log(`\n${checks} of ${total} replies marked CHECK.`)
