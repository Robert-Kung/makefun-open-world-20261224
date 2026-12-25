// What the courier reads at a glance: the task, the sun as a clock, the wind ladder, oil and ember, landmarks named
// on the horizon, and the evening's journal.
import * as THREE from 'three';
import {availableAction, distanceTo, duskOf, HEARTHS, hearthsLit, nearestPlace, SUNSET_SECONDS, SURVEY_STONES, travellerOf} from './ember-journey.js';
import {clamp, PLACES, TEA, TOWER} from './world-terrain.js';
import {layerIndexAt, LAYERS, SKY_LIMIT, windAt} from './wind-layers-and-thermals.js';

const {abs, atan2, floor, hypot, max, round} = Math;
const $ = id => document.getElementById(id);
const write = (id, text) => ($(id).textContent = text);
const BEACONS = [
	{place: PLACES.cape, y: TOWER.gallery + 16, goal: true},
	{place: PLACES.pavilion, y: 114, hearth: 'pavilion'},
	{place: PLACES.islet, y: 29, hearth: 'islet'},
	{place: PLACES.town, y: 78, hearth: 'kiln'},
	{place: PLACES.viaduct, y: 48, hearth: 'viaduct'},
	{place: PLACES.salt, y: 15, hearth: 'salt'},
];
const clockText = seconds => `${floor(seconds / 60)}:${String(floor(seconds % 60)).padStart(2, '0')}`;

const PANELS = ['task', 'sun-clock', 'corner', 'ladder', 'foot-strip', 'gauges', 'prompt', 'chart-sheet'];
const TAG_GAP = 7;
const TAG_REACH = 190;

/** Landmark tags, each centred on x with its foot at y, take the nearest spot clear of panels and earlier tags, or none. */
export function arrangeTags(tags, blocked, width, height) {
	const taken = blocked.filter(box => box.right > box.left);
	return tags.map(({x, y, w, h}) => {
		const xs = [x, ...taken.flatMap(o => [o.left - TAG_GAP - w / 2, o.right + TAG_GAP + w / 2])],
			ys = [y, ...taken.flatMap(o => [o.top - TAG_GAP, o.bottom + TAG_GAP + h])];
		let best = null,
			least = TAG_REACH;
		for (const cx of xs) {
			for (const foot of ys) {
				const cost = abs(cx - x) + (foot > y ? 4 : 1) * abs(foot - y),
					box = {left: cx - w / 2, right: cx + w / 2, top: foot - h, bottom: foot};
				if (cost >= least || box.left < 8 || box.right > width - 8 || box.top < 8 || box.bottom > height - 8) continue;
				if (taken.some(o => box.left < o.right + TAG_GAP - 1 && box.right > o.left - TAG_GAP + 1 && box.top < o.bottom + TAG_GAP - 1 && box.bottom > o.top - TAG_GAP + 1)) continue;
				[best, least] = [{x: cx, y: foot, box}, cost];
			}
		}
		if (best) taken.push(best.box);
		return best;
	});
}

function adviceFor(journey) {
	const {flight, mode, lit} = journey;
	if (mode === 'foot') {
		const near = nearestPlace(journey);
		if (near === PLACES.town && !lit.kiln) return 'Climb the lantern stairs to the tea kiln';
		if (near === PLACES.viaduct && !lit.viaduct) return 'Find the brazier at the bridgehead';
		if (near === PLACES.salt && !lit.salt) return 'Cross the dikes to the brine stove';
		if (near === PLACES.pavilion && !lit.pavilion) return 'Climb the tea terraces to the pavilion';
		if (near === PLACES.islet && !lit.islet) return 'Light the beacon above the black reef';
		if (near === PLACES.cape) return 'Take the spiral stair to the lamp';
		return 'Return to your lantern and press F';
	}
	if (flight.resting) return 'Hold W to feed the flame and rise';
	if (flight.rising) return 'Rising air! It lifts you into higher wind';
	const wind = flight.wind,
		toCape = atan2(PLACES.cape.z - flight.z, PLACES.cape.x - flight.x),
		along = wind.x * Math.cos(toCape) + wind.z * Math.sin(toCape);
	if (distanceTo(journey, PLACES.cape) < 60) return 'Vent with S and set down below the lighthouse';
	if (along > 7) return 'The wind has you. Ride it to the cape';
	if (along < -2) return 'Headwind. Change height, or light a hearth to turn it';
	return 'Pick a height: each ribbon is a road';
}

