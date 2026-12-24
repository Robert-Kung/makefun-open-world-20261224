// What the courier reads at a glance: the task, the sun's height as a clock, the wind ladder (three layers,
// which way each blows from here and where you float among them), oil and ember, named landmarks on the
// horizon, and the evening's journal at the end.
import * as THREE from 'three';
import { availableAction, distanceTo, duskOf, hearthsLit, HEARTHS, nearestPlace, SUNSET_SECONDS, SURVEY_STONES, travellerOf } from './ember-journey.js';
import { clamp, PLACES, TOWER } from './world-terrain.js';
import { LAYERS, layerIndexAt, SKY_LIMIT, windAt } from './wind-layers-and-thermals.js';

const $ = (id) => document.getElementById(id);
const BEACONS = [
	{ place: PLACES.cape, y: TOWER.gallery + 16, goal: true },
	{ place: PLACES.town, y: 78, hearth: 'kiln' },
	{ place: PLACES.viaduct, y: 48, hearth: 'viaduct' },
	{ place: PLACES.salt, y: 15, hearth: 'salt' },
];
const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const PANELS = ['task', 'sun-clock', 'corner', 'ladder', 'foot-strip', 'gauges', 'prompt', 'chart-sheet'];
const TAG_GAP = 7;
const TAG_REACH = 190;

/**
 * Screen-space tidying for landmark tags. Each tag { x, y, w, h } hangs centred on x with its foot at y. In order,
 * each takes the nearest spot clear of the blocked boxes and of the tags before it, or `null` if none is near.
 */
export function arrangeTags(tags, blocked, width, height) {
	const taken = blocked.filter((box) => box.right > box.left);
	return tags.map(({ x, y, w, h }) => {
		const xs = [x, ...taken.flatMap((o) => [o.left - TAG_GAP - w / 2, o.right + TAG_GAP + w / 2])];
		const ys = [y, ...taken.flatMap((o) => [o.top - TAG_GAP, o.bottom + TAG_GAP + h])];
		let best = null;
		let least = TAG_REACH;
		for (const cx of xs) {
			for (const foot of ys) {
				const cost = Math.abs(cx - x) + (foot > y ? 4 : 1) * Math.abs(foot - y);
				const box = { left: cx - w / 2, right: cx + w / 2, top: foot - h, bottom: foot };
				if (cost >= least || box.left < 8 || box.right > width - 8 || box.top < 8 || box.bottom > height - 8) continue;
				if (taken.some((o) => box.left < o.right + TAG_GAP - 1 && box.right > o.left - TAG_GAP + 1 && box.top < o.bottom + TAG_GAP - 1 && box.bottom > o.top - TAG_GAP + 1)) continue;
				[best, least] = [{ x: cx, y: foot, box }, cost];
			}
		}
		if (best) taken.push(best.box);
		return best;
	});
}

export function adviceFor(journey) {
	const { flight, mode, lit } = journey;
	if (mode === 'foot') {
		const near = nearestPlace(journey);
		if (near === PLACES.town && !lit.kiln) return 'Climb the lantern stairs to the tea kiln';
		if (near === PLACES.viaduct && !lit.viaduct) return 'Find the brazier at the bridgehead';
		if (near === PLACES.salt && !lit.salt) return 'Cross the dikes to the brine stove';
		if (near === PLACES.cape) return 'Take the spiral stair to the lamp';
		return 'Return to your lantern and press F';
	}
	if (flight.resting) return 'Hold W to feed the flame and rise';
	if (flight.rising) return 'Rising air! It lifts you into higher wind';
	const wind = flight.wind;
	const toCape = Math.atan2(PLACES.cape.z - flight.z, PLACES.cape.x - flight.x);
	const along = wind.x * Math.cos(toCape) + wind.z * Math.sin(toCape);
	if (distanceTo(journey, PLACES.cape) < 60) return 'Vent with S and set down below the lighthouse';
	if (along > 7) return 'The wind has you. Ride it to the cape';
	if (along < -2) return 'Headwind. Change height, or light a hearth to turn it';
	return 'Pick a height: each ribbon is a road';
}

