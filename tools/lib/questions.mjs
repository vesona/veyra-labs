// Reads every multiple-choice and typed question the app asks, wherever it is written, so that a person can read
// them in one place. Nothing here changes a file. See docs/agents/question.md.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'

const text = path => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '')
const json = path => JSON.parse(text(path).replace(/^\s*\/\/.*$/gm, ''))
const inside = (folder, ending) => readdirSync(folder).filter(name => name.endsWith(ending)).sort()

/** The number of the first line from `from` on that holds `part`, counted from 1. */
function lineOf(lines, part, from = 0) {
  const at = lines.findIndex((line, index) => index >= from && line.includes(part))
  return at < 0 ? from + 1 : at + 1
}

/** The question bank: the .txt files, in the format described at the top of bank.txt. */
function bank(api) {
  const found = []
  for (const name of inside(join(api, 'Questions'), '.txt')) {
    if (name === 'pictures.txt') continue
    const file = join(api, 'Questions', name)
    let topic = '', question = null
    text(file).split('\n').forEach((raw, index) => {
      const mark = raw.trim()[0], rest = raw.trim().slice(2).trim()
      if (mark === '#') topic = rest
      else if (mark === '=') question = { from: 'bank', topic, id: rest.split(' ')[0], file, line: index + 1, options: [] }
      else if (!question) return
      else if (mark === '?') question.prompt = rest
      else if (mark === '+' || mark === '-') question.options.push({ text: rest, right: mark === '+' })
      else if (mark === 'h') question.hint = rest
      else if (mark === 'e') { found.push({ ...question, why: rest }); question = null }
    })
  }
  return found
}

/** The check at the end of each lesson. */
function lessons(api) {
  const folder = join(api, 'Learning/Content')
  return inside(folder, '.lesson.json').flatMap(name => {
    const file = join(folder, name), lesson = json(file), lines = text(file).split('\n')
    const start = lineOf(lines, '"checks"') - 1
    return (lesson.checks ?? []).map(check => ({
      from: 'lessons', topic: `${lesson.skill}: ${lesson.title} (${lesson.id})`, id: check.id, file,
      line: lineOf(lines, `"${check.id}"`, start),
      prompt: check.prompt, hint: check.hint, why: check.why,
      options: [{ text: check.answer, right: true }, ...check.wrong.map(wrong => ({ text: wrong }))],
    }))
  })
}

/** The judgment questions asked after some practice problems. */
function practice(api) {
  const folder = join(api, 'Exercises/Content')
  return inside(folder, '.exercise.json').flatMap(name => {
    const file = join(folder, name), exercise = json(file), lines = text(file).split('\n')
    let at = lineOf(lines, '"judgment"') - 1
    return (exercise.judgment ?? []).map(item => {
      at = lineOf(lines, '"question"', at)
      return {
        from: 'practice', topic: `${exercise.title} (${exercise.id})`, id: exercise.id, file, line: at,
        prompt: item.question, why: item.why,
        options: [{ text: item.best, right: true }, ...item.others.map(other => ({ text: other }))],
      }
    })
  })
}

/**
 * The questions of the investigations. Most are in questions.yaml with the right choices in answer-key.yaml, the cloud
 * ones in cloud.json, and the two-server case is written in TwoServers.cs.
 */
function investigations(api) {
  const folder = join(api, 'Investigations/Scenarios'), found = []
  for (const scenario of readdirSync(folder).sort()) {
    const questions = join(folder, scenario, 'questions.yaml'), cloud = join(folder, scenario, 'cloud.json')
    if (existsSync(questions)) found.push(...yamlQuestions(scenario, questions, join(folder, scenario, 'answer-key.yaml')))
    if (existsSync(cloud)) {
      const lines = text(cloud).split('\n')
      for (const item of json(cloud).questions)
        found.push({
          from: 'investigations', topic: scenario, id: item.id, file: cloud, line: lineOf(lines, `"${item.id}"`),
          prompt: item.prompt, hint: (item.hints ?? []).join(' / '), why: item.explanation,
          options: Object.entries(item.options ?? {}).map(([key, value]) => ({ text: value, right: key === item.answer })),
        })
    }
  }
  return [...found, ...twoServers(join(api, 'Investigations/TwoServers.cs'))]
}

/** A value of one line of YAML, with or without quotes. */
const unquoted = value => value.trim().replace(/^"(.*)"$/, '$1')

