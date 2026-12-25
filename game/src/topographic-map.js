// The courier's sea chart, inked from the very height grid the land is built from, so it matches the world metre
// for metre. Small in the corner, large on M, where a click sets a waypoint.
import {HEARTHS, SURVEY_STONES, travellerOf} from './ember-journey.js';
import {clamp, gridSlope, landTint, mix, PLACES, WORLD_HALF} from './world-terrain.js';
import {courseOf, isFed, LAYERS, roadSpeed, WIND_ROADS} from './wind-layers-and-thermals.js';

const {PI, floor, round} = Math;
const INK = '#4a2f2a';
const PAPER = [240, 220, 178];
const SEA = [150, 190, 180];
const CORNER_VIEW = {x: -330, z: -245, width: 645, depth: 455};
/** Where each name sits from the foot of its stamp, so neighbours never touch. */
const NAME_SHIFT = {viaduct: [-46, 8], cape: [24, -62], salt: [0, 12], town: [0, 10], pavilion: [0, -66], islet: [44, 3]};

export function chartHeight(grid, x, z) {
	const {side, step, heights} = grid,
		u = clamp((x + WORLD_HALF) / step, 0, side - 1.001),
		v = clamp((z + WORLD_HALF) / step, 0, side - 1.001),
		[col, row] = [floor(u), floor(v)],
		at = row * side + col;
	return mix(mix(heights[at], heights[at + 1], u - col), mix(heights[at + side], heights[at + side + 1], u - col), v - row);
}

export const worldToChart = (x, z, size) => ({u: ((x + WORLD_HALF) / (WORLD_HALF * 2)) * size, v: ((z + WORLD_HALF) / (WORLD_HALF * 2)) * size});
export const chartToWorld = (u, v, size) => ({x: (u / size) * WORLD_HALF * 2 - WORLD_HALF, z: (v / size) * WORLD_HALF * 2 - WORLD_HALF});

function inkBaseChart(grid, size) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	const pen = canvas.getContext('2d'),
		image = pen.createImageData(size, size),
		heights = new Float32Array(size * size);
	for (let i = 0; i < heights.length; i++) {
		const {x, z} = chartToWorld((i % size) + .5, floor(i / size) + .5, size);
		heights[i] = chartHeight(grid, x, z);
	}
	for (let i = 0; i < heights.length; i++) {
		const h = heights[i],
			right = heights[i % size === size - 1 ? i : i + 1],
			below = heights[i + size] ?? h;
		let paint;
		if (h > 0) {
			const {x, z} = chartToWorld(i % size, floor(i / size), size),
				col = round((x + WORLD_HALF) / grid.step),
				row = round((z + WORLD_HALF) / grid.step),
				tint = landTint(x, z, h, gridSlope(grid, col, row)),
				shade = clamp(1 + ((right - h) + (below - h)) * .16, .72, 1.18);
			paint = PAPER.map((p, c) => mix(p, tint[c] * 255, .5) * shade);
			const major = floor(h / 50) !== floor(right / 50) || floor(h / 50) !== floor(below / 50);
			if (major || floor(h / 10) !== floor(right / 10) || floor(h / 10) !== floor(below / 10)) paint = paint.map((p, c) => mix(p, [92, 52, 40][c], major ? .75 : .42));
		} else {
			paint = SEA.map((s, c) => mix(s, PAPER[c], .32 * Math.exp(h * .35)) - clamp(-h, 0, 14) * 1.3);
			const line = depth => (h < -depth) !== (right < -depth) || (h < -depth) !== (below < -depth);
			if (line(1.6) || line(3.6)) paint = paint.map(p => p * .84);
		}
		if (h > 0 !== right > 0 || h > 0 !== below > 0) paint = [66, 40, 38];
		image.data.set([paint[0], paint[1], paint[2], 255], i * 4);
	}
	pen.putImageData(image, 0, 0);
	return canvas;
}

