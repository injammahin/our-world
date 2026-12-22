// Everything personal lives here: change the names, captions and the rabbit's little chat freely.
export const HER = 'Nowrin'
export const ME = 'Mahin'

/** photo frames standing in the garden: place = how far along the walk (0..1), side = left (-1) / right (1) */
export const GALLERY = [
  { src: '/gallery/photo1.jpg', depth: '/gallery/photo1_depth.png', place: 0.07, side: -1, title: 'Our boat day', note: 'just you, me and the green water' },
  { src: '/gallery/photo2.jpg', depth: '/gallery/photo2_depth.png', place: 0.16, side: 1, title: 'Mirror moment', note: 'you hiding behind the phone, as always' },
  { src: '/gallery/photo3.jpg', depth: '/gallery/photo3_depth.png', place: 0.26, side: -1, title: 'This hand', note: 'the one I never want to let go of' },
  { src: '/gallery/photo4.jpg', depth: '/gallery/photo4_depth.png', place: 0.37, side: 1, title: 'Side by side', note: 'wherever the river goes' },
]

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
