// The courier's sea chart, inked from the very height grid the land is built from: washes, 10 m contours and
// the shoreline line up with the world metre for metre. Drawn small in the corner and large on M, where a
// click sets a waypoint. Wind roads appear once their survey stone has been read.
import { HEARTHS, SURVEY_STONES, travellerOf } from './ember-journey.js';
import { clamp, gridSlope, landTint, mix, PLACES, WORLD_HALF } from './world-terrain.js';
import { LAYERS, roadSpeed, WIND_ROADS } from './wind-layers-and-thermals.js';

const INK = '#4a2f2a';
const PAPER = [240, 220, 178];
const SEA = [150, 190, 180];
const CORNER_VIEW = { x: -330, z: -245, width: 645, depth: 455 };
/** Where each name sits from the foot of its stamp, so neighbours never touch. */
const NAME_SHIFT = { viaduct: [-46, 8], cape: [24, -62], salt: [0, 12] };
const STAMPS = { cove: 'stamp-cove', town: 'stamp-town', viaduct: 'stamp-viaduct', salt: 'stamp-salt', cape: 'stamp-cape' };

export function chartHeight(grid, x, z) {
	const { side, step, heights } = grid;
	const u = clamp((x + WORLD_HALF) / step, 0, side - 1.001);
	const v = clamp((z + WORLD_HALF) / step, 0, side - 1.001);
	const [col, row] = [Math.floor(u), Math.floor(v)];
	const at = row * side + col;
	return mix(mix(heights[at], heights[at + 1], u - col), mix(heights[at + side], heights[at + side + 1], u - col), v - row);
}

export const worldToChart = (x, z, size) => ({ u: ((x + WORLD_HALF) / (WORLD_HALF * 2)) * size, v: ((z + WORLD_HALF) / (WORLD_HALF * 2)) * size });
export const chartToWorld = (u, v, size) => ({ x: (u / size) * WORLD_HALF * 2 - WORLD_HALF, z: (v / size) * WORLD_HALF * 2 - WORLD_HALF });

function inkBaseChart(grid, size) {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	const context = canvas.getContext('2d');
	const image = context.createImageData(size, size);
	const heights = new Float32Array(size * size);
	for (let i = 0; i < heights.length; i += 1) {
		const { x, z } = chartToWorld((i % size) + 0.5, Math.floor(i / size) + 0.5, size);
		heights[i] = chartHeight(grid, x, z);
	}
	for (let i = 0; i < heights.length; i += 1) {
		const h = heights[i];
		const right = heights[i % size === size - 1 ? i : i + 1];
		const below = heights[i + size] ?? h;
		let paint;
		if (h > 0) {
			const { x, z } = chartToWorld(i % size, Math.floor(i / size), size);
			const col = Math.round((x + WORLD_HALF) / grid.step);
			const row = Math.round((z + WORLD_HALF) / grid.step);
			const tint = landTint(x, z, h, gridSlope(grid, col, row));
			const shade = clamp(1 + ((right - h) + (below - h)) * 0.16, 0.72, 1.18);
			paint = PAPER.map((p, c) => mix(p, tint[c] * 255, 0.5) * shade);
			const major = Math.floor(h / 50) !== Math.floor(right / 50) || Math.floor(h / 50) !== Math.floor(below / 50);
			if (major || Math.floor(h / 10) !== Math.floor(right / 10) || Math.floor(h / 10) !== Math.floor(below / 10)) paint = paint.map((p, c) => mix(p, [92, 52, 40][c], major ? 0.75 : 0.42));
		} else {
			paint = SEA.map((s, c) => mix(s, PAPER[c], 0.32 * Math.exp(h * 0.35)) - clamp(-h, 0, 14) * 1.3);
			const line = (depth) => (h < -depth) !== (right < -depth) || (h < -depth) !== (below < -depth);
			if (line(1.6) || line(3.6)) paint = paint.map((p) => p * 0.84);
		}
		if (h > 0 !== right > 0 || h > 0 !== below > 0) paint = [66, 40, 38];
		image.data.set([paint[0], paint[1], paint[2], 255], i * 4);
	}
	context.putImageData(image, 0, 0);
	return canvas;
}

