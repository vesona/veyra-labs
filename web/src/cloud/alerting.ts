/** What turns an event into a message: EventBridge rules, SNS topics, and CloudWatch's log groups, filters and alarms. */
import { problemIn } from './access'
import { filterProblem, patternMatches, patternProblem, type Problem } from './patterns'
import { ACCOUNT, REGION, now } from './model'
import { AwsError, NotSimulated, type Service } from './operations'
import { groupArn, ruleArn, token, topicArn, uuid, watchOf, type Alarm, type Topic, type Watch } from './watch'

const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const text = (value: unknown) => (value === undefined ? '' : String(value))
const turnedAway = (problem: Problem | undefined, code: string) => {
  if (problem && 'not' in problem) throw new NotSimulated(problem.not)
  if (problem) fail(code, problem.wrong)
}

const rule = (w: Watch, name: unknown) => w.rules.find((r) => r.name === name) ?? fail('ResourceNotFoundException', `Rule ${text(name)} does not exist on EventBus default.`)
const ruleView = (r: Watch['rules'][number]) => ({ Name: r.name, Arn: ruleArn(r), EventPattern: r.pattern, State: r.enabled ? 'ENABLED' : 'DISABLED', ...(r.description ? { Description: r.description } : {}), EventBusName: 'default' })

export const events: Service = {
  PutRule: { run: ({ cloud }, input) => {
    const w = watchOf(cloud), name = text(input.Name), old = w.rules.find((r) => r.name === name)
    if (input.ScheduleExpression) throw new NotSimulated('A rule on a schedule')
    if (input.EventPattern === undefined) fail('ValidationException', 'Parameter(s) EventPattern or ScheduleExpression must be specified.')
    turnedAway(patternProblem(text(input.EventPattern)), 'InvalidEventPatternException')
    const next = { name, pattern: text(input.EventPattern), enabled: input.State !== 'DISABLED', description: text(input.Description), targets: old?.targets ?? [] }
    if (old) Object.assign(old, next)
    else w.rules.push(next)
    cloud.made++
    return { RuleArn: ruleArn(next) }
  } },
  PutTargets: { run: ({ cloud }, input) => {
    const r = rule(watchOf(cloud), input.Rule)
    for (const target of input.Targets as { Id?: string; Arn?: string }[]) {
      if (!target.Id || !target.Arn) fail('ValidationException', 'Each target needs an Id and an Arn.')
      if (!target.Arn!.startsWith('arn:aws:sns:')) throw new NotSimulated('A target other than an SNS topic')
      r.targets = [...r.targets.filter((t) => t.Id !== target.Id), { Id: target.Id!, Arn: target.Arn! }]
    }
    return { FailedEntryCount: 0, FailedEntries: [] }
  } },
  ListRules: { run: ({ cloud }) => ({ Rules: watchOf(cloud).rules.map(ruleView) }) },
  DescribeRule: { run: ({ cloud }, input) => ruleView(rule(watchOf(cloud), input.Name)) },
  ListTargetsByRule: { run: ({ cloud }, input) => ({ Targets: rule(watchOf(cloud), input.Rule).targets }) },
  RemoveTargets: { run: ({ cloud }, input) => { const r = rule(watchOf(cloud), input.Rule); r.targets = r.targets.filter((t) => !(input.Ids as string[]).includes(t.Id)); return { FailedEntryCount: 0, FailedEntries: [] } } },
  EnableRule: { run: ({ cloud }, input) => { rule(watchOf(cloud), input.Name).enabled = true; return undefined } },
  DisableRule: { run: ({ cloud }, input) => { rule(watchOf(cloud), input.Name).enabled = false; return undefined } },
  DeleteRule: { run: ({ cloud }, input) => {
    const w = watchOf(cloud), r = rule(w, input.Name)
    if (r.targets.length) fail('ValidationException', "Rule can't be deleted since it has targets.")
    w.rules = w.rules.filter((x) => x !== r)
    return undefined
  } },
  TestEventPattern: { run: (_, input) => {
    turnedAway(patternProblem(text(input.EventPattern)), 'InvalidEventPatternException')
    let event: unknown
    try { event = JSON.parse(text(input.Event)) } catch { fail('ValidationException', 'Parameter Event is not valid.') }
    return { Result: patternMatches(text(input.EventPattern), event) }
  } },
}

const topic = (w: Watch, arn: unknown) => w.topics.find((t) => topicArn(t) === arn) ?? fail('NotFound', 'Topic does not exist')
/** What a new topic has: the account's own may use it, and no service may. */
const defaultPolicy = (name: string) => JSON.stringify({ Version: '2008-10-17', Id: '__default_policy_ID', Statement: [{ Sid: '__default_statement_ID', Effect: 'Allow', Principal: { AWS: '*' }, Action: ['SNS:GetTopicAttributes', 'SNS:SetTopicAttributes', 'SNS:AddPermission', 'SNS:RemovePermission', 'SNS:DeleteTopic', 'SNS:Subscribe', 'SNS:ListSubscriptionsByTopic', 'SNS:Publish'], Resource: topicArn({ name }), Condition: { StringEquals: { 'AWS:SourceOwner': ACCOUNT } } }] })
const subscribed = (t: Topic) => t.subscriptions.map((s) => ({ SubscriptionArn: s.confirmed ? s.arn : 'PendingConfirmation', Owner: ACCOUNT, Protocol: s.protocol, Endpoint: s.endpoint, TopicArn: topicArn(t) }))
const confirmLink = (t: Topic, code: string) => `https://sns.${REGION}.amazonaws.com/?Action=ConfirmSubscription&TopicArn=${topicArn(t)}&Token=${code}`

