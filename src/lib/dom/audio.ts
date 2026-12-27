/**
 * Fake AudioContext + WebAudio surface for tests that exercise
 * audio-reactive code (analyser-driven visuals, audio graphs) in the
 * happy-dom environment, which ships no Web Audio.
 *
 * The fake answers the node-construction probes real code makes
 * (createGain/createAnalyser/createBufferSource/...) and feeds stable byte
 * values from the analyser so consumers can assert on "signal level"
 * behavior. No audio is decoded or played.
 *
 * Opt-in: initFakeAudio replaces the AudioContext globals; it is never
 * installed automatically by initGlobals.
 */

import { initGlobals } from './globals.js'
import { isObj } from '../guards.js'

import is from '@magic/types'

export type FakeAudioOptions = {
  /**
   * Byte value written by `getByteTimeDomainData` on every call.
   * 128 is the byte value of a centered (silent) waveform. Default: 128.
   */
  timeDomainFill?: number
  /**
   * Byte value written by `getByteFrequencyData` on every call.
   * NOTE: 128 means "mid-loud" for frequency data (0 = noise floor,
   * 255 = max energy); the default matches the historic value consumers
   * grew up with. Default: 128.
   */
  frequencyFill?: number
}

// State lives on globalThis under a Symbol.for key — same convention as the
// timer registry in globals.ts: two copies of this module (src + dist) can
// coexist in one process and must see the same installed state.
const FAKE_AUDIO_KEY = Symbol.for('@magic/test.fake-audio')

type FakeAudioState = FakeAudioOptions & { installed: true }

const isFakeAudioState = (v: unknown): v is FakeAudioState => isObj(v) && v.installed === true

const getState = (): FakeAudioState | undefined => {
  const v = (globalThis as Record<PropertyKey, unknown>)[FAKE_AUDIO_KEY]
  return isFakeAudioState(v) ? v : undefined
}

const setState = (state: FakeAudioState): void => {
  ;(globalThis as Record<PropertyKey, unknown>)[FAKE_AUDIO_KEY] = state
}

const fillOf = (pick: (s: FakeAudioOptions) => number | undefined): number => {
  const v = pick(getState() ?? {})
  return is.number(v) ? v : 128
}

class FakeGainNode {
  gain: {
    value: number
    setTargetAtTime: (v: number, startTime?: number, timeConstant?: number) => void
    linearRampToValueAtTime: (v: number, endTime?: number) => void
  }
  connect: <T>(dest: T) => T
  disconnect: () => void
  constructor() {
    this.gain = {
      value: 1,
      setTargetAtTime: (v: number) => {
        this.gain.value = is.number(v) ? v : Number(v)
      },
      linearRampToValueAtTime: (v: number) => {
        this.gain.value = is.number(v) ? v : Number(v)
      },
    }
    this.connect = <T>(dest: T): T => dest
    this.disconnect = () => {}
  }
}

class FakeAudioContext {
  currentTime = 0
  state: 'running' | 'suspended' | 'closed' = 'running'
  destination: { connect: () => void }
  constructor() {
    this.destination = { connect: () => {} }
  }
  createGain(): FakeGainNode {
    return new FakeGainNode()
  }
  createAnalyser(): {
    frequencyBinCount: number
    fftSize: number
    getByteFrequencyData: (arr: Uint8Array) => void
    getByteTimeDomainData: (arr: Uint8Array) => void
    connect: <T>(dest: T) => T
    disconnect: () => void
  } {
    return {
      frequencyBinCount: 64,
      fftSize: 128,
      getByteFrequencyData: (arr: Uint8Array) => {
        if (arr) {
          arr.fill(fillOf(s => s.frequencyFill))
        }
      },
      getByteTimeDomainData: (arr: Uint8Array) => {
        if (arr) {
          arr.fill(fillOf(s => s.timeDomainFill))
        }
      },
      connect: <T>(dest: T): T => dest,
      disconnect: () => {},
    }
  }
  createDynamicsCompressor(): { threshold: { value: number } } {
    return { threshold: { value: 0 } }
  }
  createBufferSource(): {
    buffer: unknown
    onended: (() => void) | null
    playbackRate: { value: number }
    detune: { value: number }
    start: () => void
    stop: () => void
    connect: <T>(dest: T) => T
    disconnect: () => void
  } {
    const param = () => ({ value: 1 })
    return {
      buffer: null,
      onended: null,
      playbackRate: param(),
      detune: param(),
      start: () => {},
      stop: () => {},
      connect: <T>(dest: T): T => dest,
      disconnect: () => {},
    }
  }
  createBuffer(
    channels: number,
    length: number,
  ): {
    getChannelData: (channel: number) => Float32Array
    duration: number
    sampleRate: number
    numberOfChannels: number
  } {
    return {
      getChannelData: () => new Float32Array(length),
      duration: length / 44100,
      sampleRate: 44100,
      numberOfChannels: channels,
    }
  }
  createMediaElementSource(): { connect: <T>(dest: T) => T; disconnect: () => void } {
    return { connect: <T>(dest: T): T => dest, disconnect: () => {} }
  }
  createMediaStreamSource(): { connect: <T>(dest: T) => T; disconnect: () => void } {
    return { connect: <T>(dest: T): T => dest, disconnect: () => {} }
  }
  createStereoPanner(): {
    pan: { value: number }
    connect: <T>(dest: T) => T
    disconnect: () => void
  } {
    return { pan: { value: 0 }, connect: <T>(dest: T): T => dest, disconnect: () => {} }
  }
  decodeAudioData(_data: ArrayBuffer): Promise<ReturnType<FakeAudioContext['createBuffer']>> {
    return Promise.resolve(this.createBuffer(1, 100))
  }
  resume(): Promise<void> {
    this.state = 'running'
    return Promise.resolve()
  }
  suspend(): Promise<void> {
    this.state = 'suspended'
    return Promise.resolve()
  }
  close(): Promise<void> {
    this.state = 'closed'
    return Promise.resolve()
  }
}

/**
 * Install a fake AudioContext on `window.AudioContext`,
 * `window.webkitAudioContext` and `globalThis.AudioContext`.
 *
 * Idempotent: a second call keeps the installed fake but updates the
 * analyser fill values from `opts`, so a suite can retune the "signal level"
 * between phases without reinstalling.
 */
export const initFakeAudio = (opts: FakeAudioOptions = {}): void => {
  const prev = getState()
  if (prev) {
    // already installed — adopt new fill values, keep the fake
    setState({ ...prev, ...opts })
    return
  }
  setState({ installed: true, ...opts })

  const { window: win } = initGlobals()
  // Both slots are dynamic-key views, so the fake class assigns directly —
  // no `as typeof AudioContext` pretend needed.
  const w = win as unknown as Record<PropertyKey, unknown>
  w.AudioContext = FakeAudioContext
  w.webkitAudioContext = FakeAudioContext
  ;(globalThis as Record<PropertyKey, unknown>).AudioContext = FakeAudioContext
}
