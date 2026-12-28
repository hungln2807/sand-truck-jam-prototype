/** Small made-up sounds. No sound file: a few tones from the browser. */
let audio: AudioContext | undefined;
let lastGrain = 0;

function tone(from: number, to: number, startMs: number, lengthMs: number, loud = 0.12, shape: OscillatorType = 'sine'): void {
    try {
        audio ??= new AudioContext();
        if (audio.state === 'suspended') void audio.resume();
        const start = audio.currentTime + startMs / 1000;
        const end = start + lengthMs / 1000;
        const voice = audio.createOscillator();
        const volume = audio.createGain();
        voice.type = shape;
        voice.frequency.setValueAtTime(from, start);
        voice.frequency.exponentialRampToValueAtTime(to, end);
        volume.gain.setValueAtTime(0.0001, start);
        volume.gain.exponentialRampToValueAtTime(loud, start + 0.012);
        volume.gain.exponentialRampToValueAtTime(0.0001, end);
        voice.connect(volume).connect(audio.destination);
        voice.start(start);
        voice.stop(end + 0.02);
    } catch {
        // A browser without sound still plays the game.
    }
}

export const SOUND = {
    pick: () => tone(300, 420, 0, 70, 0.09, 'triangle'),
    put: () => tone(320, 220, 0, 90, 0.09, 'triangle'),
    blocked: () => {
        tone(230, 220, 0, 90, 0.07, 'square');
        tone(230, 220, 130, 110, 0.07, 'square');
    },
    drive: () => {
        tone(392, 392, 0, 90, 0.06, 'square');
        tone(494, 494, 0, 90, 0.05, 'square');
        tone(90, 170, 60, 320, 0.12, 'sawtooth');
    },
    /** Many grains fall at once; more than some twenty ticks a second would only be noise. */
    grain: () => {
        const now = performance.now();
        if (now - lastGrain < 45) return;
        lastGrain = now;
        const pitch = 900 + ((now * 7) % 500);
        tone(pitch, pitch * 0.7, 0, 35, 0.035, 'triangle');
    },
    full: () => [660, 880, 1175].forEach((pitch, i) => tone(pitch, pitch, i * 70, 130, 0.1)),
    place: () => tone(440, 880, 0, 220, 0.12, 'triangle'),
    won: () => [523, 659, 784, 1047, 1319].forEach((pitch, i) => tone(pitch, pitch, i * 110, 260, 0.12, 'triangle')),
    lost: () => {
        tone(330, 260, 0, 260, 0.12, 'triangle');
        tone(250, 170, 220, 420, 0.12, 'triangle');
    }
} as const;
