let showCodeBlockLineNumbers = $state(false)

export function getShowCodeBlockLineNumbers() {
  return showCodeBlockLineNumbers
}

export function setShowCodeBlockLineNumbers(enabled) {
  const next = enabled === true
  showCodeBlockLineNumbers = next
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.codeLineNumbers = next ? 'on' : 'off'
  }
}