export const sns: Service = {
  CreateTopic: { run: ({ cloud }, input) => {
    const w = watchOf(cloud), name = text(input.Name)
    if (!/^[\w-]{1,256}$/.test(name)) fail('InvalidParameter', 'Invalid parameter: Topic Name')
    if (!w.topics.some((t) => t.name === name)) { cloud.made++; w.topics.push({ name, policy: defaultPolicy(name), subscriptions: [] }) }
    return { TopicArn: topicArn({ name }) }
  } },
  ListTopics: { run: ({ cloud }) => ({ Topics: watchOf(cloud).topics.map((t) => ({ TopicArn: topicArn(t) })) }) },
  DeleteTopic: { run: ({ cloud }, input) => { const w = watchOf(cloud); w.topics = w.topics.filter((t) => topicArn(t) !== input.TopicArn); return undefined } },
  Subscribe: { run: ({ cloud }, input) => {
    const t = topic(watchOf(cloud), input.TopicArn), protocol = text(input.Protocol), endpoint = text(input.Endpoint)
    if (protocol !== 'email' && protocol !== 'email-json') throw new NotSimulated('A subscription other than by email')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(endpoint)) fail('InvalidParameter', 'Invalid parameter: Email address')
    let s = t.subscriptions.find((x) => x.endpoint === endpoint)
    if (!s) { cloud.made++; s = { arn: `${topicArn(t)}:${uuid(endpoint + cloud.made)}`, protocol, endpoint, confirmed: false, token: token(endpoint + cloud.made) }; t.subscriptions.push(s) }
    if (!s.confirmed) watchOf(cloud).mail.push({ time: now(cloud).replace('+00:00', 'Z'), to: endpoint, from: `${t.name} <no-reply@sns.amazonaws.com>`, subject: 'AWS Notification - Subscription Confirmation', body: `You have chosen to subscribe to the topic:\n${topicArn(t)}\n\nTo confirm this subscription, open this link:\n${confirmLink(t, s.token)}` })
    return { SubscriptionArn: s.confirmed ? s.arn : 'pending confirmation' }
  } },
  /** Whoever holds the token from the mail may confirm. */
  ConfirmSubscription: { run: ({ cloud }, input) => {
    const t = topic(watchOf(cloud), input.TopicArn), s = t.subscriptions.find((x) => x.token === input.Token) ?? fail('InvalidParameter', 'Invalid parameter: Token')
    s.confirmed = true
    return { SubscriptionArn: s.arn }
  } },
  ListSubscriptions: { run: ({ cloud }) => ({ Subscriptions: watchOf(cloud).topics.flatMap(subscribed) }) },
  ListSubscriptionsByTopic: { run: ({ cloud }, input) => ({ Subscriptions: subscribed(topic(watchOf(cloud), input.TopicArn)) }) },
  Unsubscribe: { run: ({ cloud }, input) => { for (const t of watchOf(cloud).topics) t.subscriptions = t.subscriptions.filter((s) => s.arn !== input.SubscriptionArn); return undefined } },
  GetTopicAttributes: { run: ({ cloud }, input) => {
    const t = topic(watchOf(cloud), input.TopicArn)
    return { Attributes: { Policy: t.policy, Owner: ACCOUNT, TopicArn: topicArn(t), SubscriptionsPending: String(t.subscriptions.filter((s) => !s.confirmed).length), SubscriptionsConfirmed: String(t.subscriptions.filter((s) => s.confirmed).length), DisplayName: '' } }
  } },
  /** The new policy takes the place of the whole old one. */
  SetTopicAttributes: { run: ({ cloud }, input) => {
    const t = topic(watchOf(cloud), input.TopicArn)
    if (input.AttributeName !== 'Policy') throw new NotSimulated(`The topic attribute ${text(input.AttributeName)}`)
    const document = text(input.AttributeValue), problem = problemIn(document, 'bucket')
    if (problem && 'not' in problem) throw new NotSimulated(`${problem.not} in a policy`)
    if (problem) fail('InvalidParameter', `Invalid parameter: Policy Error: ${problem.wrong === 'json' ? 'null' : problem.wrong}`)
    t.policy = document
    return undefined
  } },
}

const group = (w: Watch, name: unknown) => w.logGroups.find((g) => g.name === name) ?? fail('ResourceNotFoundException', 'The specified log group does not exist.')

