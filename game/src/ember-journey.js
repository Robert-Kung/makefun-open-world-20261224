// The rules of one evening: the clock, the fading ember, five hearths that rewrite the wind, twelve survey stones
// that ink the chart, mooring, and both endings. Pure state: no drawing and no browser here.
import {boardLantern, canMoor, createFlight, moorLantern, stepFlight, stepMooring} from './sky-lantern-flight.js';
import {createWalker, standAt, stepWalker} from './on-foot-exploration.js';
import {BEACON, farFrom, fromTown, PLACES, SALT, surfaceAt, TEA, TOWER, TOWN} from './world-terrain.js';
import {KILN} from './wind-layers-and-thermals.js';

export const SUNSET_SECONDS = 480;
const EMBER_SECONDS = 320;
const HEARTH_EMBER = 45;
const BOARD_REACH = 9;

const kilnDoor = fromTown(0, 59.4);
export const HEARTHS = {
	kiln: {id: 'kiln', name: 'TEA KILN', x: kilnDoor.x, z: kilnDoor.z, y: TOWN.top, reach: 7, effect: 'Hot air climbs from the kiln. The ridge monsoon now blows a gale to the cape.' },
	viaduct: {id: 'viaduct', name: 'BRIDGE BRAZIER', x: -33, z: -33, y: 34, reach: 4.5, effect: 'The valley wind turns around. Lanterns ride it out to sea.' },
	pavilion: {id: 'pavilion', name: 'TEA RIDGE BRAZIER', x: TEA.x, z: TEA.z, y: TEA.floor, reach: 6, effect: 'The winding ridge monsoon snaps straight and races for the cape.' },
	islet: {id: 'islet', name: 'TIDEWATCH BEACON', ...BEACON, reach: 5.5, effect: 'A golden column climbs from mid-bay. Ride it up into the tide draft.' },
	salt: {id: 'salt', name: 'BRINE STOVE', x: SALT.x, z: SALT.z, y: SALT.dike, reach: 5.5, effect: 'Warm brine wakes the low gale, straight across the bay to the cape.' },
};

/** Two stones to each stretch of coast; reading one inks its `span` of a wind road, arrows and all. */
export const SURVEY_STONES = [
	['cove', 'salt-breeze', [0, .5], {x: -222, z: 112}],
	['west-head', 'cliff-wind', [0, .5], {x: -262, z: -18}],
	['plaza', 'ridge-monsoon', [0, .5], fromTown(8.5, -5)],
	['kiln-yard', 'cliff-wind', [.5, 1], fromTown(10.5, 57.5)],
	['near-pier', 'creek-breeze', [.5, 1], {x: -38, z: -15}],
	['far-pier', 'valley-wind', [.5, 1], {x: 80, z: -20}],
	['west-pan', 'creek-breeze', [0, .5], {x: -59.7, z: 163.5}],
	['east-pan', 'salt-breeze', [.5, 1], {x: 26.4, z: 150}],
	['tea-landing', 'ridge-monsoon', [.5, 1], {x: 43, z: -107}],
	['tea-stair', 'valley-wind', [0, .5], {x: 67.8, z: -126}],
	['sea-gate', 'tide-draft', [0, 1], {x: 109, z: 94.6}],
	['tide-steps', 'brine-gale', [0, 1], {x: 80, z: 109}],
].map(([id, road, span, at]) => ({id, road, span, ...at, y: surfaceAt(at.x, at.z), reach: 3.6}));

export function createJourney() {
	return {
		phase: 'title', mode: 'lantern', time: 0, ember: 100,
		lit: {kiln: false, viaduct: false, pavilion: false, islet: false, salt: false, cape: false},
		stones: new Set(), flight: createFlight(), walker: createWalker(), waypoint: null, trail: [], trailWait: 0, events: [], reason: '',
	};
}

export const hearthsLit = journey => Object.keys(HEARTHS).filter(id => journey.lit[id]).length;
export const travellerOf = journey => (journey.mode === 'foot' ? journey.walker : journey.flight);
export const duskOf = journey => Math.min(1, journey.time / SUNSET_SECONDS);

function say(journey, kind, detail = {}) {
	journey.events.push({kind, ...detail});
}

export function setOff(journey) {
	journey.phase = 'travel';
	say(journey, 'set-off');
}

