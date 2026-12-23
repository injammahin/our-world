// The garden's memory: flowers planted together and love letters. The server keeps them, and this
// browser keeps its own copy too (and hands it back when it joins), so they survive server restarts.
import { create } from 'zustand'

const KEY = 'garden-kept'
export const useKeep = create((set) => ({ items: [], set }))
const map = new Map()
let sender = null
export const setKeepSender = (fn) => { sender = fn }

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const save = () => {
  try {
    const list = [...map.values()].sort((a, b) => a.t - b.t).slice(-400)
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch { /* storage full or private mode */ }
}
for (const it of load()) if (it && it.id) map.set(it.id, it)
const publish = () => useKeep.getState().set({ items: [...map.values()] })
publish()

const ok = (it) => it && typeof it === 'object' && typeof it.id === 'string' && (it.type === 'flower' || it.type === 'letter') && Number.isFinite(it.x) && Number.isFinite(it.z)
/** things from the server or another player */
export function mergeKept(items) {
  let n = 0
  for (const it of items || []) if (ok(it) && !map.has(it.id)) { map.set(it.id, it); n++ }
  if (n) { save(); publish() }
}
/** what this browser remembers, to hand to the server (or peers) on joining */
export const allKept = () => [...map.values()]
/** plant / write something new */
export function keepItem(it) {
  it = { ...it, id: it.id || `${it.type[0]}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, t: it.t || Date.now() }
  map.set(it.id, it)
  save(); publish()
  sender?.([it])
  return it
}
const READ = 'garden-letters-read'
export const isRead = (id) => { try { return JSON.parse(localStorage.getItem(READ) || '[]').includes(id) } catch { return false } }
export const markRead = (id) => { try { const a = JSON.parse(localStorage.getItem(READ) || '[]'); if (!a.includes(id)) { a.push(id); localStorage.setItem(READ, JSON.stringify(a.slice(-500))) } } catch { /* */ } publish() }
