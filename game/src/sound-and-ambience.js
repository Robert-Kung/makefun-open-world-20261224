// Every sound is synthesised here with Web Audio: wind that rises with airspeed, the burner's roar, surf,
// wooden wind chimes in a pentatonic scale, footsteps by surface, and the lighthouse horn.
import { clamp, getSurfaceHeight, getTerrainHeight } from './world-terrain.js';

const CHIME_NOTES = [392, 440, 523.25, 587.33, 659.25, 783.99];

function noiseBuffer(context) {
	const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
	const data = buffer.getChannelData(0);
	let last = 0;
	for (let i = 0; i < data.length; i += 1) {
		last = last * 0.86 + (Math.random() * 2 - 1) * 0.14;
		data[i] = last * 3.2;
	}
	return buffer;
}

export function createSoundscape() {
	let context = null;
	let master;
	let noise;
	let layers;
	let muted = false;
	let chimeWait = 2;
	let stepped = 0;

	function loop(type, frequency, q) {
		const source = context.createBufferSource();
		source.buffer = noise;
		source.loop = true;
		const filter = context.createBiquadFilter();
		Object.assign(filter, { type });
		filter.frequency.value = frequency;
		filter.Q.value = q;
		const gain = context.createGain();
		gain.gain.value = 0;
		source.connect(filter).connect(gain).connect(master);
		source.start();
		return { filter, gain };
	}

	function wake() {
		if (context) return;
		context = new AudioContext();
		master = context.createGain();
		master.gain.value = muted ? 0 : 0.7;
		master.connect(context.destination);
		noise = noiseBuffer(context);
		layers = { wind: loop('bandpass', 420, 0.7), burner: loop('lowpass', 700, 0.4), surf: loop('lowpass', 380, 0.2) };
	}

	function tone(frequency, { type = 'sine', at = 0, length = 1.6, volume = 0.12, bend = 1 } = {}) {
		if (!context) return;
		const start = context.currentTime + at;
		const voice = context.createOscillator();
		const gain = context.createGain();
		voice.type = type;
		voice.frequency.setValueAtTime(frequency, start);
		voice.frequency.exponentialRampToValueAtTime(frequency * bend, start + length);
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
		voice.connect(gain).connect(master);
		voice.start(start);
		voice.stop(start + length + 0.05);
	}

	function footstep(hard) {
		const source = context.createBufferSource();
		source.buffer = noise;
		const filter = context.createBiquadFilter();
		filter.type = 'bandpass';
		filter.frequency.value = hard ? 1500 : 620;
		const gain = context.createGain();
		gain.gain.setValueAtTime(hard ? 0.3 : 0.22, context.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.09);
		source.connect(filter).connect(gain).connect(master);
		source.start(0, Math.random(), 0.1);
	}

	const CUES = {
		'set-off': () => [0, 2, 4].forEach((n, i) => tone(CHIME_NOTES[n] / 2, { at: i * 0.16, type: 'triangle', length: 2.2 })),
		moor: () => tone(196, { type: 'triangle', length: 0.5 }),
		board: () => tone(262, { type: 'triangle', length: 0.6, bend: 1.4 }),
		read: () => [1, 3, 5].forEach((n, i) => tone(CHIME_NOTES[n], { at: i * 0.1 })),
		refuel: () => tone(330, { type: 'triangle', length: 0.4, bend: 1.3 }),
		light: () => {
			tone(98, { type: 'sawtooth', length: 1.4, volume: 0.1, bend: 1.5 });
			[0, 1, 2, 4, 5].forEach((n, i) => tone(CHIME_NOTES[n], { at: 0.25 + i * 0.13, length: 2.4 }));
		},
		deliver: () => {
			for (const f of [98, 147, 196]) tone(f, { type: 'sawtooth', length: 4, volume: 0.08 });
			CHIME_NOTES.forEach((f, i) => tone(f, { at: 0.8 + i * 0.18, length: 3 }));
		},
		dark: () => [3, 1, 0].forEach((n, i) => tone(CHIME_NOTES[n] / 2, { at: i * 0.4, length: 2.4 })),
		waypoint: () => tone(587, { length: 0.3 }),
	};

	function update(journey, dt) {
		if (!context) return;
		const { flight, walker, mode, phase } = journey;
		const now = context.currentTime;
		const flying = mode === 'lantern' && phase === 'travel';
		const body = flying ? flight : walker;
		const breeze = Math.hypot(flight.wind.x, flight.wind.z);
		layers.wind.gain.gain.setTargetAtTime(clamp(0.05 + breeze * 0.018 + (flying ? 0.05 : 0), 0, 0.34), now, 0.4);
		layers.wind.filter.frequency.setTargetAtTime(300 + breeze * 42 + body.y * 3, now, 0.6);
		layers.burner.gain.gain.setTargetAtTime(flying && flight.burning ? 0.55 : flying ? 0.05 : 0, now, 0.07);
		layers.surf.gain.gain.setTargetAtTime((0.2 + 0.08 * Math.sin(journey.time * 0.8)) * clamp(1 - body.y / 45, 0, 1), now, 0.5);
		chimeWait -= dt * (0.4 + breeze * 0.12);
		if (chimeWait <= 0) {
			tone(CHIME_NOTES[Math.floor(Math.random() * 6)], { volume: 0.035, length: 2 });
			chimeWait = 1.4 + Math.random() * 3;
		}
		const pace = Math.floor((walker.stride * 2) / Math.PI);
		if (mode === 'foot' && walker.grounded && pace !== stepped) {
			stepped = pace;
			footstep(getSurfaceHeight(walker.x, walker.z, walker.y) > getTerrainHeight(walker.x, walker.z) + 0.1);
		}
	}
	return {
		wake,
		update,
		cue: (kind) => context && CUES[kind]?.(),
		toggleMute() {
			muted = !muted;
			if (context) master.gain.setTargetAtTime(muted ? 0 : 0.7, context.currentTime, 0.05);
			return muted;
		},
	};
}