function drawArrow(context, x, y, angle, size, color) {
	context.save();
	context.translate(x, y);
	context.rotate(angle);
	context.beginPath();
	context.moveTo(size, 0);
	context.lineTo(-size * 0.7, -size * 0.72);
	context.lineTo(-size * 0.3, 0);
	context.lineTo(-size * 0.7, size * 0.72);
	context.closePath();
	context.fillStyle = color;
	context.strokeStyle = INK;
	context.lineWidth = Math.max(1, size * 0.16);
	context.stroke();
	context.fill();
	context.restore();
}

function drawWindRoads(context, journey, toChart, scale, big) {
	for (const road of WIND_ROADS) {
		const known = SURVEY_STONES.some((stone) => stone.road === road.id && journey.stones.has(stone.id)) || (road.hearth && journey.lit[road.hearth]);
		if (!known) continue;
		const speed = roadSpeed(road, journey.lit);
		const color = LAYERS[road.layer].color;
		const points = road.samples.map((p) => toChart(p.x, p.z));
		context.beginPath();
		points.forEach((p, i) => context[i ? 'lineTo' : 'moveTo'](p.u, p.v));
		context.lineCap = 'round';
		context.strokeStyle = 'rgba(74,47,42,.75)';
		context.lineWidth = (big ? 5.6 : 6.4) * scale;
		context.stroke();
		context.strokeStyle = color;
		context.lineWidth = (big ? 3.4 : 4) * scale;
		context.stroke();
		const every = big ? 7 : 16;
		for (let i = Math.floor(every / 2); i < points.length; i += every) {
			const { dx, dz } = road.samples[i];
			drawArrow(context, points[i].u, points[i].v, Math.atan2(dz * speed, dx * speed), (big ? 8.5 : 12) * scale, color);
		}
	}
}

function drawTrail(context, journey, toChart, scale) {
	const { trail } = journey;
	const here = travellerOf(journey);
	context.lineJoin = 'round';
	const trace = (points, dash, width, color) => {
		context.beginPath();
		points.forEach((p, i) => {
			const { u, v } = toChart(p.x, p.z);
			context[i ? 'lineTo' : 'moveTo'](u, v);
		});
		context.setLineDash(dash);
		context.lineWidth = width;
		context.strokeStyle = color;
		context.stroke();
		context.setLineDash([]);
	};
	if (trail.length > 1) {
		trace(trail, [], 5 * scale, 'rgba(74,47,42,.55)');
		trace(trail, [], 2.6 * scale, '#fff3cf');
	}
	const goal = journey.waypoint ?? PLACES.cape;
	trace([here, goal], [9 * scale, 7 * scale], 5 * scale, 'rgba(74,47,42,.7)');
	trace([here, goal], [9 * scale, 7 * scale], 2.8 * scale, '#ffd24a');
}

function drawTraveller(context, journey, toChart, size) {
	const here = travellerOf(journey);
	const { u, v } = toChart(here.x, here.z);
	if (journey.mode === 'foot') {
		const moored = toChart(journey.flight.anchor.x, journey.flight.anchor.z);
		context.beginPath();
		context.arc(moored.u, moored.v, size * 0.55, 0, Math.PI * 2);
		context.fillStyle = '#ffb13d';
		context.strokeStyle = INK;
		context.lineWidth = size * 0.16;
		context.fill();
		context.stroke();
	}
	context.beginPath();
	context.arc(u, v, size * 1.35, 0, Math.PI * 2);
	context.fillStyle = 'rgba(255,240,200,.75)';
	context.fill();
	drawArrow(context, u, v, journey.mode === 'foot' ? here.facing : here.yaw, size, '#e2341f');
}

