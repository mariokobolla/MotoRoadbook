export async function copyToClipboard(text: string) {
  if (!navigator.clipboard?.writeText) throw new Error('Zwischenablage nicht verfügbar. Text bitte markieren und manuell kopieren.')
  await navigator.clipboard.writeText(text)
}
