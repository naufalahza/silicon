import test from 'node:test'
import assert from 'node:assert/strict'
import { HOTKEY_ACTIONS, resolveHotkeyMap } from '../src/renderer/src/lib/hotkeys.js'
import { handleWorkspaceKeydownEvent } from '../src/renderer/src/lib/graph/workspaceKeydownHandler.js'

function createKeyEvent({ key, code, ctrlKey = false, metaKey = false, altKey = false, shiftKey = false, repeat = false } = {}) {
  let prevented = false
  return {
    key,
    code,
    ctrlKey,
    metaKey,
    altKey,
    shiftKey,
    repeat,
    target: null,
    preventDefault() {
      prevented = true
    },
    get defaultPrevented() {
      return prevented
    }
  }
}

test('hotkeys: close-tab terdaftar dengan default Ctrl + W', () => {
  const action = HOTKEY_ACTIONS.find((a) => a.id === 'close-tab')
  assert.ok(action)
  assert.equal(action.defaultCombo, 'Ctrl + W')
  const map = resolveHotkeyMap({})
  assert.equal(map['close-tab'], 'Ctrl + W')
})

test('workspaceKeydownHandler: Ctrl+1..9 mengaktifkan tab indeks 0..8 dan memanggil preventDefault', () => {
  const activated = []
  const resolvedHotkeys = resolveHotkeyMap({})

  for (let n = 1; n <= 9; n++) {
    const ev = createKeyEvent({ key: String(n), code: `Digit${n}`, ctrlKey: true })
    handleWorkspaceKeydownEvent(ev, {
      resolvedHotkeys,
      newFolderModal: { open: false },
      activateTabByIndex: (idx) => activated.push(idx)
    })
    assert.equal(ev.defaultPrevented, true)
  }

  assert.deepEqual(activated, [0, 1, 2, 3, 4, 5, 6, 7, 8])
})

test('workspaceKeydownHandler: Ctrl+W menutup tab aktif dan mengabaikan key repeat', () => {
  let closeCount = 0
  const resolvedHotkeys = resolveHotkeyMap({})

  const ev1 = createKeyEvent({ key: 'w', code: 'KeyW', ctrlKey: true, repeat: false })
  handleWorkspaceKeydownEvent(ev1, {
    resolvedHotkeys,
    newFolderModal: { open: false },
    closeActiveTab: () => {
      closeCount += 1
    }
  })
  assert.equal(ev1.defaultPrevented, true)
  assert.equal(closeCount, 1)

  const evRepeat = createKeyEvent({ key: 'w', code: 'KeyW', ctrlKey: true, repeat: true })
  handleWorkspaceKeydownEvent(evRepeat, {
    resolvedHotkeys,
    newFolderModal: { open: false },
    closeActiveTab: () => {
      closeCount += 1
    }
  })
  assert.equal(evRepeat.defaultPrevented, true)
  assert.equal(closeCount, 1)
})
