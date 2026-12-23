// A little scoreboard kept on this phone: wins and losses against each friend, across all the games.
import { create } from 'zustand'

const KEY = 'garden-score'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch { return {} } }
export const useScore = create((set) => ({ by: load(), set }))
const norm = (n) => String(n || 'Someone').trim().toLowerCase().slice(0, 24)

/** a game finished against `name`: won = true / false (a draw records nothing) */
export function record(name, won, game) {
  const by = { ...useScore.getState().by }, k = norm(name)
  const r = { w: 0, l: 0, ...(by[k] || {}) }
  if (won) r.w++; else r.l++
  r.last = game; r.name = name; r.t = Date.now()
  by[k] = r
  try { localStorage.setItem(KEY, JSON.stringify(by)) } catch { /* private mode */ }
  useScore.getState().set({ by })
}
export const scoreOf = (name) => useScore.getState().by[norm(name)] || { w: 0, l: 0 }
