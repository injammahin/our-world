// Everything personal lives here: change the names, captions and the rabbit's little chat freely.
export const HER = 'Nowrin'
export const ME = 'Mahin'

/** photo frames standing in the garden: place = how far along the walk (0..1), side = left (-1) / right (1) */
export const GALLERY = [] // no photo frames in the garden

/** the white rabbit visits now and then and talks as Mahin */
export const CHAT = {
  hello: [`Hi ${HER}! 🌸`, `Psst… ${HER}! 🐰`, `Hey you, ${HER} 💗`],
  middle: [
    `${ME} sent me to check on you…`,
    `Did you drink enough water today? 💧`,
    `${ME} says you're his favourite flower 🌹`,
    `The sunflowers turned to look at you, did you notice? 🌻`,
    `I'm keeping this garden safe for you two.`,
    `${ME} misses you a little more than yesterday.`,
  ],
  ask: 'How are you doing today?',
  replies: [
    { label: "I'm good 😊", answer: "Yay! That made my ears wiggle. I'll tell him!" },
    { label: 'Missing him 🥺', answer: `Aww… he's missing you too. Big bunny hug 🤍` },
    { label: 'A bit tired', answer: 'Rest under the lilies for a bit. He wants you happy 🌙' },
  ],
  // what the bunny tells friends visiting her garden
  guest: (name) => [`Hi ${name}! 🐰`, `Welcome to ${HER}'s dream garden 🌸`, `${ME} grew every flower here just for her.`, `Have fun, and say hi to everyone! 👋`],
  bye: ['Okay, I have to hop now… see you soon! 🐾', 'Bye bye! Go smell the roses 🌹'],
}
