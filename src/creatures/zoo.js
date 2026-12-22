// How each kind of animal behaves, and which real photos it is made of.
// h = real height of the photo's animal in metres; views map to files in public/zoo (no extension):
//   side (facing right), front (looking at you), and optionally peck / sit / fly.

export const SPECIES = {
  //          walking speed m/s, how far it roams from home, step cadence, sound, ...
  cat: { speed: 0.55, range: 7, cadence: 9, sound: 'meow', shy: false },
  dog: { speed: 0.9, range: 9, cadence: 8, sound: 'bark', shy: false },
  rabbit: { speed: 0.5, range: 5, cadence: 7, sound: 'hop', shy: true },
  squirrel: { speed: 0.8, range: 6, cadence: 12, sound: 'sparrow', shy: true },
  hedgehog: { speed: 0.25, range: 3, cadence: 12, sound: 'hop', shy: false },
  bird: { speed: 0.35, range: 3, cadence: 16, sound: 'sparrow', flies: true, pecks: true, flock: 3 },
  parrot: { speed: 0.25, range: 3, cadence: 14, sound: 'cockatoo', flies: true, pecks: true, big: true },
  pigeon: { speed: 0.4, range: 4, cadence: 12, sound: 'sparrow', flies: true, pecks: true, flock: 2 },
  peacock: { speed: 0.4, range: 6, cadence: 6, sound: 'peacock', pecks: true },
  duck: { speed: 0.35, range: 4, cadence: 9, sound: 'quack', pecks: true, flock: 2 },
  hen: { speed: 0.35, range: 4, cadence: 10, sound: 'cluck', pecks: true, flock: 2 },
}

// how many of each kind live in every 140 m stretch of the garden
export const POP = { cat: 12, dog: 3, rabbit: 5, squirrel: 2, hedgehog: 2, bird: 5, parrot: 3, pigeon: 2, peacock: 2, duck: 2, hen: 2 }

// filled in from the photos (see public/zoo/CREDITS.md)
export const ZOO = [
  // cats out for a stroll (side views)
  { kind: 'cat', h: 0.42, views: { side: 'cat_walk_141' }, faces: 'left' },
  { kind: 'cat', h: 0.36, views: { side: 'cat_walk_142' } },
  { kind: 'cat', h: 0.4, views: { side: 'cat_walk_2' }, faces: 'left' },
  { kind: 'cat', h: 0.3, views: { side: 'cat_walk_22' }, faces: 'left' },
  { kind: 'cat', h: 0.38, views: { side: 'cat_walk_30' }, faces: 'left' },
  { kind: 'cat', h: 0.44, views: { side: 'cat_walk_59' }, faces: 'left' },
  // cats sitting in the flowers, watching the world
  { kind: 'cat', h: 0.44, views: { side: 'cat_sit_106' }, still: true },
  { kind: 'cat', h: 0.42, views: { side: 'cat_sit_13' }, still: true },
  { kind: 'cat', h: 0.4, views: { side: 'cat_sit_140' }, still: true },
  { kind: 'cat', h: 0.4, views: { side: 'cat_sit_147' }, still: true },
  { kind: 'cat', h: 0.42, views: { side: 'cat_sit_26' }, still: true },
  { kind: 'cat', h: 0.38, views: { side: 'cat_sit_29' }, still: true },
  { kind: 'cat', h: 0.46, views: { side: 'cat_sit_3' }, still: true },
  { kind: 'cat', h: 0.34, views: { side: 'cat_sit_35' }, still: true, faces: 'left' },
  { kind: 'cat', h: 0.32, views: { side: 'cat_sit_46' }, still: true },
  { kind: 'cat', h: 0.36, views: { side: 'cat_sit_7' }, still: true },
  // more residents, from real photos
  { kind: 'peacock', h: 1.0, views: { side: 'peacock_side_1' } },
  { kind: 'hen', h: 0.4, views: { side: 'hen_side_1' }, faces: 'left' },
  { kind: 'peacock', h: 1.0, views: { side: 'peacock_side_2' } },
  { kind: 'hen', h: 0.4, views: { side: 'hen_side_2' } },
  { kind: 'duck', h: 0.4, views: { side: 'duck_side_9' } },
  { kind: 'squirrel', h: 0.2, views: { side: 'squirrel_side_1' } },
  { kind: 'hedgehog', h: 0.13, views: { side: 'hedgehog_side_1' } },
  { kind: 'rabbit', h: 0.24, views: { side: 'rabbit_side_7' } },
  { kind: 'pigeon', h: 0.25, views: { side: 'pigeon_side_7' } },
  { kind: 'bird', h: 0.12, views: { side: 'bird_side_7' } },
  { kind: 'bird', h: 0.12, views: { side: 'bird_side_1' }, faces: 'left' },
  { kind: 'bird', h: 0.13, views: { side: 'bird_side_2' }, faces: 'left' },
  { kind: 'dog', h: 0.6, views: { side: 'dog_side_1' } },
  { kind: 'dog', h: 0.62, views: { side: 'dog_side_2' }, faces: 'left' },
  { kind: 'cat', h: 0.2, views: { side: 'cat_lie_28' }, still: true, faces: 'left' },
  { kind: 'cat', h: 0.2, views: { side: 'cat_lie_102' }, still: true },
]

// real birds gliding high over the garden (wingspan in metres)
export const FLYERS = [
  { file: 'fly_gull', n: 3, span: 1.3 },
  { file: 'fly_kite', n: 2, span: 1.5 },
  { file: 'fly_kestrel', n: 2, span: 0.75, faces: 'left' },
  { file: 'fly_gull_2', n: 3, span: 1.3 },
  { file: 'fly_kite_2', n: 2, span: 1.5 },
  { file: 'fly_kestrel_2', n: 2, span: 0.75 },
]
