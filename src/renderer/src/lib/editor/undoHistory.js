export function createSnapshotHistory({ maxEntries = 150, mergeWindowMs = 700, isSame } = {}) {
  let stack = []
  let index = -1
  let lastEditTime = 0
  let lastEditKind = 'init'

  return {
    reset(initialSnapshot) {
      stack = [initialSnapshot]
      index = 0
      lastEditTime = 0
      lastEditKind = 'init'
    },
    current() {
      return index >= 0 ? stack[index] : null
    },
    record(snapshot, { kind = 'replace', forceNew = false, onSame } = {}) {
      const cur = stack[index]
      if (cur && isSame(cur, snapshot)) {
        if (onSame) onSame(cur, snapshot)
        return
      }
      const now = Date.now()
      if (index < stack.length - 1) {
        stack = stack.slice(0, index + 1)
      }
      const canMerge =
        !forceNew &&
        index > 0 &&
        lastEditKind === kind &&
        (kind === 'insert' || kind === 'delete') &&
        now - lastEditTime < mergeWindowMs
      if (canMerge) {
        stack[index] = snapshot
      } else {
        stack.push(snapshot)
        if (stack.length > maxEntries) {
          stack.shift()
        }
        index = stack.length - 1
      }
      lastEditTime = now
      lastEditKind = kind
    },
    undo() {
      if (index <= 0) return null
      index -= 1
      lastEditKind = 'replace'
      lastEditTime = 0
      return stack[index] || null
    },
    redo() {
      if (index >= stack.length - 1) return null
      index += 1
      lastEditKind = 'replace'
      lastEditTime = 0
      return stack[index] || null
    }
  }
}