function yamlQuestions(scenario, file, keyFile) {
  // The key is read for two things only: which choice is right and why. Both sit under the answer's name.
  const keys = {}
  let name = ''
  for (const line of text(keyFile).split('\n')) {
    const heading = /^ {4}(\w+):/.exec(line)
    if (heading) name = heading[1]
    const value = /^ {6}(choice|explanation): (.*)$/.exec(line)
    if (value) (keys[name] ??= {})[value[1]] = unquoted(value[2])
  }

  const found = []
  let question = null, ref = ''
  text(file).split('\n').forEach((line, index) => {
    let match
    if ((match = /^ {4}- id: (\S+)/.exec(line))) {
      question = { from: 'investigations', topic: scenario, id: match[1], file, line: index + 1, options: [], hint: '' }
      found.push(question)
    } else if (!question) return
    else if ((match = /^ {6}prompt: (.*)$/.exec(line))) question.prompt = unquoted(match[1])
    else if ((match = /\bref: (\w+)/.exec(line))) {
      ref = match[1]
      question.why = keys[ref]?.explanation
    } else if ((match = /- \{ id: (\w+), text: (.*) \}\s*$/.exec(line)))
      question.options.push({ text: unquoted(match[2]), right: match[1] === keys[ref]?.choice })
    else if ((match = /- \{ level: \d+, text: (.*) \}\s*$/.exec(line)))
      question.hint += (question.hint ? ' / ' : '') + unquoted(match[1])
  })
  return found
}

function twoServers(file) {
  const source = text(file), lines = source.split('\n')
  const strings = part => [...part.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(match => match[1])
  return source.split(/(?=new\("q-)/).slice(1).map(block => {
    const [id, prompt] = strings(block)
    const options = /Options\((.*)\),\n/.exec(block)
    const right = /\], "(\w)",/.exec(block)?.[1]
    return {
      from: 'investigations', topic: 'two-servers', id, file, line: lineOf(lines, `new("${id}"`), prompt,
      options: options ? strings(options[1]).map((value, i) => ({ text: value, right: 'abcdefgh'[i] === right })) : [],
    }
  })
}

/**
 * Choices written in the web code: the cases, the NOC incidents and the jobs in the places. These are read with the
 * parser that the web project's build tool brings. The code decides what is right, so only some are marked.
 */
function places(root) {
  const web = join(root, 'web'), source = join(web, 'src')
  let parse
  try {
    parse = createRequire(join(web, 'package.json'))('rolldown/parseAst').parseAst
  } catch {
    console.error('The questions written in web/src are left out: run "npm ci" in the web folder first.')
    return []
  }

  const found = []
  const files = folder => readdirSync(folder).sort().flatMap(name => {
    const path = join(folder, name)
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : []
  })

  for (const file of files(source)) {
    const code = text(file)
    // The words of a string. A template keeps its ${...} parts as they are written.
    const value = node => node?.type === 'Literal' && typeof node.value === 'string' ? node.value
      : node?.type === 'TemplateLiteral' ? code.slice(node.start + 1, node.end - 1) : undefined
    const property = (object, name) => object.properties.find(p => p.type === 'Property' && p.key.name === name)?.value
    const option = node => {
      if (node?.type === 'ArrayExpression') return value(node.elements[1]) && { text: value(node.elements[1]) }
      if (node?.type !== 'ObjectExpression' || !value(property(node, 'text'))) return undefined
      return { text: value(property(node, 'text')), right: property(node, 'right')?.value === true, why: value(property(node, 'why')) }
    }
    const visit = node => {
      if (Array.isArray(node)) return node.forEach(visit)
      if (typeof node?.type !== 'string') return
      if (node.type === 'ObjectExpression') {
        const list = property(node, 'choices') ?? property(node, 'options')
        const prompt = value(property(node, 'ask') ?? property(node, 'text') ?? property(node, 'label'))
        if (prompt && list?.type === 'ArrayExpression') {
          const options = list.elements.map(option)
          if (options.length > 1 && options.every(Boolean)) found.push({
            from: 'places', topic: relative(source, file).replaceAll('\\', '/'), id: value(property(node, 'id')) ?? '', file,
            line: code.slice(0, node.start).split('\n').length, prompt, options,
          })
        }
      }
      Object.values(node).forEach(visit)
    }
    visit(parse(code, { lang: file.endsWith('x') ? 'tsx' : 'ts' }))
  }
  return found
}

export const kinds = ['bank', 'lessons', 'practice', 'investigations', 'places']

/** Every question, in the order of the kinds above. */
export function questions(root) {
  const api = join(root, 'src/VeyraLabs.Api')
  return [...bank(api), ...lessons(api), ...practice(api), ...investigations(api), ...places(root)]
}

/**
 * One question as plain text. With the answers hidden the choices are sorted by their words, so that their order says
 * nothing, and the explanation is left out.
 */
export function written(question, root, hideAnswers) {
  const where = `${relative(root, question.file).replaceAll('\\', '/')}:${question.line}`
  const options = hideAnswers ? [...question.options].sort((a, b) => a.text.localeCompare(b.text)) : question.options
  return [
    `${question.prompt}`,
    ...options.flatMap(o => [
      `  ${!hideAnswers && o.right ? '*' : '-'} ${o.text}`,
      ...(!hideAnswers && o.why ? [`      ${o.why}`] : []),
    ]),
    question.hint && `  Hint: ${question.hint}`,
    !hideAnswers && question.why && `  Why: ${question.why}`,
    `  [${[question.id, where].filter(Boolean).join('  ')}]`,
  ].filter(Boolean).join('\n')
}
