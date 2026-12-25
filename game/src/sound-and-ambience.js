// Every sound is synthesised with Web Audio: wind that rises with airspeed, the burner's roar, surf, pentatonic
// wind chimes, footsteps by surface and the lighthouse horn.
import {clamp, groundAt, surfaceAt} from './world-terrain.js';

const {floor, hypot, PI, random, sin} = Math;
const CHIMES = [392, 440, 523.25, 587.33, 659.25, 783.99];

export function createSoundscape() {
	let context = null,
		master,
		noise,
		layers,
		muted = false,
		chimeWait = 2,
		stepped = 0;
	function hiss(type, frequency, loop = true) {
		const source = new AudioBufferSourceNode(context, {buffer: noise, loop}),
			filter = new BiquadFilterNode(context, {type, frequency, Q: .6}),
			gain = new GainNode(context, {gain: 0});
		source.connect(filter).connect(gain).connect(master);
		source.start(0, random(), loop ? undefined : .1);
		return {filter, gain};
	}
	function wake() {
		if (context) return;
		context = new AudioContext();
		master = new GainNode(context, {gain: muted ? 0 : .7});
		master.connect(context.destination);
		noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
		let last = 0;
		noise.getChannelData(0).forEach((_, i, data) => (data[i] = 3.2 * (last = last * .86 + (random() * 2 - 1) * .14)));
		layers = {wind: hiss('bandpass', 420), burner: hiss('lowpass', 700), surf: hiss('lowpass', 380)};
	}
	function tone(frequency, {type = 'sine', at = 0, length = 1.6, volume = .12, bend = 1} = {}) {
		const start = context.currentTime + at,
			voice = new OscillatorNode(context, {type, frequency}),
			gain = new GainNode(context, {gain: 0});
		voice.frequency.setValueAtTime(frequency, start);
		voice.frequency.exponentialRampToValueAtTime(frequency * bend, start + length);
		gain.gain.setValueAtTime(.0001, start);
		gain.gain.exponentialRampToValueAtTime(volume, start + .015);
		gain.gain.exponentialRampToValueAtTime(.0001, start + length);
		voice.connect(gain).connect(master);
		voice.start(start);
		voice.stop(start + length);
	}
	const chord = (notes, gap, more) => notes.forEach((n, i) => tone(CHIMES[n] * (more.pitch ?? 1), {...more, at: (more.at ?? 0) + i * gap}));
	const CUES = {
		'set-off': () => chord([0, 2, 4], .16, {pitch: .5, type: 'triangle', length: 2.2}),
		moor: () => tone(196, {type: 'triangle', length: .5}),
		board: () => tone(262, {type: 'triangle', length: .6, bend: 1.4}),
		read: () => chord([1, 3, 5], .1, {}),
		refuel: () => tone(330, {type: 'triangle', length: .4, bend: 1.3}),
		light: () => {
			tone(98, {type: 'sawtooth', length: 1.4, volume: .1, bend: 1.5});
			chord([0, 1, 2, 4, 5], .13, {at: .25, length: 2.4});
		},
		deliver: () => {
			for (const f of [98, 147, 196]) tone(f, {type: 'sawtooth', length: 4, volume: .08});
			chord([0, 1, 2, 3, 4, 5], .18, {at: .8, length: 3});
		},
		dark: () => chord([3, 1, 0], .4, {pitch: .5, length: 2.4}),
		waypoint: () => tone(587, {length: .3}),
	};
	function update({flight, walker, mode, phase, time}, dt) {
		if (!context) return;
		const now = context.currentTime,
			flying = mode === 'lantern' && phase === 'travel',
			{y} = flying ? flight : walker,
			breeze = hypot(flight.wind.x, flight.wind.z),
			glide = (param, value, pace) => param.setTargetAtTime(value, now, pace);
		glide(layers.wind.gain.gain, clamp(.05 + breeze * .018 + (flying ? .05 : 0), 0, .34), .4);
		glide(layers.wind.filter.frequency, 300 + breeze * 42 + y * 3, .6);
		glide(layers.burner.gain.gain, flying ? (flight.burning ? .55 : .05) : 0, .07);
		glide(layers.surf.gain.gain, (.2 + .08 * sin(time * .8)) * clamp(1 - y / 45, 0, 1), .5);
		chimeWait -= dt * (.4 + breeze * .12);
		if (chimeWait <= 0) {
			tone(CHIMES[floor(random() * 6)], {volume: .035, length: 2});
			chimeWait = 1.4 + random() * 3;
		}
		const pace = floor((walker.stride * 2) / PI);
		if (mode === 'foot' && walker.grounded && pace !== stepped) {
			stepped = pace;
			const hard = surfaceAt(walker.x, walker.z, walker.y) > groundAt(walker.x, walker.z) + .1,
				{gain} = hiss('bandpass', hard ? 1500 : 620, false).gain;
			gain.setValueAtTime(.28, now);
			gain.exponentialRampToValueAtTime(.001, now + .09);
		}
	}
	return {
		wake,
		update,
		cue: kind => context && CUES[kind]?.(),
		toggleMute() {
			muted = !muted;
			master?.gain.setTargetAtTime(muted ? 0 : .7, context.currentTime, .05);
			return muted;
		},
	};
}
