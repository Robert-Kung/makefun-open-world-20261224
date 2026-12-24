// The one source of truth for the land. getTerrainHeight(x, z) is an analytic height field of a single
// C-shaped coast around a bay; the 3D mesh, the sea's shoreline, the walkable surfaces and the paper chart
// all sample it, so the map always matches the world. x grows toward the sunset, z toward the salt flats.
import * as THREE from 'three';

export const WORLD_HALF = 360;
export const GRID_CELLS = 300;

/** Named places, in world metres. `pad` is where a lantern can set down; `y` is the ground there. */
export const PLACES = {
	cove: { name: 'PAPER COVE', x: -190, z: 110, y: 2.4, pad: { x: -192, z: 112 } },
	town: { name: 'STAIRLIGHT TOWN', x: -90, z: -108, y: 40, pad: { x: -78, z: -86 } },
	viaduct: { name: 'RED-ARCH VIADUCT', x: 18, z: -25, y: 34, pad: { x: -41, z: -25 } },
	salt: { name: 'MIRROR SALT PANS', x: -25, z: 150, y: 0.6, pad: { x: -8, z: 143 } },
	cape: { name: 'CAPE LIGHTHOUSE', x: 235, z: -35, y: 18, pad: { x: 218, z: -29 } },
};

export const TOWN = { x: -78, z: -86, upX: -0.5, upZ: -0.866, base: 22, top: 58, stairFrom: 10, stairTo: 56, stairHalf: 3 };
export const DECK = { from: -29, to: 74, z: -25, half: 3.2, y: 34.4 };
export const SALT = { x: -25, z: 150, halfX: 52, halfZ: 27, cols: 6, rows: 4, water: 0.55, dike: 0.95 };
export const TOWER = { x: 235, z: -35, base: 18, gallery: 62, inner: 6.3, outer: 9.2, turns: 3, start: 2.6 };
export const DOCK = { x: -180, z: 99, dirX: 0.78, dirZ: -0.626, length: 34, half: 2.1, y: 1.9 };

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, t) => a + (b - a) * t;
export function smoothstep(lo, hi, v) {
	const t = clamp((v - lo) / (hi - lo), 0, 1);
	return t * t * (3 - 2 * t);
}

