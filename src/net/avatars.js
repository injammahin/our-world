// 24 characters to choose from: 12 girls, 12 boys. Each is a little recipe the 3D model and the
// lobby portrait are both drawn from.
const SKIN = ['#f6d3bd', '#eec1a0', '#d9a27c', '#b97a55', '#8d5a3b', '#f3c9a8']
const f = (name, skin, hair, style, top, bottom, accent) => ({ g: 'f', name, skin: SKIN[skin], hair, style, top, bottom, accent })
const m = (name, skin, hair, style, top, bottom, accent) => ({ g: 'm', name, skin: SKIN[skin], hair, style, top, bottom, accent })

export const AVATARS = [
  f('Rose', 0, '#3a2418', 'long', '#f28aa8', '#ffffff', '#e0456e'),
  f('Lily', 1, '#1c1412', 'pony', '#fff1a8', '#f2a03a', '#f2a03a'),
  f('Sunny', 2, '#6a3a1c', 'bun', '#ffcf3a', '#5a7fe0', '#ffcf3a'),
  f('Daisy', 0, '#d9a45a', 'bob', '#ffffff', '#8fd0a0', '#8fd0a0'),
  f('Iris', 3, '#141012', 'braids', '#9c7ae0', '#3b3260', '#c79cff'),
  f('Poppy', 1, '#7a2a1a', 'curly', '#e8402c', '#2a2a36', '#ff7a6a'),
  f('Jasmine', 4, '#0f0b0a', 'long', '#2fa58c', '#f4eee2', '#2fa58c'),
  f('Tulip', 5, '#4a2a18', 'pony', '#ff9ec8', '#7a4a9a', '#ff9ec8'),
  f('Violet', 2, '#2a1a3a', 'bob', '#5a4ab8', '#e8e0f4', '#8a7ae8'),
  f('Hazel', 3, '#5a3a20', 'bun', '#c98a4a', '#2e4a2a', '#e8b070'),
  f('Pearl', 0, '#e8d8b8', 'braids', '#bfe4f4', '#ffffff', '#6ac0e8'),
  f('Ruby', 4, '#1a1010', 'curly', '#b0123a', '#f4d0d8', '#ff4a7a'),
  m('Leo', 1, '#2a1a10', 'short', '#3a6ad8', '#2a2a36', '#3a6ad8'),
  m('Sky', 0, '#c89a5a', 'side', '#8fd0f0', '#e8e2d6', '#4ab0e8'),
  m('Aryan', 3, '#0f0b0a', 'spiky', '#e8402c', '#1e2a44', '#ff7a4a'),
  m('Noah', 2, '#4a2a18', 'curly', '#2e8a5a', '#c8b48a', '#4ac08a'),
  m('Rafi', 4, '#100c0a', 'buzz', '#f4f1ec', '#3a3a44', '#d0d0d8'),
  m('Max', 0, '#7a3a1a', 'cap', '#ffcf3a', '#3a5aa8', '#e8402c'),
  m('Zain', 3, '#1a1210', 'side', '#5a3a8a', '#141418', '#9a7ae8'),
  m('Ollie', 1, '#d9a45a', 'short', '#f28a3a', '#5a4a3a', '#f2a03a'),
  m('Kai', 5, '#2a1a10', 'spiky', '#141418', '#6a6a76', '#3ae0c0'),
  m('Rumi', 2, '#3a2418', 'cap', '#2fa58c', '#e8e2d6', '#ffffff'),
  m('Ethan', 0, '#5a3a20', 'curly', '#c8d8e8', '#2a3a5a', '#5a8ad8'),
  m('Samir', 4, '#0f0b0a', 'short', '#b0123a', '#f4eee2', '#ff4a7a'),
]

/** a cute portrait for the lobby, as an SVG string */
export function portrait(a) {
  const hair = a.hair, s = a.style
  const back = {
    long: `<ellipse cx="50" cy="66" rx="30" ry="34" fill="${hair}"/>`,
    braids: `<ellipse cx="24" cy="74" rx="7" ry="20" fill="${hair}"/><ellipse cx="76" cy="74" rx="7" ry="20" fill="${hair}"/>`,
    pony: `<ellipse cx="78" cy="50" rx="10" ry="18" fill="${hair}" transform="rotate(25 78 50)"/>`,
    bun: `<circle cx="50" cy="14" r="12" fill="${hair}"/>`,
    curly: [20, 32, 50, 68, 80].map((x, i) => `<circle cx="${x}" cy="${36 - (i % 2) * 8}" r="13" fill="${hair}"/>`).join(''),
  }[s] || ''
  const top = {
    spiky: [28, 40, 52, 64, 74].map((x) => `<path d="M${x - 8} 34 L${x} 12 L${x + 8} 34Z" fill="${hair}"/>`).join(''),
    cap: `<path d="M22 38 Q50 6 78 38Z" fill="${a.accent}"/><rect x="48" y="34" width="34" height="7" rx="3" fill="${a.accent}"/>`,
    side: `<path d="M22 40 Q30 14 60 16 Q82 18 80 40 Q62 26 22 40Z" fill="${hair}"/>`,
  }[s] || `<path d="M20 46 Q22 12 50 12 Q78 12 80 46 Q74 30 58 28 Q40 34 20 46Z" fill="${hair}"/>`
  const body = a.g === 'f'
    ? `<path d="M30 92 Q50 74 70 92 L78 112 L22 112Z" fill="${a.top}"/>`
    : `<path d="M26 112 Q26 84 50 82 Q74 84 74 112Z" fill="${a.top}"/>`
  return `<svg viewBox="0 0 100 112" xmlns="http://www.w3.org/2000/svg">${back}${body}
    <rect x="44" y="70" width="12" height="12" fill="${a.skin}"/>
    <circle cx="50" cy="50" r="27" fill="${a.skin}"/>${top}
    <circle cx="40" cy="54" r="3.6" fill="#1a1210"/><circle cx="60" cy="54" r="3.6" fill="#1a1210"/>
    <circle cx="41.2" cy="52.6" r="1.1" fill="#fff"/><circle cx="61.2" cy="52.6" r="1.1" fill="#fff"/>
    <ellipse cx="33" cy="62" rx="5" ry="3" fill="#ff8aa0" opacity=".45"/><ellipse cx="67" cy="62" rx="5" ry="3" fill="#ff8aa0" opacity=".45"/>
    <path d="M44 64 Q50 69 56 64" stroke="#8a3a3a" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`
}
