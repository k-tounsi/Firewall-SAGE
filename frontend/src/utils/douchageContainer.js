export function normalizeDouchageContainer(value) {
  const code = value.trim().toUpperCase()
  return /^[0-9]+$/.test(code) ? `S${code}` : code
}