export const logs: Service = {
  CreateLogGroup: { run: ({ cloud }, input) => {
    const w = watchOf(cloud), name = text(input.logGroupName)
    if (!/^[\w./#-]{1,512}$/.test(name)) fail('InvalidParameterException', 'The log group name is not valid.')
    if (w.logGroups.some((g) => g.name === name)) fail('ResourceAlreadyExistsException', 'The specified log group already exists')
    cloud.made++
    w.logGroups.push({ name, filters: [], created: now(cloud) })
    return undefined
  } },
  DescribeLogGroups: { run: ({ cloud }, input) => ({ logGroups: watchOf(cloud).logGroups.filter((g) => g.name.startsWith(text(input.logGroupNamePrefix))).map((g) => ({ logGroupName: g.name, creationTime: Date.parse(g.created), metricFilterCount: g.filters.length, arn: groupArn(g), storedBytes: 0 })) }) },
  PutMetricFilter: { run: ({ cloud }, input) => {
    const g = group(watchOf(cloud), input.logGroupName), pattern = text(input.filterPattern), [change] = (input.metricTransformations ?? []) as { metricName?: string; metricNamespace?: string; metricValue?: string }[]
    turnedAway(filterProblem(pattern), 'InvalidParameterException')
    if (!change?.metricName || !change.metricNamespace || change.metricValue === undefined) fail('InvalidParameterException', 'A metric transformation needs metricName, metricNamespace and metricValue.')
    const filter = { name: text(input.filterName), pattern, metric: change!.metricName!, namespace: change!.metricNamespace!, value: String(change!.metricValue), created: now(cloud) }
    g.filters = [...g.filters.filter((f) => f.name !== filter.name), filter]
    return undefined
  } },
  DescribeMetricFilters: { run: ({ cloud }, input) => ({ metricFilters: watchOf(cloud).logGroups.filter((g) => !input.logGroupName || g.name === input.logGroupName).flatMap((g) => g.filters.map((f) => ({ filterName: f.name, filterPattern: f.pattern, metricTransformations: [{ metricName: f.metric, metricNamespace: f.namespace, metricValue: f.value }], creationTime: Date.parse(f.created), logGroupName: g.name }))) }) },
  DeleteMetricFilter: { run: ({ cloud }, input) => { const g = group(watchOf(cloud), input.logGroupName); g.filters = g.filters.filter((f) => f.name !== input.filterName); return undefined } },
}

const comparisons = ['GreaterThanOrEqualToThreshold', 'GreaterThanThreshold', 'LessThanThreshold', 'LessThanOrEqualToThreshold']
const alarmView = (a: Alarm) => ({ AlarmName: a.name, AlarmArn: `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:alarm:${a.name}`, ...(a.description ? { AlarmDescription: a.description } : {}), ActionsEnabled: a.enabled, AlarmActions: a.actions, StateValue: 'INSUFFICIENT_DATA', MetricName: a.metric, Namespace: a.namespace, Statistic: a.statistic, Period: a.period, EvaluationPeriods: a.periods, Threshold: a.threshold, ComparisonOperator: a.comparison, TreatMissingData: a.missing })

export const cloudwatch: Service = {
  PutMetricAlarm: { run: ({ cloud }, input) => {
    const w = watchOf(cloud), name = text(input.AlarmName), statistic = text(input.Statistic), comparison = text(input.ComparisonOperator)
    const missing = ['MetricName', 'Namespace', 'Statistic', 'Period', 'Threshold', 'ComparisonOperator', 'EvaluationPeriods'].find((k) => input[k] === undefined)
    if (missing) fail('ValidationError', `The parameter ${missing} is required.`)
    if (!comparisons.includes(comparison)) fail('ValidationError', `The value ${comparison} for parameter ComparisonOperator is not supported.`)
    if (!['Sum', 'SampleCount', 'Maximum', 'Minimum', 'Average'].includes(statistic)) fail('ValidationError', `The value ${statistic} for parameter Statistic is not supported.`)
    const alarm: Alarm = { name, description: text(input.AlarmDescription), metric: text(input.MetricName), namespace: text(input.Namespace), statistic, comparison, threshold: Number(input.Threshold), period: Number(input.Period), periods: Number(input.EvaluationPeriods), actions: (input.AlarmActions ?? []) as string[], enabled: input.ActionsEnabled !== false, missing: text(input.TreatMissingData || 'missing') }
    // Delivery takes no time here, so an alarm that waits for several periods cannot be shown.
    if (alarm.periods > 1) throw new NotSimulated('An alarm that waits for more than one period')
    w.alarms = [...w.alarms.filter((a) => a.name !== name), alarm]
    cloud.made++
    return undefined
  } },
  DescribeAlarms: { run: ({ cloud }) => ({ MetricAlarms: watchOf(cloud).alarms.map(alarmView), CompositeAlarms: [] }) },
  DeleteAlarms: { run: ({ cloud }, input) => { const w = watchOf(cloud); w.alarms = w.alarms.filter((a) => !(input.AlarmNames as string[]).includes(a.name)); return undefined } },
}