function stroke(pen, color, width) {
	pen.strokeStyle = color;
	pen.lineWidth = width;
	pen.stroke();
}
function disc(pen, u, v, radius) {
	pen.beginPath();
	pen.arc(u, v, radius, 0, PI * 2);
}

function drawArrow(pen, x, y, angle, size, color) {
	pen.save();
	pen.translate(x, y);
	pen.rotate(angle);
	pen.beginPath();
	pen.moveTo(size, 0);
	pen.lineTo(-size * .7, -size * .72);
	pen.lineTo(-size * .3, 0);
	pen.lineTo(-size * .7, size * .72);
	pen.closePath();
	pen.fillStyle = color;
	stroke(pen, INK, Math.max(1, size * .16));
	pen.fill();
	pen.restore();
}

function drawWindRoads(pen, journey, toChart, scale, big) {
	for (const road of WIND_ROADS) {
		const spans = isFed(road, journey.lit) ? [[0, 1]] : SURVEY_STONES.filter(stone => stone.road === road.id && journey.stones.has(stone.id)).map(stone => stone.span);
		if (!spans.length) continue;
		const {samples} = courseOf(road, journey.lit),
			known = i => spans.some(([from, to]) => i >= from * (samples.length - 1) - .5 && i <= to * (samples.length - 1) + .5),
			speed = roadSpeed(road, journey.lit),
			color = LAYERS[road.layer].color,
			points = samples.map(p => toChart(p.x, p.z));
		pen.beginPath();
		points.forEach((p, i) => known(i) && pen[i && known(i - 1) ? 'lineTo' : 'moveTo'](p.u, p.v));
		pen.lineCap = 'round';
		stroke(pen, 'rgba(74,47,42,.75)', (big ? 5.6 : 6.4) * scale);
		stroke(pen, color, (big ? 3.4 : 4) * scale);
		const every = big ? 7 : 16;
		for (let i = floor(every / 2); i < points.length; i += every) {
			if (!known(i)) continue;
			const {dx, dz} = samples[i];
			drawArrow(pen, points[i].u, points[i].v, Math.atan2(dz * speed, dx * speed), (big ? 8.5 : 12) * scale, color);
		}
	}
}

function drawTrail(pen, journey, toChart, scale) {
	const {trail} = journey,
		here = travellerOf(journey);
	pen.lineJoin = 'round';
	const trace = (points, dash, color) => {
		pen.beginPath();
		points.forEach((p, i) => {
			const {u, v} = toChart(p.x, p.z);
			pen[i ? 'lineTo' : 'moveTo'](u, v);
		});
		pen.setLineDash(dash);
		stroke(pen, 'rgba(74,47,42,.6)', 5 * scale);
		stroke(pen, color, 2.7 * scale);
		pen.setLineDash([]);
	};
	if (trail.length > 1) trace(trail, [], '#fff3cf');
	trace([here, journey.waypoint ?? PLACES.cape], [9 * scale, 7 * scale], '#ffd24a');
}

function drawTraveller(pen, journey, toChart, size) {
	const here = travellerOf(journey),
		{u, v} = toChart(here.x, here.z);
	if (journey.mode === 'foot') {
		const moored = toChart(journey.flight.anchor.x, journey.flight.anchor.z);
		disc(pen, moored.u, moored.v, size * .55);
		pen.fillStyle = '#ffb13d';
		pen.fill();
		stroke(pen, INK, size * .16);
	}
	disc(pen, u, v, size * 1.35);
	pen.fillStyle = 'rgba(255,240,200,.75)';
	pen.fill();
	drawArrow(pen, u, v, journey.mode === 'foot' ? here.facing : here.yaw, size, '#e2341f');
}

