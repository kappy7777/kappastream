/*
 * Websockets. The host holds them (src-tauri/src/net/sockets.rs) and passes on
 * what arrives; reconnecting is up to the caller.
 */

import { Channel, invoke } from '@tauri-apps/api/core'

type Frame =
  | { type: 'open'; refused: string[] }
  | { type: 'event'; topic: string; name: string; data: string }
  | { type: 'lines'; text: string }
  | { type: 'closed'; error: string }

export interface ConnectionHandlers {
  /** `refused` names the topics the server turned down (Kick). */
  onopen: (refused: string[]) => void
  /** One event (Kick). */
  onevent?: (name: string, data: string, topic: string) => void
  /** Lines of chat (Twitch). */
  onlines?: (text: string) => void
  /** Ended or never opened. Not called after close(). */
  onclose: () => void
}

export interface Connection {
  close: () => void
}

let lastSession = 0

/** Open a connection; `prepare` yields what the host command needs. */
export function connect(
  command: 'twitch_chat_open' | 'kick_chat_open' | 'kick_live_open',
  prepare: () => Promise<Record<string, unknown>> | Record<string, unknown>,
  handlers: ConnectionHandlers,
): Connection {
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
        else if (frame.type === 'event') handlers.onevent?.(frame.name, frame.data, frame.topic)
        else if (frame.type === 'lines') handlers.onlines?.(frame.text)
        else end()
      }
      await invoke(command, { ...args, session, onFrame })
      // close() ran while the host was opening.
      if (closed) void invoke('socket_close', { session })
    } catch {
      end()
    }
  })()
  return {
    close: () => {
      if (closed) return
      closed = true
      void invoke('socket_close', { session }).catch(() => {})
    },
  }
}
