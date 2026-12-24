// A small autopilot that plays the real game through the real inputs, and the four screenshots it stages.
// Every frame comes from the simulation: ?shot=cover|wind|stairs|chart plays a journey for fixed 1/60 s steps
// (the same every time) and then paints it with the ordinary renderer, camera, HUD and chart.
import { availableAction, setOff, stepJourney } from './ember-journey.js';
import { windAt } from './wind-layers-and-thermals.js';
import { fromTown, getTerrainHeight, PLACES, TOWER, TOWN } from './world-terrain.js';

export const STEP = 1 / 60;
const idle = () => ({ burn: false, vent: false, left: false, right: false, forward: false, back: false, jump: false, look: 0, use: false, swap: false });
const angleTo = (from, to) => Math.atan2(to.z - from.z, to.x - from.x);
const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function chooseHeight(flight, goal, lit) {
	const far = Math.hypot(goal.x - flight.x, goal.z - flight.z);
	const course = angleTo(flight, goal);
	let clear = 0;
	for (let d = 0; d <= Math.min(far, 50); d += 5) clear = Math.max(clear, getTerrainHeight(flight.x + Math.cos(course) * d, flight.z + Math.sin(course) * d));
	let best = clear + 8;
	let bestGain = -1e9;
	for (let y = 8; y <= flight.ceiling - 2; y += 4) {
		if (y < clear + 7) continue;
		const wind = windAt(flight.x, y + 4, flight.z, lit);
		const along = wind.x * Math.cos(course) + wind.z * Math.sin(course);
		const across = Math.abs(-wind.x * Math.sin(course) + wind.z * Math.cos(course));
		const gain = along - Math.max(0, across - 2) * 0.5 - Math.abs(y - flight.y) * 0.03;
		if (gain > bestGain) [best, bestGain] = [y, gain];
	}
	return best;
}

export function pilotLantern(journey, goal, input) {
	const { flight, lit } = journey;
	const far = Math.hypot(goal.x - flight.x, goal.z - flight.z);
	const course = angleTo(flight, goal);
	const across = -flight.vx * Math.sin(course) + flight.vz * Math.cos(course);
	const turn = turnBetween(flight.yaw, course - Math.max(-1.2, Math.min(1.2, across * 0.35)));
	input.left = turn < -0.06;
	input.right = turn > 0.06;
	const closing = Math.max(1, flight.vx * Math.cos(course) + flight.vz * Math.sin(course));
	const landing = goal.land !== false && far < closing * Math.max(2, (flight.y - goal.y) / 4.5) + 4;
	const height = goal.height ?? (landing ? goal.y + Math.max(0, far - 9) * 0.45 : chooseHeight(flight, goal, lit));
	const error = height - (flight.y + flight.vy * 1.3);
	input.burn = error > 0.6 && flight.heat < 0.96;
	input.vent = error < -2.5 && flight.heat > 0.12;
	if (landing && far < 9) [input.burn, input.vent] = [flight.y < goal.y - 0.5, true];
	if (landing && far < 9 && availableAction(journey)?.act === 'moor' && flight.y - goal.y < 2.5) input.swap = true;
}

export function pilotWalker(journey, goal, input) {
	input.look = angleTo(journey.walker, goal);
	input.forward = Math.hypot(goal.x - journey.walker.x, goal.z - journey.walker.z) > (goal.within ?? 0.9);
}

const pad = (id) => ({ fly: { ...PLACES[id].pad, y: PLACES[id].y } });
const walk = (x, z, within) => ({ walk: { x, z, within } });
const townWalk = (across, up) => {
	const spot = fromTown(across, up);
	return walk(spot.x, spot.z);
};
const spiral = Array.from({ length: 30 }, (_, i) => {
	const angle = TOWER.start + 0.06 + ((i + 1) / 30) * (Math.PI * 2 * TOWER.turns - 0.12);
	return walk(TOWER.x + Math.cos(angle) * 7.8, TOWER.z + Math.sin(angle) * 7.8, 1.3);
});

