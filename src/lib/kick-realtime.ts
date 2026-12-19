/*
 * Connections to Kick's realtime server. The host holds the sockets (see
 * kick_realtime.rs) and passes every event through as it arrived; reconnecting
 * is up to the caller.
 */

import { Channel, invoke } from '@tauri-apps/api/core'

type Frame =
  | { type: 'open'; refused: string[] }
  | { type: 'event'; topic: string; name: string; data: string }
  | { type: 'closed'; error: string }

export interface KickConnectionHandlers {
  /** `refused` names the topics the server turned down. */
  onopen: (refused: string[]) => void
  onevent: (name: string, data: string, topic: string) => void
  /** Ended or never opened. Not called after close(). */
  onclose: () => void
}

export interface KickConnection {
  close: () => void
}

let lastSession = 0

/** Open a connection; `prepare` yields what the host command needs. */
export function connectKick(
  command: 'kick_chat_open' | 'kick_live_open',
  prepare: () => Promise<Record<string, unknown>> | Record<string, unknown>,
  handlers: KickConnectionHandlers,
): KickConnection {
  const session = ++lastSession
  let closed = false
  const end = (): void => {
    if (closed) return
    closed = true
    handlers.onclose()
  }
  void (async () => {
    try {
      const args = await prepare()
      if (closed) return
      const onFrame = new Channel<Frame>()
      onFrame.onmessage = (frame) => {
        if (closed) return
        if (frame.type === 'open') handlers.onopen(frame.refused)
        else if (frame.type === 'event') handlers.onevent(frame.name, frame.data, frame.topic)
        else end()
      }
      // A fresh id per connection: Kick's server wants one, and a lasting one
      // would tie the visits together.
      const clientId = crypto.randomUUID()
      await invoke(command, { ...args, session, clientId, onFrame })
      // close() ran while the host was opening.
      if (closed) void invoke('kick_realtime_close', { session })
    } catch {
      end()
    }
  })()
  return {
    close: () => {
      if (closed) return
      closed = true
      void invoke('kick_realtime_close', { session }).catch(() => {})
    },
  }
}