export function createHud() {
	const {body} = document;
	const ladder = LAYERS.map(layer => {
		const row = $(`layer-${layer.id}`);
		return {row, needle: row.querySelector('.needle'), speed: row.querySelector('.speed')};
	});
	const beacons = BEACONS.map(beacon => {
		const tag = document.createElement('div');
		tag.className = beacon.goal ? 'beacon goal' : 'beacon';
		tag.innerHTML = '<b></b><span></span>';
		tag.firstChild.textContent = beacon.place.name;
		$('beacons').append(tag);
		return {...beacon, tag, distance: tag.lastChild, w: 0, h: 0, chars: 0, dx: 0, dy: 0, shown: false, point: new THREE.Vector3(beacon.place.x, beacon.y, beacon.place.z)};
	});
	const seen = new THREE.Vector3(),
		anchor = new THREE.Vector3();
	let toastTime = 0;
	function toast(title, text) {
		write('toast-title', title);
		write('toast-text', text);
		$('toast').classList.add('shown');
		toastTime = 6;
	}
	function boxAround(body, tall, slim, camera, width, height) {
		anchor.set(body.x, body.y + tall / 2, body.z);
		const reach = (height * tall * .52) / camera.position.distanceTo(anchor);
		seen.copy(anchor).project(camera);
		if (seen.z > 1) return {left: 0, right: 0};
		const [cx, cy] = [(seen.x * .5 + .5) * width, (.5 - seen.y * .5) * height];
		return {left: cx - reach * slim, right: cx + reach * slim, top: cy - reach, bottom: cy + reach};
	}
	function placeBeacons(journey, camera, {width, height}, hide, dt) {
		const wanted = [];
		for (const beacon of beacons) {
			seen.copy(beacon.point).project(camera);
			const far = distanceTo(journey, beacon.place);
			beacon.wanted = !hide && seen.z < 1 && abs(seen.x) < .96 && abs(seen.y) < .95 && far > 60;
			if (!beacon.wanted) continue;
			beacon.distance.textContent = `${round(far)} m`;
			if (beacon.distance.textContent.length !== beacon.chars) Object.assign(beacon, {chars: beacon.distance.textContent.length, w: beacon.tag.offsetWidth, h: beacon.tag.offsetHeight});
			wanted.push(Object.assign(beacon, {x: (seen.x * .5 + .5) * width, y: (.5 - seen.y * .5) * height}));
		}
		const blocked = [...PANELS.map(id => $(id).getBoundingClientRect()), ...[[journey.flight, 15.4, .62], [{...PLACES.cape, y: TOWER.base}, 54, .2], [{...PLACES.pavilion, y: TEA.top}, 27, .5], [{x: 104, y: 0, z: 95}, 24, .55], ...(journey.mode === 'foot' ? [[journey.walker, 3, .5]] : [])].map(sight => boxAround(...sight, camera, width, height))],
			spots = arrangeTags(wanted, blocked, width, height);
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
		const {x, y, z} = travellerOf(journey),
			current = layerIndexAt(y);
		LAYERS.forEach((layer, i) => {
			const wind = windAt(x, max(layer.ribbonY, i === 0 ? 14 : 0), z, journey.lit);
			ladder[i].row.classList.toggle('here', i === current);
			ladder[i].needle.style.transform = `rotate(${atan2(wind.z, wind.x) - heading}rad)`;
			ladder[i].speed.textContent = round(hypot(wind.x, wind.z));
		});
		$('float').style.bottom = `${Math.min(100, (y / SKY_LIMIT) * 100)}%`;
		$('ceiling').style.bottom = `${(journey.flight.ceiling / SKY_LIMIT) * 100}%`;
		$('ceiling').hidden = journey.mode !== 'lantern';
		write('altitude', `${round(y)} m`);
	}
	function update(journey, camera, dt, {width, height, chartOpen}) {
		const playing = journey.phase === 'travel';
		body.dataset.phase = journey.phase;
		body.classList.toggle('chart-open', chartOpen);
		toastTime -= dt;
		if (toastTime <= 0) $('toast').classList.remove('shown');
		const onFoot = journey.mode === 'foot';
		body.classList.toggle('on-foot', onFoot);
		if (!playing) return placeBeacons(journey, camera, {width, height}, true, dt);
		drawLadder(journey, camera.userData.heading ?? 0);
		const left = SUNSET_SECONDS - journey.time;
		write('sunset', clockText(left));
		$('sun-dot').style.left = `${duskOf(journey) * 100}%`;
		$('fuel').style.width = `${journey.flight.fuel}%`;
		$('ember').style.width = `${journey.ember}%`;
		$('gauges').classList.toggle('low', journey.ember < 25 || journey.flight.fuel < 15);
		write('distance', `${round(distanceTo(journey, PLACES.cape))} m`);
		write('advice', adviceFor(journey));
		write('progress', `HEARTHS ${hearthsLit(journey)}/${Object.keys(HEARTHS).length} · STONES ${journey.stones.size}/${SURVEY_STONES.length}`);
		const action = availableAction(journey),
			boarding = action?.act === 'board';
		if (onFoot) {
			write('footing', `${round(journey.walker.y)} m up`);
			write('lantern-far', boarding ? '' : `${round(distanceTo(journey, journey.flight.anchor))} m`);
			$('board').className = boarding ? 'near' : '';
		}
		$('prompt').hidden = !action || boarding || chartOpen;
		if (action) {
			write('prompt-key', action.key);
			write('prompt-label', action.label);
		}
		placeBeacons(journey, camera, {width, height}, false, dt);
	}
	const NEWS = {
		read: ['WIND ROAD CHARTED', 'Its arrows are now inked on your chart. Press M.'],
		moor: ['ON FOOT', 'WASD to walk, Space to jump. The lantern waits on its line.'],
		'set-off': ['CARRY THE EMBER', 'Hold W to rise. The wind changes with your height.'],
	};
	function announce({kind, hearth}) {
		const news = kind === 'light' ? [`${hearth.name} LIT`, hearth.effect] : NEWS[kind];
		if (news) toast(...news);
		write('status', `${$('toast-title').textContent}. ${$('toast-text').textContent}`);
	}
	function showJournal(journey) {
		const won = journey.phase === 'delivered',
			lit = hearthsLit(journey),
			flown = journey.trail.reduce((sum, p, i, all) => (i ? sum + hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) : 0), 0),
			highest = journey.trail.reduce((top, p) => max(top, p.y), 0);
		write('journal-title', won ? 'THE CAPE IS LIT' : 'THE COAST GOES DARK');
		write('journal-line', won ? ['You found a way no hearth had opened.', 'One hearth turned the wind for you.', 'Two hearths, two new roads on the wind.', 'Three hearths, and the coast begins to glow.', 'Four hearths. Hardly a headwind left.', 'Every hearth burns. The whole coast glows tonight.'][lit] : `${journey.reason} Another evening, another wind.`);
		$('journal-chart').getContext('2d').drawImage($('corner-chart'), 0, 0);
		const rows = [['Time', clockText(journey.time)], ['Sun left', clockText(max(0, SUNSET_SECONDS - journey.time))], ['Hearths lit', `${lit} of ${Object.keys(HEARTHS).length}`], ['Survey stones', `${journey.stones.size} of ${SURVEY_STONES.length}`], ['Distance', `${(flown / 1000).toFixed(2)} km`], ['Highest point', `${round(highest)} m`]];
		$('journal-rows').replaceChildren(...rows.flatMap(([name, value]) => {
			const term = document.createElement('dt'),
				detail = document.createElement('dd');
			term.textContent = name;
			detail.textContent = value;
			return [term, detail];
		}));
		write('status', `${$('journal-title').textContent}. ${$('journal-line').textContent}`);
	}
	return {update, announce, showJournal};
}
