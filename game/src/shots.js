// An autopilot that plays the real game through its real inputs, and the four screenshots it stages: each journey
// runs in fixed steps, the same every time, and is painted by the ordinary renderer, camera, HUD and chart.
import {availableAction, setOff, stepJourney, SURVEY_STONES} from './ember-journey.js';
import {windAt} from './wind-layers-and-thermals.js';
import {farFrom, fromTown, groundAt, PLACES, TEA, TOWER, TOWN, turnBetween} from './world-terrain.js';

const {PI, abs, atan2, cos, max, min, sin} = Math;
export const STEP = 1 / 60;
const idle = () => ({look: 0});
const angleTo = (from, to) => atan2(to.z - from.z, to.x - from.x);

function chooseHeight(flight, goal, lit) {
	const far = farFrom(flight, goal.x, goal.z),
		course = angleTo(flight, goal);
	let clear = 0;
	for (let d = 0; d <= min(far, 50); d += 5) clear = max(clear, groundAt(flight.x + cos(course) * d, flight.z + sin(course) * d));
	let best = clear + 8,
		bestGain = -1e9;
	for (let y = 8; y <= flight.ceiling - 2; y += 4) {
		if (y < clear + 7) continue;
		const wind = windAt(flight.x, y + 4, flight.z, lit),
			along = wind.x * cos(course) + wind.z * sin(course),
			across = abs(-wind.x * sin(course) + wind.z * cos(course)),
			gain = along - max(0, across - 2) * .5 - abs(y - flight.y) * .03;
		if (gain > bestGain) [best, bestGain] = [y, gain];
	}
	return best;
}

function pilotLantern(journey, goal, input) {
	const {flight, lit} = journey,
		far = farFrom(flight, goal.x, goal.z),
		course = angleTo(flight, goal),
		across = -flight.vx * sin(course) + flight.vz * cos(course),
		turn = turnBetween(flight.yaw, course - max(-1.2, min(1.2, across * .35)));
	input.left = turn < -.06;
	input.right = turn > .06;
	const closing = max(1, flight.vx * cos(course) + flight.vz * sin(course)),
		landing = goal.land !== false && far < closing * max(2, (flight.y - goal.y) / 4.5) + 4,
		height = goal.height ?? (landing ? goal.y + max(0, far - 9) * .45 : chooseHeight(flight, goal, lit)),
		error = height - (flight.y + flight.vy * 1.3);
	input.burn = error > .6 && flight.heat < .96;
	input.vent = error < -2.5 && flight.heat > .12;
	if (landing && far < 9) [input.burn, input.vent] = [flight.y < goal.y - .5, true];
	if (landing && far < 9 && availableAction(journey)?.act === 'moor' && flight.y - goal.y < 2.5) input.swap = true;
}

function pilotWalker(journey, goal, input) {
	input.look = angleTo(journey.walker, goal);
	input.forward = farFrom(journey.walker, goal.x, goal.z) > (goal.within ?? .9);
}

const pad = id => ({fly: {...PLACES[id].pad, y: PLACES[id].y}});
const walk = (x, z, within) => ({walk: {x, z, within}});
const townWalk = (across, up) => {
	const spot = fromTown(across, up);
	return walk(spot.x, spot.z);
};
const spiral = Array.from({length: 30}, (_, i) => {
	const angle = TOWER.start + .06 + ((i + 1) / 30) * (PI * 2 * TOWER.turns - .12);
	return walk(TOWER.x + cos(angle) * 7.8, TOWER.z + sin(angle) * 7.8, 1.3);
});

export const ROUTES = {
	toKiln: [pad('town'), townWalk(8, -3), {press: 'use'}, townWalk(0, 6), townWalk(0, 57), townWalk(0, 58.4), {press: 'use'}],
	toBrazier: [pad('viaduct'), walk(-35, -31), {press: 'use'}],
	toStove: [pad('salt'), walk(-8, 138), {press: 'use'}, walk(-8, 150), walk(-20.5, 150), {press: 'use'}],
	toPavilion: [pad('town'), {board: true}, pad('pavilion'), walk(TEA.x + TEA.dirX * 45, TEA.z + TEA.dirZ * 45), walk(TEA.x + TEA.dirX * 4.5, TEA.z + TEA.dirZ * 4.5), {press: 'use'}],
	toBeacon: [pad('islet'), walk(132.5, 76.5), {press: 'use'}],
	toCape: [{board: true}, pad('cape'), walk(TOWER.x + cos(TOWER.start) * 11.5, TOWER.z + sin(TOWER.start) * 11.5), ...spiral, {press: 'use'}],
};

export function playLegs(journey, legs, {limit = 300} = {}) {
	let ticks = Math.round(limit / STEP);
	for (const leg of legs) {
		let done = false,
			pressed = 0;
		while (!done) {
			if (ticks <= 0 || journey.phase !== 'travel') return journey.phase === 'delivered';
			const input = idle(),
				{flight} = journey;
			if (leg.fly) {
				pilotLantern(journey, leg.fly, input);
				done = journey.mode === 'foot';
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

function resume(journey, {lit = [], stones = [], time, at}) {
	for (const id of lit) journey.lit[id] = true;
	for (const id of stones) journey.stones.add(id);
	journey.time = time;
	if (at) Object.assign(journey.flight, at, {resting: false, heat: .6});
}

const SHOTS = {
	cover(journey) {
		setOff(journey);
		playLegs(journey, [{fly: {x: -230, z: 125, y: 40, height: 43, land: false}}], {limit: 9});
		return {view: {yaw: -.62, pitch: .1, distance: 29, aside: 7.8, rise: 3}};
	},
	wind(journey) {
		setOff(journey);
		resume(journey, {lit: ['kiln', 'viaduct', 'islet'], stones: ['cove', 'plaza', 'tea-landing', 'near-pier'], time: 170, at: {x: -155, y: 80, z: -120, ceiling: 100, fuel: 78, yaw: .3}});
		playLegs(journey, [{fly: {x: 60, z: -60, y: 80, height: 80, land: false}}], {limit: 1.5});
		return {view: {yaw: .2, pitch: .3, distance: 40, aside: 11, rise: 5, fov: 60}};
	},
	stairs(journey) {
		setOff(journey);
		const terrace = fromTown(30, -3);
		playLegs(journey, [{fly: {...terrace, y: TOWN.base}}, townWalk(1, 5), townWalk(-2.4, 50.6), townWalk(-.6, 53.4)], {limit: 200});
		return {view: {yaw: -.12, pitch: .2, distance: 15.4, aside: 3.6, rise: 2.6, fov: 68}};
	},
	chart(journey) {
		setOff(journey);
		playLegs(journey, [{fly: {x: 16, z: 143, y: .6}}, walk(-20.5, 150), {press: 'use'}, walk(-7.7, 158)], {limit: 200});
		resume(journey, {stones: SURVEY_STONES.map(stone => stone.id), time: journey.time});
		playLegs(journey, [walk(2, 163.5)], {limit: 10});
		for (let i = 0; i < 150; i++) stepJourney(journey, idle(), STEP);
		journey.waypoint = {x: PLACES.cape.x, z: PLACES.cape.z};
		return {chart: true, view: {yaw: -.76, pitch: .03, distance: 11.5, aside: 1, rise: .6}};
	},
};

export function stageShot(name, journey) {
	return (SHOTS[name] ?? SHOTS.cover)(journey);
}
