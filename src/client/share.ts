/** Sends a result by the phone's share sheet, or copies it on a computer. Says what happened, for the button. */
export async function shareResult(text: string): Promise<string | null> {
  const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> }
  try {
    if (nav.share && matchMedia('(pointer: coarse)').matches) {
      await nav.share({ text, url: location.origin })
      return null
    }
    await navigator.clipboard.writeText(`${text}\n${location.origin}`)
    return 'Copied'
  } catch {
    // A share sheet that was closed again lands here too; there is nothing to report.
    return null
  }
}
