import { SHELF_SCREEN_WIDTH_RATIO } from '../lib/constants.js'

const items = []
const listeners = new Set()

function emit() {
  for (const fn of listeners) fn(getItems())
}

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function store(item) {
  const idx = items.findIndex((x) => x.id === item.id)
  if (idx >= 0) items.splice(idx, 1)
  items.push(item)
  emit()
}

/**
 * @returns {object | null}
 */
export function retrieve(id) {
  const idx = items.findIndex((x) => x.id === id)
  if (idx < 0) return null
  const [item] = items.splice(idx, 1)
  emit()
  return item
}

export function remove(id) {
  const idx = items.findIndex((x) => x.id === id)
  if (idx < 0) return false
  items.splice(idx, 1)
  emit()
  return true
}

export function getItems() {
  return items.slice()
}

/**
 * Right SHELF_SCREEN_WIDTH_RATIO of the viewport.
 */
export function isInShelfZone(screenX, _screenY, viewportW, _viewportH) {
  return screenX >= viewportW * (1 - SHELF_SCREEN_WIDTH_RATIO)
}
