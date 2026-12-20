import { describe, it, expect } from 'vitest'
import {
  compareVersion,
  belowStreamlinkFloor,
  streamlinkFloorHint,
  MIN_STREAMLINK_VERSION,
  MIN_STREAMLINK_VERSION_KICK,
} from './streamlink-floor'

describe('streamlink floor: version compare', () => {
  it('orders plain dotted versions', () => {
    expect(compareVersion('5.0.0', '6.0.0')).toBeLessThan(0)
    expect(compareVersion('6.0.0', '6.0.0')).toBe(0)
    expect(compareVersion('7.3.0', '6.0.0')).toBeGreaterThan(0)
    expect(compareVersion('6.10.0', '6.9.0')).toBeGreaterThan(0)
  })

  it('treats missing parts as zero', () => {
    expect(compareVersion('6', '6.0.0')).toBe(0)
    expect(compareVersion('5.9', '6.0.0')).toBeLessThan(0)
  })
})

describe('streamlink floor: hint condition', () => {
  it('flags only versions below the floor', () => {
    expect(belowStreamlinkFloor('5.9.2')).toBe(true)
    expect(belowStreamlinkFloor('6.0.0')).toBe(false)
    expect(belowStreamlinkFloor('10.0.0')).toBe(false)
    // Unknown version never hints.
    expect(belowStreamlinkFloor(null)).toBe(false)
    expect(belowStreamlinkFloor(undefined)).toBe(false)
  })

  it('composes the hint only for below-floor versions', () => {
    const hint = streamlinkFloorHint('5.9.2', 'somechannel')
    expect(hint).toContain('5.9.2')
    expect(hint).toContain(MIN_STREAMLINK_VERSION)
    // At or above the floor (or unknown) the error text stays untouched.
    expect(streamlinkFloorHint('6.0.0', 'somechannel')).toBeNull()
    expect(streamlinkFloorHint('7.3.0', 'somechannel')).toBeNull()
    expect(streamlinkFloorHint(null, 'somechannel')).toBeNull()
  })

  it('asks for more on Kick', () => {
    // A channel, a video and a clip.
    for (const key of [
      'kick:somechannel',
      'kick:7/01a28a1d-9fd8-79a0-a72c-17f505eb1dba',
      'kick:somechannel/clip_01M9',
    ]) {
      const hint = streamlinkFloorHint('6.6.2', key)
      expect(hint).toContain('6.6.2')
      expect(hint).toContain(MIN_STREAMLINK_VERSION_KICK)
      expect(streamlinkFloorHint('7.2.0', key)).toBeNull()
      expect(streamlinkFloorHint(null, key)).toBeNull()
    }
    expect(streamlinkFloorHint('6.6.2', 'somechannel')).toBeNull()
  })
})
