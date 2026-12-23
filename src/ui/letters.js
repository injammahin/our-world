import { create } from 'zustand'
/** the love-letter windows: writing one (to: { id, name }), reading one (open: letter id), the inbox */
export const useLetters = create((set) => ({ write: null, open: null, inbox: false, set }))
