import './app.css'
import App from './App.svelte'
import SettingsWindow from './SettingsWindow.svelte'
import { mount } from 'svelte'

const params = new URLSearchParams(window.location.search)
const RootComponent = params.get('window') === 'settings' ? SettingsWindow : App

const app = mount(RootComponent, {
  target: document.getElementById('app')
})

export default app
