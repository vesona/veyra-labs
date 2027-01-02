/**
 * The places a message can send the learner, each shown with a link under the message. A message names the place in
 * exactly these words, so the text still makes sense where no link can be shown.
 */
const places = [
  { words: 'Settings, AI server', to: '/settings#model', label: 'Open AI server settings' },
  { words: 'Settings, Advanced, AI generation', to: '/settings/advanced#model', label: 'Open AI generation settings' },
  { words: 'Settings, Advanced, VM folders', to: '/settings/advanced#folders', label: 'Open VM folders' },
  { words: 'Settings, Advanced, Idle VMs', to: '/settings/advanced#idle', label: 'Open Idle VMs' },
  { words: 'Settings, Real lab VMs', to: '/settings#labs', label: 'Open Real lab VMs' },
  { words: 'see History', to: '/history', label: 'Open History' },
]

export const placesNamed = (message: string) => places.filter((place) => message.includes(place.words))
