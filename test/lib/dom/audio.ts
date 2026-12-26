import type { Test } from '#src/types.js'

import { initFakeAudio } from '#lib/dom/audio.js'

// structural fake surface — the DOM lib signatures (3-arg setTargetAtTime,
// callback-style decodeAudioData, noUncheckedIndexedAccess array reads) are
// stricter than what audio-reactive code under test actually calls
type Param = { value: number }
type FakeCtx = {
  state: string
  destination: object
  createGain(): {
    gain: Param & {
      setTargetAtTime: (v: number) => void
      linearRampToValueAtTime: (v: number) => void
    }
    connect: (d: object) => object
  }
  createAnalyser(): {
    frequencyBinCount: number
    fftSize: number
    getByteFrequencyData: (a: Uint8Array) => void
    getByteTimeDomainData: (a: Uint8Array) => void
  }
  createDynamicsCompressor(): { threshold: Param }
  createBufferSource(): {
    playbackRate: Param
    detune: Param
    buffer: unknown
    start: () => void
    stop: () => void
  }
  createBuffer(
    c: number,
    l: number,
  ): {
    getChannelData: (n: number) => Float32Array
    duration: number
    sampleRate: number
    numberOfChannels: number
  }
  createMediaElementSource(el: unknown): { connect: (d: unknown) => unknown }
  createMediaStreamSource(s: unknown): { connect: (d: unknown) => unknown; disconnect: () => void }
  createStereoPanner(): { pan: Param }
  decodeAudioData(d: ArrayBuffer): Promise<{
    getChannelData: (n: number) => Float32Array
    numberOfChannels: number
  }>
  suspend(): Promise<void>
  resume(): Promise<void>
  close(): Promise<void>
}

const newCtx = (): FakeCtx => {
  initFakeAudio()
  return new (globalThis.AudioContext as unknown as new () => FakeCtx)()
}

export default [
  {
    fn: () => {
      initFakeAudio()
      const w = window as unknown as Record<PropertyKey, unknown>
      return [
        typeof globalThis.AudioContext === 'function',
        typeof w.AudioContext === 'function',
        typeof w.webkitAudioContext === 'function',
        globalThis.AudioContext === w.AudioContext,
      ]
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'initFakeAudio installs the fake on globalThis, window and webkitAudioContext',
  },
  {
    fn: () => {
      const ctx = newCtx()
      const gain = ctx.createGain()
      gain.gain.setTargetAtTime(0.5)
      const mid = gain.gain.value
      gain.gain.linearRampToValueAtTime(0.25)
      const dest = ctx.destination
      return [
        ctx.state === 'running',
        mid === 0.5,
        gain.gain.value === 0.25,
        gain.connect(dest) === dest,
      ]
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'gain node: ramp methods update value, connect returns the destination',
  },
  {
    fn: () => {
      // one sequential fn: the fill state is shared, so default/retuned/
      // restored must not interleave with sibling tests
      const ctx = newCtx()
      const analyser = ctx.createAnalyser()
      const time = new Uint8Array(4)
      const freq = new Uint8Array(4)
      analyser.getByteTimeDomainData(time)
      analyser.getByteFrequencyData(freq)
      const defaults: number[] = [time[0] ?? -1, freq[0] ?? -1]
      initFakeAudio({ timeDomainFill: 255, frequencyFill: 0 })
      analyser.getByteTimeDomainData(time)
      analyser.getByteFrequencyData(freq)
      const retuned: number[] = [time[0] ?? -1, freq[0] ?? -1]
      initFakeAudio({ timeDomainFill: 128, frequencyFill: 128 })
      analyser.getByteTimeDomainData(time)
      analyser.getByteFrequencyData(freq)
      const restored: number[] = [time[0] ?? -1, freq[0] ?? -1]
      // a retune with NO opts must keep the previous values (merge, not reset)
      initFakeAudio({ timeDomainFill: 200, frequencyFill: 10 })
      initFakeAudio()
      analyser.getByteTimeDomainData(time)
      analyser.getByteFrequencyData(freq)
      const kept: number[] = [time[0] ?? -1, freq[0] ?? -1]
      initFakeAudio({ timeDomainFill: 128, frequencyFill: 128 })
      return [
        defaults,
        retuned,
        restored,
        kept,
        analyser.frequencyBinCount === 64,
        typeof analyser.fftSize === 'number',
      ]
    },
    expect: (v: unknown[]) =>
      JSON.stringify(v.slice(0, 4)) ===
        JSON.stringify([
          [128, 128],
          [255, 0],
          [128, 128],
          [200, 10],
        ]) &&
      v[4] === true &&
      v[5] === true,
    info: 'analyser fills default to 128, are retunable via initFakeAudio opts, and an opts-less re-call keeps them',
  },
  {
    fn: () => {
      const ctx = newCtx()
      const source = ctx.createBufferSource()
      source.playbackRate.value = 2
      const buffer = ctx.createBuffer(2, 88200)
      source.buffer = buffer
      source.start()
      source.stop()
      return [
        source.playbackRate.value === 2,
        typeof source.detune.value === 'number',
        buffer.getChannelData(0).length === 88200,
        buffer.duration === 2,
        buffer.sampleRate === 44100,
        buffer.numberOfChannels === 2,
      ]
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'buffer source + buffer: params writable, createBuffer answers duration/channels',
  },
  {
    fn: async () => {
      const ctx = newCtx()
      const buffer = await ctx.decodeAudioData(new ArrayBuffer(4))
      return [buffer.getChannelData(0).length === 100, buffer.numberOfChannels === 1]
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'decodeAudioData resolves a small buffer',
  },
  {
    fn: async () => {
      const ctx = newCtx()
      await ctx.suspend()
      const suspended = ctx.state
      await ctx.resume()
      const running = ctx.state
      await ctx.close()
      return [suspended === 'suspended', running === 'running', ctx.state === 'closed']
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'suspend/resume/close transition the context state',
  },
  {
    fn: () => {
      const ctx = newCtx()
      const compressor = ctx.createDynamicsCompressor()
      const panner = ctx.createStereoPanner()
      panner.pan.value = -0.5
      const media = ctx.createMediaElementSource(document.createElement('audio'))
      const stream = ctx.createMediaStreamSource(new MediaStream())
      return [
        compressor.threshold.value === 0,
        panner.pan.value === -0.5,
        typeof media.connect === 'function',
        typeof stream.connect === 'function',
        typeof stream.disconnect === 'function',
      ]
    },
    expect: (v: unknown[]) => v.every(x => x === true),
    info: 'compressor, panner and media source nodes answer the construction probes',
  },
] satisfies Test[]
