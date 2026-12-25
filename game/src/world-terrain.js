// The one source of truth for the land: groundAt(x, z) is an analytic height field, sampled by the 3D mesh, the
// shoreline, your feet and the paper chart alike. x grows toward the sunset, z toward the salt flats.
import * as THREE from 'three';

const {PI, abs, exp, floor, hypot, imul, max, min} = Math;
export const WORLD_HALF = 360;
const GRID_CELLS = 300;

/** Named places, in world metres. `pad` is where a lantern can set down; `y` is the ground there. */
export const PLACES = {
	cove: {name: 'PAPER COVE', x: -190, z: 110, y: 2.4, pad: {x: -192, z: 112}},
	town: {name: 'STAIRLIGHT TOWN', x: -90, z: -108, y: 40, pad: {x: -78, z: -86}},
	viaduct: {name: 'RED-ARCH VIADUCT', x: 18, z: -25, y: 34, pad: {x: -41, z: -25}},
	salt: {name: 'MIRROR SALT PANS', x: -25, z: 150, y: .6, pad: {x: -8, z: 143}},
	pavilion: {name: 'JADE PAVILION', x: 94, z: -132, y: 50, pad: {x: 45, z: -114}},
	islet: {name: 'TIDEWATCH ISLET', x: 131, z: 80, y: 4.5, pad: {x: 127, z: 84}},
	cape: {name: 'CAPE LIGHTHOUSE', x: 235, z: -35, y: 18, pad: {x: 218, z: -29}},
};

export const BEACON = {x: 136, z: 74, y: 4.5};
export const TOWN = {x: -78, z: -86, dirX: -.5, dirZ: -.866, base: 22, top: 58, stairFrom: 10, stairTo: 56, stairHalf: 3};
export const DECK = {from: -29, to: 74, z: -25, half: 3.2, y: 34.4};
export const SALT = {x: -25, z: 150, halfX: 52, halfZ: 27, cols: 6, rows: 4, water: .55, dike: .95};
export const TOWER = {x: 235, z: -35, base: 18, gallery: 62, inner: 6.3, outer: 9.2, turns: 3, start: 2.6};
export const DOCK = {x: -180, z: 99, dirX: .78, dirZ: -.626, length: 34, half: 2.1, y: 1.9};
/** The tea ridge: a cone of round terraces under the pavilion, with one straight stair up from its landing. */
export const TEA = {x: 94, z: -132, top: 80, crown: 13, run: 5, rise: 7, dirX: -.94, dirZ: .342, stairTop: 14, stairFoot: 44, foot: 50, floor: 81};
/** The drowned causeway: from the islet's shore out through the sea gate, a hand above the tide. */
export const CAUSEWAY = {x: 121.5, z: 85.4, dirX: -.87, dirZ: .493, length: 50, half: 2, y: .7, gate: 20};

export const clamp = (v, lo, hi) => min(hi, max(lo, v));
export const mix = (a, b, t) => a + (b - a) * t;
export function ramp(lo, hi, v) {
	const t = clamp((v - lo) / (hi - lo), 0, 1);
	return t * t * (3 - 2 * t);
}

export const farFrom = (spot, x, z) => hypot(x - spot.x, z - spot.z);