export function createHud() {
	const ladder = LAYERS.map((layer) => {
		const row = $(`layer-${layer.id}`);
		return { row, needle: row.querySelector('.needle'), speed: row.querySelector('.speed') };
	});
	const beacons = BEACONS.map((beacon) => {
		const tag = document.createElement('div');
		tag.className = beacon.goal ? 'beacon goal' : 'beacon';
		tag.innerHTML = '<b></b><span></span>';
		tag.firstChild.textContent = beacon.place.name;
		$('beacons').append(tag);
		return { ...beacon, tag, distance: tag.lastChild, w: 0, h: 0, chars: 0, dx: 0, dy: 0, shown: false, point: new THREE.Vector3(beacon.place.x, beacon.y, beacon.place.z) };
	});
	const seen = new THREE.Vector3();
	const anchor = new THREE.Vector3();
	let toastTime = 0;

	function toast(title, text) {
		$('toast-title').textContent = title;
		$('toast-text').textContent = text;
		$('toast').classList.add('shown');
		toastTime = 6;
	}

	/** The screen box of something `tall` metres high standing at `body`. */
	function boxAround(body, tall, slim, camera, width, height) {
		anchor.set(body.x, body.y + tall / 2, body.z);
		const reach = (height * tall * 0.52) / camera.position.distanceTo(anchor);
		seen.copy(anchor).project(camera);
		if (seen.z > 1) return { left: 0, right: 0 };
		const [cx, cy] = [(seen.x * 0.5 + 0.5) * width, (0.5 - seen.y * 0.5) * height];
		return { left: cx - reach * slim, right: cx + reach * slim, top: cy - reach, bottom: cy + reach };
	}

	function placeBeacons(journey, camera, { width, height }, hide, dt) {
		const wanted = [];
		for (const beacon of beacons) {
			seen.copy(beacon.point).project(camera);
			const far = distanceTo(journey, beacon.place);
			beacon.wanted = !hide && seen.z < 1 && Math.abs(seen.x) < 0.96 && Math.abs(seen.y) < 0.95 && far > 60;
			if (!beacon.wanted) continue;
			beacon.distance.textContent = `${Math.round(far)} m`;
			if (beacon.distance.textContent.length !== beacon.chars) Object.assign(beacon, { chars: beacon.distance.textContent.length, w: beacon.tag.offsetWidth, h: beacon.tag.offsetHeight });
			wanted.push(Object.assign(beacon, { x: (seen.x * 0.5 + 0.5) * width, y: (0.5 - seen.y * 0.5) * height }));
		}
		const blocked = [...PANELS.map((id) => $(id).getBoundingClientRect()), boxAround(journey.flight, 15.4, 0.62, camera, width, height), boxAround({ ...PLACES.cape, y: TOWER.base }, 54, 0.2, camera, width, height)];
		if (journey.mode === 'foot') blocked.push(boxAround(journey.walker, 3, 0.5, camera, width, height));
		const spots = arrangeTags(wanted, blocked, width, height);
		wanted.forEach((beacon, i) => {
			const spot = spots[i];
			if (!spot) return (beacon.wanted = false);
			const ease = dt && beacon.shown ? 1 - Math.exp(-dt * 9) : 1;
			beacon.dx += (spot.x - beacon.x - beacon.dx) * ease;
			beacon.dy += (spot.y - beacon.y - beacon.dy) * ease;
			beacon.tag.style.transform = `translate(${(beacon.x + beacon.dx).toFixed(1)}px, ${(beacon.y + beacon.dy).toFixed(1)}px) translate(-50%, -100%)`;
			beacon.tag.style.setProperty('--tip', `${clamp(beacon.w / 2 - beacon.dx, 14, beacon.w - 14).toFixed(1)}px`);
			beacon.tag.classList.toggle('lit', Boolean(beacon.hearth && journey.lit[beacon.hearth]));
		});
		for (const beacon of beacons) beacon.tag.style.visibility = (beacon.shown = beacon.wanted) ? 'visible' : 'hidden';
	}

	function drawLadder(journey, heading) {
		const { x, y, z } = travellerOf(journey);
		const current = layerIndexAt(y);
		LAYERS.forEach((layer, i) => {
			const wind = windAt(x, Math.max(layer.ribbonY, i === 0 ? 14 : 0), z, journey.lit);
			ladder[i].row.classList.toggle('here', i === current);
			ladder[i].needle.style.transform = `rotate(${Math.atan2(wind.z, wind.x) - heading}rad)`;
			ladder[i].speed.textContent = Math.round(Math.hypot(wind.x, wind.z));
		});
		$('float').style.bottom = `${Math.min(100, (y / SKY_LIMIT) * 100)}%`;
		$('ceiling').style.bottom = `${(journey.flight.ceiling / SKY_LIMIT) * 100}%`;
		$('ceiling').hidden = journey.mode !== 'lantern';
		$('altitude').textContent = `${Math.round(y)} m`;
	}

	function update(journey, camera, dt, { width, height, chartOpen }) {
		const playing = journey.phase === 'travel';
		document.body.dataset.phase = journey.phase;
		document.body.classList.toggle('chart-open', chartOpen);
		toastTime -= dt;
		if (toastTime <= 0) $('toast').classList.remove('shown');
		const onFoot = journey.mode === 'foot';
		document.body.classList.toggle('on-foot', onFoot);
		if (!playing) return placeBeacons(journey, camera, { width, height }, true, dt);
		drawLadder(journey, camera.userData.heading ?? 0);
		const left = SUNSET_SECONDS - journey.time;
		$('sunset').textContent = clockText(left);
		$('sun-dot').style.left = `${duskOf(journey) * 100}%`;
		$('fuel').style.width = `${journey.flight.fuel}%`;
		$('ember').style.width = `${journey.ember}%`;
		$('gauges').classList.toggle('low', journey.ember < 25 || journey.flight.fuel < 15);
		$('distance').textContent = `${Math.round(distanceTo(journey, PLACES.cape))} m`;
		$('advice').textContent = adviceFor(journey);
		$('progress').textContent = `HEARTHS ${hearthsLit(journey)}/3 · STONES ${journey.stones.size}/${SURVEY_STONES.length}`;
		const action = availableAction(journey);
		const boarding = action?.act === 'board';
		if (onFoot) {
			$('footing').textContent = `${Math.round(journey.walker.y)} m up`;
			$('lantern-far').textContent = boarding ? '' : `${Math.round(distanceTo(journey, journey.flight.anchor))} m`;
			$('board').className = boarding ? 'near' : '';
		}
		$('prompt').hidden = !action || boarding || chartOpen;
		if (action) {
			$('prompt-key').textContent = action.key;
			$('prompt-label').textContent = action.label;
		}
		placeBeacons(journey, camera, { width, height }, false, dt);
	}

	function announce(event) {
		if (event.kind === 'light') toast(`${event.hearth.name} LIT`, event.hearth.effect);
		else if (event.kind === 'read') toast('WIND ROAD CHARTED', 'Its arrows are now inked on your chart. Press M.');
		else if (event.kind === 'moor') toast('ON FOOT', 'WASD to walk, Space to jump. The lantern waits on its line.');
		else if (event.kind === 'set-off') toast('CARRY THE EMBER', 'Hold W to rise. The wind changes with your height.');
		$('status').textContent = `${$('toast-title').textContent}. ${$('toast-text').textContent}`;
	}

	function showJournal(journey) {
		const won = journey.phase === 'delivered';
		const lit = hearthsLit(journey);
		const flown = journey.trail.reduce((sum, p, i, all) => (i ? sum + Math.hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) : 0), 0);
		const highest = journey.trail.reduce((top, p) => Math.max(top, p.y), 0);
		$('journal-title').textContent = won ? 'THE CAPE IS LIT' : 'THE COAST GOES DARK';
		$('journal-line').textContent = won ? ['You found a way no hearth had opened.', 'One hearth turned the wind for you.', 'Two hearths, two new roads on the wind.', 'Every hearth burns. The whole coast glows tonight.'][lit] : `${journey.reason} Another evening, another wind.`;
		$('journal-chart').getContext('2d').drawImage($('corner-chart'), 0, 0);
		const rows = [['Time', clockText(journey.time)], ['Sun left', clockText(Math.max(0, SUNSET_SECONDS - journey.time))], ['Hearths lit', `${lit} of ${Object.keys(HEARTHS).length}`], ['Survey stones', `${journey.stones.size} of ${SURVEY_STONES.length}`], ['Distance', `${(flown / 1000).toFixed(2)} km`], ['Highest point', `${Math.round(highest)} m`]];
		$('journal-rows').replaceChildren(...rows.flatMap(([name, value]) => {
			const term = document.createElement('dt');
			const detail = document.createElement('dd');
			term.textContent = name;
			detail.textContent = value;
			return [term, detail];
		}));
		$('status').textContent = `${$('journal-title').textContent}. ${$('journal-line').textContent}`;
	}
	return { update, announce, showJournal };
}
