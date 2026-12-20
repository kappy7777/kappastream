// The floating window loads the same page as the main one, with this hash.
export const PIP_HASH = '#pip'

/** Whether this page is the floating window. */
export function isPipWindow(): boolean {
  return typeof window !== 'undefined' && window.location.hash.startsWith(PIP_HASH)
}