export function createChart({grid, textures, corner, sheet, onWaypoint}) {
	const base = inkBaseChart(grid, 1440),
		cornerPen = corner.getContext('2d'),
		sheetPen = sheet.getContext('2d');
	let open = false;
	function drawSpots(pen, journey, toChart, stamp, big) {
		for (const [id, place] of Object.entries(PLACES)) {
			const {u, v} = toChart(place.x, place.z);
			pen.drawImage(textures.images[`stamp-${id}`], u - stamp / 2, v - stamp / 2, stamp, stamp);
			if (!big) continue;
			pen.font = '700 17px "Trebuchet MS", "DejaVu Sans", sans-serif';
			pen.textAlign = 'center';
			pen.lineWidth = 5;
			pen.strokeStyle = 'rgba(248,232,196,.94)';
			const [right, down] = NAME_SHIFT[id] ?? [0, 0],
				at = [u + right, v + stamp / 2 + 17 + down];
			pen.strokeText(place.name, ...at);
			pen.fillStyle = id === 'cape' ? '#b32a1a' : INK;
			pen.fillText(place.name, ...at);
		}
		for (const hearth of Object.values(HEARTHS)) {
			if (!journey.lit[hearth.id]) continue;
			const {u, v} = toChart(hearth.x, hearth.z);
			pen.drawImage(textures.images['hearth-flame'], u - stamp * .1, v - stamp * .95, stamp * .62, stamp * .62);
		}
		if (big) {
			for (const stone of SURVEY_STONES) {
				const {u, v} = toChart(stone.x, stone.z);
				pen.fillStyle = journey.stones.has(stone.id) ? '#fff6dc' : '#8d8794';
				pen.beginPath();
				pen.rect(u - 4, v - 8, 8, 12);
				pen.fill();
				stroke(pen, INK, 2);
			}
		}
		if (journey.waypoint) {
			const {u, v} = toChart(journey.waypoint.x, journey.waypoint.z),
				r = big ? 9 : 11;
			disc(pen, u, v, r);
			stroke(pen, '#e2341f', r * .45);
		}
	}
	function drawCorner(journey) {
		const {width, height} = corner,
			sx = width / CORNER_VIEW.width,
			sy = height / CORNER_VIEW.depth,
			toChart = (x, z) => ({u: (x - CORNER_VIEW.x) * sx, v: (z - CORNER_VIEW.z) * sy}),
			crop = worldToChart(CORNER_VIEW.x, CORNER_VIEW.z, base.width),
			perMetre = base.width / (WORLD_HALF * 2);
		cornerPen.drawImage(base, crop.u, crop.v, CORNER_VIEW.width * perMetre, CORNER_VIEW.depth * perMetre, 0, 0, width, height);
		drawWindRoads(cornerPen, journey, toChart, 1.1, false);
		drawTrail(cornerPen, journey, toChart, 1.3);
		drawSpots(cornerPen, journey, toChart, 52, false);
		drawTraveller(cornerPen, journey, toChart, 17);
	}
	function drawSheet(journey) {
		const size = sheet.width,
			toChart = (x, z) => worldToChart(x, z, size);
		sheetPen.drawImage(base, 0, 0, size, size);
		for (let i = 1; i < 8; i++) {
			const at = (i / 8) * size;
			sheetPen.beginPath();
			sheetPen.rect(at, -9, size, size + 18);
			sheetPen.rect(-9, at, size + 18, size);
			stroke(sheetPen, 'rgba(74,47,42,.16)', 1);
		}
		drawWindRoads(sheetPen, journey, toChart, 1, true);
		drawTrail(sheetPen, journey, toChart, 1);
		drawSpots(sheetPen, journey, toChart, 46, true);
		drawTraveller(sheetPen, journey, toChart, 13);
		sheetPen.drawImage(textures.images['compass-rose'], size - 128, size - 128, 112, 112);
	}
	sheet.addEventListener('click', event => {
		const frame = sheet.getBoundingClientRect();
		onWaypoint(chartToWorld(event.clientX - frame.left, event.clientY - frame.top, frame.width));
	});
	return {
		isOpen: () => open,
		toggle(want = !open) {
			open = want;
		},
		draw(journey) {
			drawCorner(journey);
			if (open) drawSheet(journey);
		},
	};
}