export function createScatter(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A geometry from { name: [numbers, itemSize] } and an optional index, with normals. */
export function buildGeometry(attributes, index = null) {
	const geometry = new THREE.BufferGeometry();
	for (const [name, [data, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

function latticeValue(ix, iz) {
	let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x, z) {
	const ix = Math.floor(x);
	const iz = Math.floor(z);
	const fx = smoothstep(0, 1, x - ix);
	const fz = smoothstep(0, 1, z - iz);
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
	[128, 78, 134, 82, 11],
	[172, -112, 176, -106, 12],
];

function capsuleDistance([ax, az, bx, bz, radius], x, z) {
	const dx = bx - ax;
	const dz = bz - az;
	const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
	return Math.hypot(x - ax - dx * t, z - az - dz * t) - radius;
}

function shoreDistance(x, z) {
	const wx = x + (valueNoise(x / 34, z / 34) - 0.5) * 20;
	const wz = z + (valueNoise(x / 34 + 40, z / 34 - 17) - 0.5) * 20;
	let d = 1e9;
	for (const capsule of COAST_CAPSULES) {
		const next = capsuleDistance(capsule, wx, wz);
		const h = clamp(0.5 + (0.5 * (d - next)) / 16, 0, 1);
		d = mix(d, next, h) - 16 * h * (1 - h);
	}
	return d;
}

const HILLS = [
	{ x: -36, z: -48, r: 40, h: 30 },
	{ x: 86, z: -48, r: 46, h: 40 },
	{ x: -300, z: -10, r: 72, h: 46 },
	{ x: -262, z: 118, r: 34, h: 15 },
	{ x: -148, z: 172, r: 42, h: 11 },
];

const PADS = [
	{ x: PLACES.cove.pad.x, z: PLACES.cove.pad.z, r: 11, feather: 12, h: 2.4 },
	{ x: -41, z: -25, r: 12, feather: 13, h: 34 },
	{ x: 78, z: -25, r: 8, feather: 14, h: 34 },
	{ x: -262, z: -18, r: 5, feather: 16, h: 33 },
];

/** Town coordinates: `across` runs along the terraces, `up` climbs the stairway. */
export function toTown(x, z) {
	const dx = x - TOWN.x;
	const dz = z - TOWN.z;
	return { across: -dx * TOWN.upZ + dz * TOWN.upX, up: dx * TOWN.upX + dz * TOWN.upZ };
}
export function fromTown(across, up) {
	return { x: TOWN.x - across * TOWN.upZ + up * TOWN.upX, z: TOWN.z + across * TOWN.upX + up * TOWN.upZ };
}

export function stairHeight(up) {
	return mix(TOWN.base, TOWN.top, clamp((up - TOWN.stairFrom) / (TOWN.stairTo - TOWN.stairFrom), 0, 1));
}

export const TERRACE_DEPTH = 9.2;
export const TERRACE_RISE = 7.2;

function terraceHeight(across, up) {
	const row = (up - TOWN.stairFrom) / TERRACE_DEPTH;
	let level = TOWN.base;
	if (row >= 5) level = TOWN.top;
	else if (row > 0) level = Math.min(TOWN.top, TOWN.base + TERRACE_RISE * (Math.floor(row) + 0.5 * smoothstep(0, 0.12, row % 1) + 0.5 * smoothstep(0.86, 1, row % 1)));
	const underStairs = 1 - smoothstep(3.6, 6.4, Math.abs(across));
	return mix(level, stairHeight(up) - (row > 0 && row < 5 ? 0.9 : 0), underStairs);
}

export function getTerrainHeight(x, z) {
	const shore = shoreDistance(x, z);
	let height;
	if (shore > 0) height = -Math.min(14, shore * 0.26);
	else {
		const inland = -shore;
		const rough = valueNoise(x / 46 + 9, z / 46 + 3) * 0.65 + valueNoise(x / 19, z / 19 + 30) * 0.35;
		height = 2.6 * (1 - Math.exp(-inland / 7)) + smoothstep(8, 60, inland) * 13 * rough;
		const spine = Math.exp(-(((z + 192 + 14 * Math.sin(x / 47)) / 58) ** 2)) * smoothstep(135, 40, x);
		const crag = 1 - Math.abs(valueNoise(x / 58 + 70, z / 58) * 2 - 1);
		height += spine * (48 + 40 * crag) * smoothstep(6, 62, inland);
		for (const hill of HILLS) {
			const far = Math.hypot(x - hill.x, z - hill.z) / hill.r;
			if (far < 2.4) height += hill.h * Math.exp(-far * far * 1.3) * smoothstep(2, 24, inland) * (0.8 + 0.4 * rough);
		}
	}
	for (const pad of PADS) {
		const far = Math.hypot(x - pad.x, z - pad.z);
		if (far < pad.r + pad.feather) height = mix(pad.h, height, smoothstep(pad.r, pad.r + pad.feather, far));
	}
	const town = toTown(x, z);
	const inTown = (1 - smoothstep(38, 52, Math.abs(town.across))) * smoothstep(-19, -11, town.up) * (1 - smoothstep(69, 84, town.up));
	if (inTown > 0) height = mix(height, terraceHeight(town.across, town.up), inTown);
	const saltEdge = Math.max(Math.abs(x - SALT.x) - SALT.halfX, Math.abs(z - SALT.z) - SALT.halfZ);
	if (saltEdge < 13) height = mix(0.3, height, smoothstep(1, 13, saltEdge));
	const capeFar = Math.hypot(x - TOWER.x, z - TOWER.z) + (valueNoise(x / 9, z / 9) - 0.5) * 5;
	if (capeFar < 70) height = Math.max(height, mix(TOWER.base, -10, smoothstep(26, 40, capeFar)));
	return height;
}

export function getTerrainSlope(x, z) {
	const e = 1.2;
	return Math.hypot(getTerrainHeight(x + e, z) - getTerrainHeight(x - e, z), getTerrainHeight(x, z + e) - getTerrainHeight(x, z - e)) / (2 * e);
}

export function spiralHeight(angle, turn) {
	const part = ((((angle - TOWER.start) / (Math.PI * 2)) % 1) + 1) % 1;
	return TOWER.base + ((TOWER.gallery - TOWER.base) * (part + turn)) / TOWER.turns;
}

/**
 * What a foot or a basket rests on: the highest surface no more than a step above `y`. Stairs, the viaduct
 * deck, the dock, the salt dikes and the lighthouse spiral stand over the terrain, the sea floats at 0.
 */
export function getSurfaceHeight(x, z, y = 1e9) {
	let best = getTerrainHeight(x, z);
	const reach = y + 1.1;
	const offer = (h) => {
		if (h <= reach && h > best) best = h;
	};
	const town = toTown(x, z);
	if (Math.abs(town.across) < TOWN.stairHalf + 0.3 && town.up > TOWN.stairFrom - 1 && town.up < TOWN.stairTo + 1) offer(stairHeight(town.up));
	if (x > DECK.from && x < DECK.to && Math.abs(z - DECK.z) < DECK.half) offer(DECK.y);
	const along = (x - DOCK.x) * DOCK.dirX + (z - DOCK.z) * DOCK.dirZ;
	const aside = (x - DOCK.x) * DOCK.dirZ - (z - DOCK.z) * DOCK.dirX;
	if (along > -4 && along < DOCK.length && Math.abs(aside) < DOCK.half) offer(DOCK.y);
	const sx = x - SALT.x + SALT.halfX;
	const sz = z - SALT.z + SALT.halfZ;
	if (sx > 0 && sz > 0 && sx < SALT.halfX * 2 && sz < SALT.halfZ * 2) {
		const cellX = (SALT.halfX * 2) / SALT.cols;
		const cellZ = (SALT.halfZ * 2) / SALT.rows;
		const edge = Math.min(sx % cellX, cellX - (sx % cellX), sz % cellZ, cellZ - (sz % cellZ));
		offer(edge < 0.9 ? SALT.dike : SALT.water);
	}
	const tx = x - TOWER.x;
	const tz = z - TOWER.z;
	const radius = Math.hypot(tx, tz);
	if (radius < TOWER.outer + 0.4) {
		offer(TOWER.gallery);
		if (radius > TOWER.inner - 0.6) for (let turn = 0; turn < TOWER.turns; turn += 1) offer(spiralHeight(Math.atan2(tz, tx), turn));
	}
	return best;
}

const TINT = {
	wet: [0.62, 0.52, 0.37], sand: [0.95, 0.79, 0.54], meadow: [0.62, 0.7, 0.3], tea: [0.33, 0.56, 0.3], forest: [0.2, 0.42, 0.32],
	heath: [0.52, 0.56, 0.4], rock: [0.4, 0.37, 0.39], basalt: [0.24, 0.25, 0.3], paving: [0.72, 0.57, 0.42],
};
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function landTint(x, z, height, slope) {
	const patch = valueNoise(x / 15 + 5, z / 15);
	let tint = blend(TINT.wet, TINT.sand, smoothstep(-0.4, 1.2, height));
	tint = blend(tint, TINT.meadow, smoothstep(2.6, 5, height + patch));
	tint = blend(tint, TINT.tea, smoothstep(7, 18, height + patch * 8));
	tint = blend(tint, TINT.forest, smoothstep(40, 62, height + patch * 14) * 0.8);
	tint = blend(tint, TINT.heath, smoothstep(74, 92, height));
	tint = blend(tint, TINT.rock, smoothstep(1.05, 1.7, slope + patch * 0.25));
	const town = toTown(x, z);
	if (Math.abs(town.across) < 44 && town.up > -11 && town.up < 72 && slope < 1.4) tint = blend(tint, TINT.paving, 0.75);
	const cape = Math.hypot(x - TOWER.x, z - TOWER.z);
	if (cape < 60) tint = blend(TINT.tea, TINT.basalt, Math.max(smoothstep(17, 23, cape), smoothstep(0.5, 1.2, slope)));
	return tint;
}

export function sampleHeightGrid(cells = GRID_CELLS) {
	const side = cells + 1;
	const step = (WORLD_HALF * 2) / cells;
	const heights = new Float32Array(side * side);
	for (let row = 0; row < side; row += 1) for (let col = 0; col < side; col += 1) heights[row * side + col] = getTerrainHeight(-WORLD_HALF + col * step, -WORLD_HALF + row * step);
	return { side, step, heights };
}

export function gridSlope(grid, col, row) {
	const { side, step, heights } = grid;
	const at = (c, r) => heights[clamp(r, 0, side - 1) * side + clamp(c, 0, side - 1)];
	return Math.hypot(at(col + 1, row) - at(col - 1, row), at(col, row + 1) - at(col, row - 1)) / (2 * step);
}

export function createTerrainMesh(grid) {
	const { side, step, heights } = grid;
	const positions = new Float32Array(side * side * 3);
	const colors = new Float32Array(side * side * 3);
	const terraces = new Float32Array(side * side);
	const paint = new THREE.Color();
	for (let i = 0; i < side * side; i += 1) {
		const col = i % side;
		const row = Math.floor(i / side);
		const x = -WORLD_HALF + col * step;
		const z = -WORLD_HALF + row * step;
		const slope = gridSlope(grid, col, row);
		positions.set([x, heights[i], z], i * 3);
		const tint = landTint(x, z, heights[i], slope);
		paint.setRGB(tint[0], tint[1], tint[2], THREE.SRGBColorSpace).toArray(colors, i * 3);
		const inTown = toTown(x, z);
		const built = Math.abs(inTown.across) < 48 && inTown.up > -14 && inTown.up < 74;
		terraces[i] = built || Math.hypot(x - TOWER.x, z - TOWER.z) < 60 ? 0 : smoothstep(6, 11, heights[i]) * (1 - smoothstep(48, 66, heights[i])) * (1 - smoothstep(1.1, 1.5, slope));
	}
	const index = [];
	for (let row = 0; row < side - 1; row += 1) {
		for (let col = 0; col < side - 1; col += 1) {
			const a = row * side + col;
			if (Math.max(heights[a], heights[a + 1], heights[a + side], heights[a + side + 1]) < -6) continue;
			if ((row + col) % 2) index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
			else index.push(a, a + side, a + side + 1, a, a + side + 1, a + 1);
		}
	}
	const geometry = buildGeometry({ position: [positions, 3], color: [colors, 3], terrace: [terraces, 1] }, index);
	const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
	material.onBeforeCompile = (shader) => {
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float terrace;\nvarying float vTerrace;\nvarying float vHeight;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrace = terrace;\nvHeight = position.y;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nvarying float vTerrace;\nvarying float vHeight;')
			.replace('#include <color_fragment>', `#include <color_fragment>
				float band = fract(vHeight / 3.4);
				float soft = clamp(fwidth(vHeight / 3.4) * 1.5, 0.02, 0.6);
				float hedge = smoothstep(0.0, soft, band) * (1.0 - smoothstep(0.34, 0.34 + soft, band));
				float fade = vTerrace * (1.0 - smoothstep(0.25, 0.6, soft));
				diffuseColor.rgb *= 1.0 + fade * mix(0.2, -0.34, hedge);`);
	};
	const mesh = new THREE.Mesh(geometry, material);
	mesh.receiveShadow = true;
	mesh.castShadow = true;
	return mesh;
}

/** Signed depth in metres (land is negative), so the waterline falls between grid points, not on them. */
export function createDepthTexture(grid) {
	const { side, heights } = grid;
	const data = Uint16Array.from(heights, (h) => THREE.DataUtils.toHalfFloat(-h));
	const texture = new THREE.DataTexture(data, side, side, THREE.RedFormat, THREE.HalfFloatType);
	texture.minFilter = texture.magFilter = THREE.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}
