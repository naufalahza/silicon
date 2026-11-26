import './app.css'
import { mount } from 'svelte'

const params = new URLSearchParams(window.location.search)
const isSettingsWindow = params.get('window') === 'settings'

async function bootstrap() {
  const mod = isSettingsWindow
    ? await import('./SettingsWindow.svelte')
    : await import('./App.svelte')
  return mount(mod.default, {
    target: document.getElementById('app')
  })
}

export default bootstrap()