export function availableAction(journey) {
	const {walker, flight, lit} = journey;
	if (journey.phase !== 'travel') return null;
	const use = (act, label, more) => ({key: 'E', act, label, ...more});
	if (journey.mode === 'lantern') return canMoor(flight) ? {key: 'F', label: 'Moor and step out', act: 'moor'} : null;
	const near = spot => farFrom(spot, walker.x, walker.z) < spot.reach && Math.abs(walker.y - spot.y) < 3;
	if (farFrom(TOWER, walker.x, walker.z) < 10 && walker.y > TOWER.gallery - 1) return use('deliver', 'Give the ember to the lighthouse');
	for (const hearth of Object.values(HEARTHS)) {
		if (!near(hearth)) continue;
		if (!lit[hearth.id]) return use('light', `Ignite ${hearth.name.toLowerCase()}`, {hearth});
		if (flight.fuel < 95) return use('refuel', 'Fill the oil flask', {hearth});
	}
	const stone = SURVEY_STONES.find(s => !journey.stones.has(s.id) && near(s));
	if (stone) return use('read', 'Read the survey stone', {stone});
	if (farFrom(flight.anchor, walker.x, walker.z) < BOARD_REACH && farFrom(flight, walker.x, walker.z) < BOARD_REACH + 4 && Math.abs(walker.y - flight.anchor.y) < 4) return {key: 'F', label: 'Board lantern', act: 'board'};
	return null;
}

function perform(journey, action) {
	const {flight, walker, lit} = journey;
	if (action.act === 'moor') {
		moorLantern(flight);
		journey.mode = 'foot';
		const side = flight.yaw + Math.PI / 2,
			spot = [side, side + Math.PI, flight.yaw].map(a => ({x: flight.anchor.x + Math.cos(a) * 2.6, z: flight.anchor.z + Math.sin(a) * 2.6})).find(p => Math.abs(surfaceAt(p.x, p.z, flight.anchor.y + 1) - flight.anchor.y) < 1.6) ?? flight.anchor;
		standAt(walker, spot.x, spot.z, flight.anchor.y + 1);
		walker.facing = flight.yaw;
	} else if (action.act === 'board') {
		boardLantern(flight);
		journey.mode = 'lantern';
	} else if (action.act === 'light') {
		lit[action.hearth.id] = true;
		journey.ember = Math.min(100, journey.ember + HEARTH_EMBER);
		flight.fuel = 100;
		// The kiln's warmth lifts the lantern off the plaza: it drifts up the stairs on its line to meet you.
		if (action.hearth.id === 'kiln') flight.anchor = {x: KILN.x + 6.4, y: TOWN.top, z: KILN.z + 3.4};
	} else if (action.act === 'refuel') flight.fuel = 100;
	else if (action.act === 'read') journey.stones.add(action.stone.id);
	else if (action.act === 'deliver') {
		lit.cape = true;
		journey.phase = 'delivered';
	}
	say(journey, action.act, {hearth: action.hearth, stone: action.stone});
}

/** One fixed step: held keys, plus one-shot `use` (E) and `swap` (F). */
export function stepJourney(journey, input, dt) {
	journey.time += dt;
	const {flight, walker, lit} = journey;
	if (journey.phase !== 'travel') {
		if (flight.moored) stepMooring(flight, lit, journey.time, dt);
		return;
	}
	const action = availableAction(journey);
	if (action && ((action.key === 'E' && input.use) || (action.key === 'F' && input.swap))) perform(journey, action);
	if (journey.phase !== 'travel') return;
	if (journey.mode === 'lantern') {
		stepFlight(flight, input, lit, dt);
		// Out of oil, the flask sips from the ember itself: you are never stranded, only poorer.
		if (flight.fuel < 8 && flight.resting) {
			flight.fuel += 3 * dt;
			journey.ember -= 1.2 * dt;
		}
	} else {
		stepWalker(walker, input, dt);
		stepMooring(flight, lit, journey.time, dt);
	}
	journey.ember = Math.max(0, journey.ember - (100 / EMBER_SECONDS) * dt);
	journey.trailWait -= dt;
	if (journey.trailWait <= 0) {
		const {x, y, z} = travellerOf(journey);
		journey.trail.push({x, y, z});
		journey.trailWait = .8;
	}
	if (journey.time >= SUNSET_SECONDS || journey.ember <= 0) {
		journey.phase = 'dark';
		journey.reason = journey.ember <= 0 ? 'The ember went cold before the cape.' : 'The sun went down before the cape was lit.';
		say(journey, 'dark');
	}
}

export function distanceTo(journey, spot) {
	const {x, z} = travellerOf(journey);
	return Math.hypot(spot.x - x, spot.z - z);
}

export function nearestPlace(journey) {
	return Object.values(PLACES).reduce((best, place) => (distanceTo(journey, place) < distanceTo(journey, best) ? place : best));
}
