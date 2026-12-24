// The rules of one evening: carry the ember to Cape Lighthouse before the sun is down. Owns the clock, the
// fading ember, the three hearths that rewrite the wind, the survey stones that ink the chart, mooring and
// boarding, and both endings. Pure state in, state out: no drawing and no browser here.
import { boardLantern, canMoor, createFlight, moorLantern, stepFlight, stepMooring } from './sky-lantern-flight.js';
import { createWalker, standAt, stepWalker } from './on-foot-exploration.js';
import { fromTown, getSurfaceHeight, PLACES, SALT, TOWER, TOWN } from './world-terrain.js';
import { KILN } from './wind-layers-and-thermals.js';

export const SUNSET_SECONDS = 480;
const EMBER_SECONDS = 320;
const HEARTH_EMBER = 45;
const BOARD_REACH = 9;

const kilnDoor = fromTown(0, 59.4);
export const HEARTHS = {
	kiln: { id: 'kiln', name: 'TEA KILN', x: kilnDoor.x, z: kilnDoor.z, y: TOWN.top, reach: 7, lights: 'Ignite tea kiln', effect: 'Hot air climbs from the kiln. The ridge monsoon now blows a gale to the cape.' },
	viaduct: { id: 'viaduct', name: 'BRIDGE BRAZIER', x: -33, z: -33, y: 34, reach: 4.5, lights: 'Ignite bridge brazier', effect: 'The valley wind turns around. Lanterns ride it out to sea.' },
	salt: { id: 'salt', name: 'BRINE STOVE', x: SALT.x, z: SALT.z, y: SALT.dike, reach: 5.5, lights: 'Ignite brine stove', effect: 'Warm brine wakes the low gale, straight across the bay to the cape.' },
};

const plazaStone = fromTown(8.5, -5);
export const SURVEY_STONES = [
	{ id: 'cove', road: 'salt-breeze', x: -181, z: 120 },
	{ id: 'plaza', road: 'ridge-monsoon', x: plazaStone.x, z: plazaStone.z },
	{ id: 'far-pier', road: 'valley-wind', x: 80, z: -20 },
	{ id: 'pans', road: 'brine-gale', x: -7.7, z: 136.5 },
	{ id: 'west-head', road: 'cliff-wind', x: -262, z: -18 },
	{ id: 'bay-stack', road: 'creek-breeze', x: 131, z: 80 },
].map((stone) => ({ ...stone, y: getSurfaceHeight(stone.x, stone.z), reach: 3.6 }));

export function createJourney() {
	return {
		phase: 'title', mode: 'lantern', time: 0, ember: 100,
		lit: { kiln: false, viaduct: false, salt: false, cape: false },
		stones: new Set(), flight: createFlight(), walker: createWalker(), waypoint: null, trail: [], trailWait: 0, events: [], reason: '',
	};
}

export const hearthsLit = (journey) => Object.keys(HEARTHS).filter((id) => journey.lit[id]).length;
export const travellerOf = (journey) => (journey.mode === 'foot' ? journey.walker : journey.flight);
export const duskOf = (journey) => Math.min(1, journey.time / SUNSET_SECONDS);

function say(journey, kind, detail = {}) {
	journey.events.push({ kind, ...detail });
}

export function setOff(journey) {
	journey.phase = 'travel';
	say(journey, 'set-off');
}

export function availableAction(journey) {
	const { walker, flight, lit } = journey;
	if (journey.phase !== 'travel') return null;
	if (journey.mode === 'lantern') return canMoor(flight) ? { key: 'F', label: 'Moor and step out', act: 'moor' } : null;
	const near = (spot) => Math.hypot(walker.x - spot.x, walker.z - spot.z) < spot.reach && Math.abs(walker.y - spot.y) < 3;
	if (Math.hypot(walker.x - TOWER.x, walker.z - TOWER.z) < 10 && walker.y > TOWER.gallery - 1) return { key: 'E', label: 'Give the ember to the lighthouse', act: 'deliver' };
	for (const hearth of Object.values(HEARTHS)) {
		if (!near(hearth)) continue;
		if (!lit[hearth.id]) return { key: 'E', label: hearth.lights, act: 'light', hearth };
		if (flight.fuel < 95) return { key: 'E', label: 'Fill the oil flask', act: 'refuel', hearth };
	}
	const stone = SURVEY_STONES.find((s) => !journey.stones.has(s.id) && near(s));
	if (stone) return { key: 'E', label: 'Read the survey stone', act: 'read', stone };
	if (Math.hypot(walker.x - flight.anchor.x, walker.z - flight.anchor.z) < BOARD_REACH && Math.hypot(walker.x - flight.x, walker.z - flight.z) < BOARD_REACH + 4 && Math.abs(walker.y - flight.anchor.y) < 4) return { key: 'F', label: 'Board lantern', act: 'board' };
	return null;
}

function perform(journey, action) {
	const { flight, walker, lit } = journey;
	if (action.act === 'moor') {
		moorLantern(flight);
		journey.mode = 'foot';
		const side = flight.yaw + Math.PI / 2;
		const spot = [side, side + Math.PI, flight.yaw].map((a) => ({ x: flight.anchor.x + Math.cos(a) * 2.6, z: flight.anchor.z + Math.sin(a) * 2.6 })).find((p) => Math.abs(getSurfaceHeight(p.x, p.z, flight.anchor.y + 1) - flight.anchor.y) < 1.6) ?? flight.anchor;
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
		if (action.hearth.id === 'kiln') flight.anchor = { x: KILN.x + 6.4, y: TOWN.top, z: KILN.z + 3.4 };
	} else if (action.act === 'refuel') flight.fuel = 100;
	else if (action.act === 'read') journey.stones.add(action.stone.id);
	else if (action.act === 'deliver') {
		lit.cape = true;
		journey.phase = 'delivered';
	}
	say(journey, action.act, { hearth: action.hearth, stone: action.stone });
}

/** Advances one fixed step. `input` holds held keys plus one-shot `use` (E) and `swap` (F). */
export function stepJourney(journey, input, dt) {
	journey.time += dt;
	const { flight, walker, lit } = journey;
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
		const { x, y, z } = travellerOf(journey);
		journey.trail.push({ x, y, z, foot: journey.mode === 'foot' });
		journey.trailWait = 0.8;
	}
	if (journey.time >= SUNSET_SECONDS || journey.ember <= 0) {
		journey.phase = 'dark';
		journey.reason = journey.ember <= 0 ? 'The ember went cold before the cape.' : 'The sun went down before the cape was lit.';
		say(journey, 'dark');
	}
}

export function distanceTo(journey, spot) {
	const { x, z } = travellerOf(journey);
	return Math.hypot(spot.x - x, spot.z - z);
}

export function nearestPlace(journey) {
	return Object.values(PLACES).reduce((best, place) => (distanceTo(journey, place) < distanceTo(journey, best) ? place : best));
}
