/** The topics of the RHCSA track, in the order of the exam objectives. The second part of a task's id names its topic. */
export const TOPICS: [id: string, name: string][] = [
  ['tools', 'Essential tools'], ['docs', 'Documentation'], ['software', 'Software'], ['scripts', 'Shell scripts'],
  ['systems', 'Running systems and boot'], ['storage', 'Storage'], ['files', 'File systems'], ['deploy', 'Deploy and maintain'],
  ['network', 'Networking'], ['users', 'Users and groups'], ['security', 'Security and SELinux'],
]

export const topicName = (id: string) => TOPICS.find(([topic]) => topic === id)?.[1] ?? id

/** Whether an exercise belongs to the track. Its pages speak of a task, where others have a ticket or a fault. */
export const isRhcsa = (exerciseId: string) => exerciseId.startsWith('rhcsa-')

/** Whether it is one of the track's mock exams. */
export const isExam = (exerciseId: string) => exerciseId.startsWith('rhcsa-exam-')
