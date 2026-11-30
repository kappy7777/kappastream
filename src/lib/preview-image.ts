// Stream preview images come as a template URL ("…-{width}x{height}.jpg").

/** The preview at a size, or '' without one. `tick` changes the URL so a
 *  long-lived view picks up the new frame Twitch renders every few minutes. */
export function previewImage(template: string | undefined, width: number, height: number, tick = 0): string {
  if (!template) return ''
  const url = template.replace('{width}', String(width)).replace('{height}', String(height))
  return tick > 0 ? `${url}?t=${tick}` : url
}
