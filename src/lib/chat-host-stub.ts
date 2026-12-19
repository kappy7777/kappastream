/*
 * Test stand-in for the host's side of a Twitch chat connection. Use it as the
 * mock of '@tauri-apps/api/core'; every other command fails.
 */

type Frame = { type: 'open'; refused: string[] } | { type: 'lines'; text: string } | { type: 'closed'; error: string }

export interface HostConnection {
  channel: string
  open: () => void
  lines: (text: string) => void
  /** The connection ended or never came about. */
  fail: () => void
}

export const connections: HostConnection[] = []
export const closed: number[] = []

export function latest(): HostConnection {
  return connections[connections.length - 1]!
}

class Channel {
  onmessage: (frame: Frame) => void = () => {}
}

export const core = {
  Channel,
  isTauri: () => false,
  invoke: async (cmd: string, args: { channel: string; session: number; onFrame: Channel }): Promise<void> => {
    if (cmd === 'socket_close') {
      closed.push(args.session)
      return
    }
    if (cmd !== 'twitch_chat_open') throw new Error('no such command here: ' + cmd)
    const send = (frame: Frame) => args.onFrame.onmessage(frame)
    connections.push({
      channel: args.channel,
      open: () => send({ type: 'open', refused: [] }),
      lines: (text) => send({ type: 'lines', text }),
      fail: () => send({ type: 'closed', error: 'gone' }),
    })
  },
}