export function createChart({ grid, textures, corner, sheet, onWaypoint }) {
	const base = inkBaseChart(grid, 1440);
	const cornerContext = corner.getContext('2d');
	const sheetContext = sheet.getContext('2d');
	let open = false;

	function drawSpots(context, journey, toChart, stamp, big) {
		for (const [id, place] of Object.entries(PLACES)) {
			const { u, v } = toChart(place.x, place.z);
			context.drawImage(textures.images[STAMPS[id]], u - stamp / 2, v - stamp / 2, stamp, stamp);
			if (!big) continue;
			context.font = '700 17px "Trebuchet MS", "DejaVu Sans", sans-serif';
			context.textAlign = 'center';
			context.lineWidth = 5;
			context.strokeStyle = 'rgba(248,232,196,.94)';
			const [right, down] = NAME_SHIFT[id] ?? [0, 0];
			const at = [u + right, v + stamp / 2 + 17 + down];
			context.strokeText(place.name, ...at);
			context.fillStyle = id === 'cape' ? '#b32a1a' : INK;
			context.fillText(place.name, ...at);
		}
		for (const hearth of Object.values(HEARTHS)) {
			if (!journey.lit[hearth.id]) continue;
			const { u, v } = toChart(hearth.x, hearth.z);
			context.drawImage(textures.images['hearth-flame'], u - stamp * 0.1, v - stamp * 0.95, stamp * 0.62, stamp * 0.62);
		}
		if (big) {
			for (const stone of SURVEY_STONES) {
				if (!journey.stones.has(stone.id)) continue;
				const { u, v } = toChart(stone.x, stone.z);
				context.fillStyle = '#fff6dc';
				context.strokeStyle = INK;
				context.lineWidth = 2;
				context.beginPath();
				context.rect(u - 4, v - 8, 8, 12);
				context.fill();
				context.stroke();
			}
		}
		if (journey.waypoint) {
			const { u, v } = toChart(journey.waypoint.x, journey.waypoint.z);
			const r = big ? 9 : 11;
			context.beginPath();
			context.arc(u, v, r, 0, Math.PI * 2);
			context.lineWidth = r * 0.45;
			context.strokeStyle = '#e2341f';
			context.stroke();
		}
	}

	function drawCorner(journey) {
		const { width, height } = corner;
		const sx = width / CORNER_VIEW.width;
		const sy = height / CORNER_VIEW.depth;
		const toChart = (x, z) => ({ u: (x - CORNER_VIEW.x) * sx, v: (z - CORNER_VIEW.z) * sy });
		const crop = worldToChart(CORNER_VIEW.x, CORNER_VIEW.z, base.width);
		const perMetre = base.width / (WORLD_HALF * 2);
		cornerContext.drawImage(base, crop.u, crop.v, CORNER_VIEW.width * perMetre, CORNER_VIEW.depth * perMetre, 0, 0, width, height);
		drawWindRoads(cornerContext, journey, toChart, 1.1, false);
		drawTrail(cornerContext, journey, toChart, 1.3);
		drawSpots(cornerContext, journey, toChart, 52, false);
		drawTraveller(cornerContext, journey, toChart, 17);
	}

	function drawSheet(journey) {
		const size = sheet.width;
		const toChart = (x, z) => worldToChart(x, z, size);
		sheetContext.drawImage(base, 0, 0, size, size);
		sheetContext.strokeStyle = 'rgba(74,47,42,.16)';
		sheetContext.lineWidth = 1;
		for (let i = 1; i < 8; i += 1) {
			const at = (i / 8) * size;
			sheetContext.beginPath();
			sheetContext.moveTo(at, 0);
			sheetContext.lineTo(at, size);
			sheetContext.moveTo(0, at);
			sheetContext.lineTo(size, at);
			sheetContext.stroke();
		}
		drawWindRoads(sheetContext, journey, toChart, 1, true);
		drawTrail(sheetContext, journey, toChart, 1);
		drawSpots(sheetContext, journey, toChart, 46, true);
		drawTraveller(sheetContext, journey, toChart, 13);
		sheetContext.drawImage(textures.images['compass-rose'], size - 128, size - 128, 112, 112);
	}

	sheet.addEventListener('click', (event) => {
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
