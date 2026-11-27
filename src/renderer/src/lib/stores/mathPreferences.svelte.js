// Reactive preference store for compact inline fractions

let compactInlineMathHover = $state(true)

export function getCompactInlineMathHover() {
  return compactInlineMathHover
}

export function setCompactInlineMathHover(enabled) {
  compactInlineMathHover = enabled !== false
}
