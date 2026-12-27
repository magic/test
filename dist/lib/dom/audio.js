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
import { initGlobals } from './globals.js';
import { isObj } from '../guards.js';
import is from '@magic/types';
// State lives on globalThis under a Symbol.for key — same convention as the
// timer registry in globals.ts: two copies of this module (src + dist) can
// coexist in one process and must see the same installed state.
const FAKE_AUDIO_KEY = Symbol.for('@magic/test.fake-audio');
const isFakeAudioState = (v) => isObj(v) && v.installed === true;
const getState = () => {
    const v = globalThis[FAKE_AUDIO_KEY];
    return isFakeAudioState(v) ? v : undefined;
};
const setState = (state) => {
    ;
    globalThis[FAKE_AUDIO_KEY] = state;
};
const fillOf = (pick) => {
    const v = pick(getState() ?? {});
    return is.number(v) ? v : 128;
};
class FakeGainNode {
    gain;
    connect;
    disconnect;
    constructor() {
        this.gain = {
            value: 1,
            setTargetAtTime: (v) => {
                this.gain.value = is.number(v) ? v : Number(v);
            },
            linearRampToValueAtTime: (v) => {
                this.gain.value = is.number(v) ? v : Number(v);
            },
        };
        this.connect = (dest) => dest;
        this.disconnect = () => { };
    }
}
class FakeAudioContext {
    currentTime = 0;
    state = 'running';
    destination;
    constructor() {
        this.destination = { connect: () => { } };
    }
    createGain() {
        return new FakeGainNode();
    }
    createAnalyser() {
        return {
            frequencyBinCount: 64,
            fftSize: 128,
            getByteFrequencyData: (arr) => {
                if (arr) {
                    arr.fill(fillOf(s => s.frequencyFill));
                }
            },
            getByteTimeDomainData: (arr) => {
                if (arr) {
                    arr.fill(fillOf(s => s.timeDomainFill));
                }
            },
            connect: (dest) => dest,
            disconnect: () => { },
        };
    }
    createDynamicsCompressor() {
        return { threshold: { value: 0 } };
    }
    createBufferSource() {
        const param = () => ({ value: 1 });
        return {
            buffer: null,
            onended: null,
            playbackRate: param(),
            detune: param(),
            start: () => { },
            stop: () => { },
            connect: (dest) => dest,
            disconnect: () => { },
        };
    }
    createBuffer(channels, length) {
        return {
            getChannelData: () => new Float32Array(length),
            duration: length / 44100,
            sampleRate: 44100,
            numberOfChannels: channels,
        };
    }
    createMediaElementSource() {
        return { connect: (dest) => dest, disconnect: () => { } };
    }
    createMediaStreamSource() {
        return { connect: (dest) => dest, disconnect: () => { } };
    }
    createStereoPanner() {
        return { pan: { value: 0 }, connect: (dest) => dest, disconnect: () => { } };
    }
    decodeAudioData(_data) {
        return Promise.resolve(this.createBuffer(1, 100));
    }
    resume() {
        this.state = 'running';
        return Promise.resolve();
    }
    suspend() {
        this.state = 'suspended';
        return Promise.resolve();
    }
    close() {
        this.state = 'closed';
        return Promise.resolve();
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
export const initFakeAudio = (opts = {}) => {
    const prev = getState();
    if (prev) {
        // already installed — adopt new fill values, keep the fake
        setState({ ...prev, ...opts });
        return;
    }
    setState({ installed: true, ...opts });
    const { window: win } = initGlobals();
    // Both slots are dynamic-key views, so the fake class assigns directly —
    // no `as typeof AudioContext` pretend needed.
    const w = win;
    w.AudioContext = FakeAudioContext;
    w.webkitAudioContext = FakeAudioContext;
    globalThis.AudioContext = FakeAudioContext;
};
//# sourceMappingURL=audio.js.map