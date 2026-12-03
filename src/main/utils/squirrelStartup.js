import { app } from 'electron'
import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { basename, dirname, resolve } from 'path'

function runSquirrelUpdate(args, done) {
  const updateExe = resolve(dirname(process.execPath), '..', 'Update.exe')
  if (!existsSync(updateExe)) {
    done()
    return
  }

  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    done()
  }

  try {
    const child = spawn(updateExe, args, {
      detached: true,
      shell: false,
      windowsHide: true
    })
    child.once('close', finish)
    child.once('error', finish)
  } catch {
    finish()
  }
}

/**
 * Menangani argumen lifecycle Squirrel.Windows (--squirrel-install, --squirrel-updated,
 * --squirrel-uninstall, --squirrel-obsolete) agar shortcut terbuat/dihapus bersih tanpa
 * membuka jendela aplikasi saat proses instalasi atau uninstall.
 */
export function handleSquirrelStartupEvent() {
  if (process.platform !== 'win32') return false

  const squirrelCommand = process.argv[1]
  if (!squirrelCommand || !squirrelCommand.startsWith('--squirrel-')) {
    return false
  }

  const exeName = basename(process.execPath)

  switch (squirrelCommand) {
    case '--squirrel-install':
    case '--squirrel-updated':
      runSquirrelUpdate([`--createShortcut=${exeName}`], () => app.quit())
      return true
    case '--squirrel-uninstall':
      runSquirrelUpdate([`--removeShortcut=${exeName}`], () => app.quit())
      return true
    case '--squirrel-obsolete':
      app.quit()
      return true
    default:
      return false
  }
}