export const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function createScatter(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = imul(s ^ (s >>> 15), 1 | s);
		t = (t + imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function buildGeometry(attributes, index = null) {
	const geometry = new THREE.BufferGeometry();
	for (const [name, [data, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

function latticeValue(ix, iz) {
	let n = imul(ix, 374761393) + imul(iz, 668265263);
	n = imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x, z) {
	const ix = floor(x),
		iz = floor(z),
		fx = ramp(0, 1, x - ix),
		fz = ramp(0, 1, z - iz);
	return mix(
		mix(latticeValue(ix, iz), latticeValue(ix + 1, iz), fx),
		mix(latticeValue(ix, iz + 1), latticeValue(ix + 1, iz + 1), fx),
		fz,
	);
}

/** Coast skeleton: capsules [ax, az, bx, bz, radius] melted together into one shoreline. */
const COAST_CAPSULES = [
	[-300, -150, 80, -165, 85],
	[82, -150, 84, -20, 40],
	[-34, -140, -36, -18, 33],
	[-300, -150, -275, 120, 54],
	[-270, 120, -205, 136, 35],
	[-210, 152, 30, 165, 33],
	[128, 78, 134, 82, 15],
	[172, -112, 176, -106, 12],
];

function capsuleDistance([ax, az, bx, bz, radius], x, z) {
	const dx = bx - ax,
		dz = bz - az,
		t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
	return hypot(x - ax - dx * t, z - az - dz * t) - radius;
}

function shoreDistance(x, z) {
	const wx = x + (valueNoise(x / 34, z / 34) - .5) * 20,
		wz = z + (valueNoise(x / 34 + 40, z / 34 - 17) - .5) * 20;
	let d = 1e9;
	for (const capsule of COAST_CAPSULES) {
		const next = capsuleDistance(capsule, wx, wz),
			h = clamp(.5 + (.5 * (d - next)) / 16, 0, 1);
		d = mix(d, next, h) - 16 * h * (1 - h);
	}
	return d;
}

const HILLS = [
	{x: -36, z: -48, r: 40, h: 30},
	{x: 86, z: -48, r: 46, h: 40},
	{x: -300, z: -10, r: 72, h: 46},
	{x: -262, z: 118, r: 34, h: 15},
	{x: -148, z: 172, r: 42, h: 11},
];

const PADS = [
	{x: PLACES.cove.pad.x, z: PLACES.cove.pad.z, r: 11, feather: 12, h: 2.4},
	{x: -41, z: -25, r: 12, feather: 13, h: 34},
	{x: 78, z: -25, r: 8, feather: 14, h: 34},
	{x: -262, z: -18, r: 5, feather: 16, h: 33},
	{x: PLACES.pavilion.pad.x, z: PLACES.pavilion.pad.z, r: 9, feather: 14, h: TEA.foot},
	{x: 131, z: 80, r: 10, feather: 9, h: 4.5},
];

/** How far (x, z) lies down a straight path, and how far beside it. */
export const onPath = ({x: px, z: pz, dirX, dirZ}, x, z) => ({out: (x - px) * dirX + (z - pz) * dirZ, aside: (z - pz) * dirX - (x - px) * dirZ});
export const offPath = ({x, z, dirX, dirZ}, out, aside) => ({x: x + dirX * out - dirZ * aside, z: z + dirZ * out + dirX * aside});
/** Town coordinates: `across` runs along the terraces, `up` climbs the stairway. */
export function toTown(x, z) {
	const {out, aside} = onPath(TOWN, x, z);
	return {across: aside, up: out};
}
export const fromTown = (across, up) => offPath(TOWN, up, across);

export function stairHeight(up) {
	return mix(TOWN.base, TOWN.top, clamp((up - TOWN.stairFrom) / (TOWN.stairTo - TOWN.stairFrom), 0, 1));
}

export const teaStairHeight = out => mix(TEA.top, TEA.foot, clamp((out - TEA.stairTop) / (TEA.stairFoot - TEA.stairTop), 0, 1));
export function teaTerraceHeight(x, z) {
	const row = max(0, (farFrom(TEA, x, z) - TEA.crown) / TEA.run);
	return TEA.top - TEA.rise * (floor(row) + ramp(.45, 1, row % 1));
}

export const TERRACE_DEPTH = 9.2;
export const TERRACE_RISE = 7.2;

function terraceHeight(across, up) {
	const row = (up - TOWN.stairFrom) / TERRACE_DEPTH;
	let level = TOWN.base;
	if (row >= 5) level = TOWN.top;
	else if (row > 0) level = min(TOWN.top, TOWN.base + TERRACE_RISE * (floor(row) + .5 * ramp(0, .12, row % 1) + .5 * ramp(.86, 1, row % 1)));
	const underStairs = 1 - ramp(3.6, 6.4, abs(across));
	return mix(level, stairHeight(up) - (row > 0 && row < 5 ? .9 : 0), underStairs);
}

export function groundAt(x, z) {
	const shore = shoreDistance(x, z);
	let height;
	if (shore > 0) height = -min(14, shore * .26);
	else {
		const inland = -shore,
			rough = valueNoise(x / 46 + 9, z / 46 + 3) * .65 + valueNoise(x / 19, z / 19 + 30) * .35;
		height = 2.6 * (1 - exp(-inland / 7)) + ramp(8, 60, inland) * 13 * rough;
		const spine = exp(-(((z + 192 + 14 * Math.sin(x / 47)) / 58) ** 2)) * ramp(135, 40, x),
			crag = 1 - abs(valueNoise(x / 58 + 70, z / 58) * 2 - 1);
		height += spine * (48 + 40 * crag) * ramp(6, 62, inland);
		for (const hill of HILLS) {
			const far = farFrom(hill, x, z) / hill.r;
			if (far < 2.4) height += hill.h * exp(-far * far * 1.3) * ramp(2, 24, inland) * (.8 + .4 * rough);
		}
		height = max(height, teaTerraceHeight(x, z) * ramp(0, 20, inland));
	}
	for (const pad of PADS) {
		const far = farFrom(pad, x, z);
		if (far < pad.r + pad.feather) height = mix(pad.h, height, ramp(pad.r, pad.r + pad.feather, far));
	}
	const {out, aside} = onPath(TEA, x, z);
	if (out > 11 && out < 46) height = mix(teaStairHeight(out) - .9, height, max(ramp(3, 7, abs(aside)), ramp(44, 46, out), ramp(14, 11, out)));
	const town = toTown(x, z),
		inTown = (1 - ramp(38, 52, abs(town.across))) * ramp(-19, -11, town.up) * (1 - ramp(69, 84, town.up));
	if (inTown > 0) height = mix(height, terraceHeight(town.across, town.up), inTown);
	const saltEdge = max(abs(x - SALT.x) - SALT.halfX, abs(z - SALT.z) - SALT.halfZ);
	if (saltEdge < 13) height = mix(.3, height, ramp(1, 13, saltEdge));
	const capeFar = farFrom(TOWER, x, z) + (valueNoise(x / 9, z / 9) - .5) * 5;
	if (capeFar < 70) height = max(height, mix(TOWER.base, -10, ramp(26, 40, capeFar)));
	return height;
}

export function slopeAt(x, z) {
	const e = 1.2;
	return hypot(groundAt(x + e, z) - groundAt(x - e, z), groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
}

export function spiralHeight(angle, turn) {
	const part = ((((angle - TOWER.start) / (PI * 2)) % 1) + 1) % 1;
	return TOWER.base + ((TOWER.gallery - TOWER.base) * (part + turn)) / TOWER.turns;
}

/** What a foot or a basket rests on: the highest of land, stairs, decks and dikes no more than a step above `y`. */
export function surfaceAt(x, z, y = 1e9) {
	let best = groundAt(x, z);
	const reach = y + 1.1;
	const offer = h => {
		if (h <= reach && h > best) best = h;
	};
	const town = toTown(x, z);
	if (abs(town.across) < TOWN.stairHalf + .3 && town.up > TOWN.stairFrom - 1 && town.up < TOWN.stairTo + 1) offer(stairHeight(town.up));
	if (x > DECK.from && x < DECK.to && abs(z - DECK.z) < DECK.half) offer(DECK.y);
	for (const pier of [DOCK, CAUSEWAY]) {
		const {out, aside} = onPath(pier, x, z);
		if (out > -4 && out < pier.length && abs(aside) < pier.half) offer(pier.y);
	}
	const {out, aside} = onPath(TEA, x, z);
	if (out > 12 && out < 45 && abs(aside) < 2.6) offer(teaStairHeight(out));
	if (farFrom(TEA, x, z) < 11) offer(TEA.floor);
	const sx = x - SALT.x + SALT.halfX,
		sz = z - SALT.z + SALT.halfZ;
	if (sx > 0 && sz > 0 && sx < SALT.halfX * 2 && sz < SALT.halfZ * 2) {
		const cellX = (SALT.halfX * 2) / SALT.cols,
			cellZ = (SALT.halfZ * 2) / SALT.rows,
			edge = min(sx % cellX, cellX - (sx % cellX), sz % cellZ, cellZ - (sz % cellZ));
		offer(edge < .9 ? SALT.dike : SALT.water);
	}
	const tx = x - TOWER.x,
		tz = z - TOWER.z,
		radius = hypot(tx, tz);
	if (radius < TOWER.outer + .4) {
		offer(TOWER.gallery);
		if (radius > TOWER.inner - .6) for (let turn = 0; turn < TOWER.turns; turn++) offer(spiralHeight(Math.atan2(tz, tx), turn));
	}
	return best;
}

const TINT = {
	wet: [.62, .52, .37], sand: [.95, .79, .54], meadow: [.62, .7, .3], tea: [.33, .56, .3], forest: [.2, .42, .32],
	heath: [.52, .56, .4], rock: [.4, .37, .39], basalt: [.24, .25, .3], paving: [.72, .57, .42],
};
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function landTint(x, z, height, slope) {
	const patch = valueNoise(x / 15 + 5, z / 15);
	let tint = blend(TINT.wet, TINT.sand, ramp(-.4, 1.2, height));
	const wash = (name, amount) => (tint = blend(tint, TINT[name], amount));
	wash('meadow', ramp(2.6, 5, height + patch));
	wash('tea', ramp(7, 18, height + patch * 8));
	wash('forest', ramp(40, 62, height + patch * 14) * .8);
	wash('heath', ramp(74, 92, height));
	wash('rock', ramp(1.05, 1.7, slope + patch * .25));
	const town = toTown(x, z);
	if (abs(town.across) < 44 && town.up > -11 && town.up < 72 && slope < 1.4) wash('paving', .75);
	const tea = farFrom(TEA, x, z);
	if (tea < 74) tint = blend(tint, blend([.5, .72, .27], [.17, .4, .22], ramp(.5, 1.7, slope)), ramp(74, 60, tea) * ramp(6, 14, height));
	if (hypot(x - 131, z - 80) < 32) return blend(blend(TINT.meadow, TINT.basalt, ramp(.1, .4, slope)), TINT.basalt, ramp(4.4, 3.4, height));
	const cape = farFrom(TOWER, x, z);
	if (cape < 60) tint = blend(TINT.tea, TINT.basalt, max(ramp(17, 23, cape), ramp(.5, 1.2, slope)));
	return tint;
}

export function sampleHeightGrid(cells = GRID_CELLS) {
	const side = cells + 1,
		step = (WORLD_HALF * 2) / cells,
		heights = new Float32Array(side * side);
	for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) heights[row * side + col] = groundAt(-WORLD_HALF + col * step, -WORLD_HALF + row * step);
	return {side, step, heights};
}

export function gridSlope(grid, col, row) {
	const {side, step, heights} = grid,
		at = (c, r) => heights[clamp(r, 0, side - 1) * side + clamp(c, 0, side - 1)];
	return hypot(at(col + 1, row) - at(col - 1, row), at(col, row + 1) - at(col, row - 1)) / (2 * step);
}

export function createTerrainMesh(grid) {
	const {side, step, heights} = grid,
		positions = new Float32Array(side * side * 3),
		colors = new Float32Array(side * side * 3),
		terraces = new Float32Array(side * side),
		paint = new THREE.Color();
	for (let i = 0; i < side * side; i++) {
		const col = i % side,
			row = floor(i / side),
			x = -WORLD_HALF + col * step,
			z = -WORLD_HALF + row * step,
			slope = gridSlope(grid, col, row);
		positions.set([x, heights[i], z], i * 3);
		const tint = landTint(x, z, heights[i], slope);
		paint.setRGB(tint[0], tint[1], tint[2], THREE.SRGBColorSpace).toArray(colors, i * 3);
		const inTown = toTown(x, z),
			built = abs(inTown.across) < 48 && inTown.up > -14 && inTown.up < 74;
		terraces[i] = built || farFrom(TEA, x, z) < 66 || farFrom(TOWER, x, z) < 60 ? 0 : ramp(6, 11, heights[i]) * (1 - ramp(48, 66, heights[i])) * (1 - ramp(1.1, 1.5, slope));
	}
	const index = [];
	for (let row = 0; row < side - 1; row++) {
		for (let col = 0; col < side - 1; col++) {
			const a = row * side + col;
			if (max(heights[a], heights[a + 1], heights[a + side], heights[a + side + 1]) < -6) continue;
			if ((row + col) % 2) index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
			else index.push(a, a + side, a + side + 1, a, a + side + 1, a + 1);
		}
	}
	const geometry = buildGeometry({position: [positions, 3], color: [colors, 3], terrace: [terraces, 1]}, index),
		material = new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true});
	material.onBeforeCompile = shader => {
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float terrace;\nvarying float vTerrace;\nvarying float vHeight;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrace = terrace;\nvHeight = position.y;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nvarying float vTerrace;\nvarying float vHeight;')
			.replace('#include <color_fragment>', `#include <color_fragment>
				float band = fract(vHeight / 3.4);
				float soft = clamp(fwidth(vHeight / 3.4) * 1.5, .02, .6);
				float hedge = smoothstep(.0, soft, band) * (1. - smoothstep(.34, .34 + soft, band));
				float fade = vTerrace * (1. - smoothstep(.25, .6, soft));
				diffuseColor.rgb *= 1. + fade * mix(.2, -.34, hedge);`);
	};
	const mesh = new THREE.Mesh(geometry, material);
	mesh.receiveShadow = mesh.castShadow = true;
	return mesh;
}

/** Signed depth, land negative, so the waterline falls between grid points. */
export function createDepthTexture(grid) {
	const {side, heights} = grid,
		data = Uint16Array.from(heights, h => THREE.DataUtils.toHalfFloat(-h)),
		texture = new THREE.DataTexture(data, side, side, THREE.RedFormat, THREE.HalfFloatType);
	texture.minFilter = texture.magFilter = THREE.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}