export const ROUTES = {
	toKiln: [pad('town'), townWalk(8, -3), { press: 'use' }, townWalk(0, 6), townWalk(0, 57), townWalk(0, 58.4), { press: 'use' }],
	toBrazier: [pad('viaduct'), walk(-35, -31), { press: 'use' }],
	toStove: [pad('salt'), walk(-8, 138), { press: 'use' }, walk(-8, 150), walk(-20.5, 150), { press: 'use' }],
	toCape: [{ board: true }, pad('cape'), walk(TOWER.x + Math.cos(TOWER.start) * 11.5, TOWER.z + Math.sin(TOWER.start) * 11.5), ...spiral, { press: 'use' }],
};

export function playLegs(journey, legs, { limit = 300, until = () => false } = {}) {
	let ticks = Math.round(limit / STEP);
	for (const leg of legs) {
		let done = false;
		let pressed = 0;
		while (!done) {
			if (ticks <= 0 || journey.phase !== 'travel') return journey.phase === 'delivered';
			if (until(journey)) return false;
			const input = idle();
			const { walker, flight } = journey;
			if (leg.fly) {
				pilotLantern(journey, leg.fly, input);
				done = journey.mode === 'foot' || (leg.fly.pass && Math.hypot(leg.fly.x - flight.x, leg.fly.z - flight.z) < leg.fly.pass);
			} else if (leg.walk) {
				pilotWalker(journey, leg.walk, input);
				done = !input.forward;
			} else if (leg.board) {
				const near = availableAction(journey)?.act === 'board';
				if (near) input.swap = true;
				else pilotWalker(journey, flight.anchor, input);
				done = journey.mode === 'lantern';
			} else {
				input[leg.press] = pressed === 0;
				pressed += 1;
				done = pressed > 2;
			}
			if (!done) stepJourney(journey, input, STEP);
			ticks -= 1;
		}
	}
	return true;
}

function resume(journey, { lit = [], stones = [], time, at }) {
	for (const id of lit) journey.lit[id] = true;
	for (const id of stones) journey.stones.add(id);
	journey.time = time;
	if (at) Object.assign(journey.flight, at, { resting: false, heat: 0.6 });
}

const SHOTS = {
	cover(journey) {
		setOff(journey);
		playLegs(journey, [{ fly: { x: -230, z: 125, y: 40, height: 43, land: false } }], { limit: 9 });
		return { view: { yaw: -0.62, pitch: 0.1, distance: 29, aside: 7, rise: 3 } };
	},
	wind(journey) {
		setOff(journey);
		resume(journey, { lit: ['kiln', 'viaduct'], stones: ['cove', 'plaza'], time: 170, at: { x: -155, y: 80, z: -120, ceiling: 100, fuel: 78, yaw: 0.3 } });
		playLegs(journey, [{ fly: { x: 60, z: -60, y: 80, height: 80, land: false } }], { limit: 1.5 });
		return { view: { yaw: 0.2, pitch: 0.3, distance: 40, aside: 11, rise: 5, fov: 60 } };
	},
	stairs(journey) {
		setOff(journey);
		const terrace = fromTown(30, -3);
		playLegs(journey, [{ fly: { ...terrace, y: TOWN.base } }, townWalk(1, 5), townWalk(-2.4, 50.6), townWalk(-0.6, 53.4)], { limit: 200 });
		return { view: { yaw: -0.12, pitch: 0.2, distance: 15.4, aside: 3.6, rise: 2.6, fov: 68 } };
	},
	chart(journey) {
		setOff(journey);
		playLegs(journey, [{ fly: { x: 16, z: 143, y: 0.6 } }, walk(-20.5, 150), { press: 'use' }, walk(-7.7, 158)], { limit: 200 });
		resume(journey, { stones: ['cove', 'plaza', 'far-pier', 'west-head', 'bay-stack'], time: journey.time });
		playLegs(journey, [walk(2, 163.5)], { limit: 10 });
		for (let i = 0; i < 150; i += 1) stepJourney(journey, idle(), STEP);
		journey.waypoint = { x: PLACES.cape.x, z: PLACES.cape.z };
		return { chart: true, view: { yaw: -0.76, pitch: 0.03, distance: 11.5, aside: 1, rise: 0.6 } };
	},
};

export function stageShot(name, journey) {
	return (SHOTS[name] ?? SHOTS.cover)(journey);
}
