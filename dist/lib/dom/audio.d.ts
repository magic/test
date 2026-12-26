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
export type FakeAudioOptions = {
    /**
     * Byte value written by `getByteTimeDomainData` on every call.
     * 128 is the byte value of a centered (silent) waveform. Default: 128.
     */
    timeDomainFill?: number;
    /**
     * Byte value written by `getByteFrequencyData` on every call.
     * NOTE: 128 means "mid-loud" for frequency data (0 = noise floor,
     * 255 = max energy); the default matches the historic value consumers
     * grew up with. Default: 128.
     */
    frequencyFill?: number;
};
/**
 * Install a fake AudioContext on `window.AudioContext`,
 * `window.webkitAudioContext` and `globalThis.AudioContext`.
 *
 * Idempotent: a second call keeps the installed fake but updates the
 * analyser fill values from `opts`, so a suite can retune the "signal level"
 * between phases without reinstalling.
 */
export declare const initFakeAudio: (opts?: FakeAudioOptions) => void;
