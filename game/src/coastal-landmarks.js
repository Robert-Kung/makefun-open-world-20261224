// What people built on this coast: the stairway town and its kiln, the brick viaduct, the mirror salt pans, the
// basalt cape and its lighthouse. Lit hearths change them for good. Layout is data, so walls also stop your feet.
import * as THREE from 'three';
import {
	buildGeometry, clamp, createScatter, DECK, DOCK, fromTown, getSurfaceHeight, getTerrainHeight, getTerrainSlope, mix, PLACES, SALT, smoothstep,
	spiralHeight, stairHeight, TERRACE_DEPTH, TERRACE_RISE, toTown, TOWER, TOWN, WORLD_HALF,
} from './world-terrain.js';
import { createPuffs, KILN, litAirMaterial, windAt } from './wind-layers-and-thermals.js';

export const TOWN_HOUSES = (() => {
	const random = createScatter(41);
	const houses = [];
	for (let row = 0; row < 5; row += 1) {
		for (const across of [-35, -27, -18.8, -10.6, 10.6, 18.8, 27, 35]) {
			const lookout = row === 4 && Math.abs(across) === 10.6;
			if (lookout || (Math.abs(across) > 30 && random() < 0.3)) continue;
			houses.push({ across: across + random() * 0.6 - 0.3, up: TOWN.stairFrom + TERRACE_DEPTH * row + 5.2, width: 6.2 + random() * 1.2, depth: 5, wall: random() < 0.42 ? 6.6 : 4.2, floor: TOWN.base + TERRACE_RISE * (row + 0.5), shade: random() });
		}
	}
	houses.push({ across: -14, up: 63, width: 12, depth: 7, wall: 5, floor: TOWN.top, shade: 0.3 });
	houses.push({ across: 15, up: 64, width: 8, depth: 6, wall: 4.4, floor: TOWN.top, shade: 0.7 });
	return houses;
})();

export function pushOutOfWalls(walker) {
	const town = toTown(walker.x, walker.z);
	if (Math.abs(town.across) < 45 && town.up > 0 && town.up < 74) {
		for (const house of TOWN_HOUSES) {
			const da = town.across - house.across;
			const du = town.up - house.up;
			const inA = house.width / 2 + 0.5 - Math.abs(da);
			const inU = house.depth / 2 + 0.5 - Math.abs(du);
			if (inA <= 0 || inU <= 0 || walker.y > house.floor + house.wall || walker.y < house.floor - 3) continue;
			if (inA < inU) town.across += Math.sign(da) * inA;
			else town.up += Math.sign(du) * inU;
			Object.assign(walker, fromTown(town.across, town.up));
		}
		pushFromPost(walker, KILN.x, KILN.z, 2.9);
	}
	const radius = Math.hypot(walker.x - TOWER.x, walker.z - TOWER.z);
	if (radius < TOWER.outer + 2 && walker.y < TOWER.gallery - 0.4) pushFromPost(walker, TOWER.x, TOWER.z, TOWER.inner);
	if (radius < TOWER.outer + 1 && walker.y >= TOWER.gallery - 0.4) pushFromPost(walker, TOWER.x, TOWER.z, 3.4);
	const rail = TOWER.outer - 0.2;
	if (walker.y > TOWER.base + 1.5 && radius > rail && radius < rail + 1) {
		walker.x = TOWER.x + ((walker.x - TOWER.x) / radius) * rail;
		walker.z = TOWER.z + ((walker.z - TOWER.z) / radius) * rail;
	}
	if (walker.x > DECK.from + 3 && walker.x < DECK.to - 6 && Math.abs(walker.y - DECK.y) < 1) walker.z = clamp(walker.z, DECK.z - DECK.half + 0.5, DECK.z + DECK.half - 0.5);
}

function pushFromPost(walker, x, z, radius) {
	const dx = walker.x - x;
	const dz = walker.z - z;
	const far = Math.hypot(dx, dz) || 0.01;
	if (far >= radius) return;
	walker.x = x + (dx / far) * radius;
	walker.z = z + (dz / far) * radius;
}

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const glowing = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const TOWN_TURN = Math.atan2(-TOWN.upX, -TOWN.upZ);

function place(parent, geometry, material, x, y, z, turn = 0) {
	const mesh = new THREE.Mesh(geometry, material);
	mesh.position.set(x, y, z);
	mesh.rotation.y = turn;
	mesh.castShadow = mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function scatterCopies(parent, geometry, material, spots, shadows = true) {
	const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
	const pose = new THREE.Object3D();
	const tint = new THREE.Color();
	spots.forEach((spot, i) => {
		pose.position.set(spot.x, spot.y, spot.z);
		pose.rotation.set(spot.lean ?? 0, spot.turn ?? 0, 0, 'YXZ');
		pose.scale.set(spot.sx ?? 1, spot.sy ?? spot.sx ?? 1, spot.sz ?? spot.sx ?? 1);
		pose.updateMatrix();
		mesh.setMatrixAt(i, pose.matrix);
		if (spot.color) mesh.setColorAt(i, tint.set(spot.color));
	});
	mesh.castShadow = shadows;
	mesh.receiveShadow = shadows;
	mesh.frustumCulled = false;
	parent.add(mesh);
	return mesh;
}

function sweptRoofGeometry() {
	const profile = [[-0.5, 0], [-0.27, 0.34], [0, 1], [0.27, 0.34], [0.5, 0]];
	const position = [];
	const uv = [];
	for (let i = 0; i < 4; i += 1) {
		const [z0, y0] = profile[i];
		const [z1, y1] = profile[i + 1];
		position.push(-0.5, y0, z0, -0.5, y1, z1, 0.5, y1, z1, -0.5, y0, z0, 0.5, y1, z1, 0.5, y0, z0);
		uv.push(0, i, 0, i + 1, 4, i + 1, 0, i, 4, i + 1, 4, i);
		for (const x of [-0.46, 0.46]) {
			position.push(x, 0, z0, x, y0, z0, x, y1, z1, x, 0, z0, x, y1, z1, x, 0, z1);
			uv.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
		}
	}
	return buildGeometry({ position: [position, 3], uv: [uv, 2] });
}

function lanternBulbGeometry() {
	const bulb = new THREE.SphereGeometry(0.5, 12, 9).scale(1, 0.86, 1);
	const [low, high] = [new THREE.Color('#ffb03a'), new THREE.Color('#e2331a')];
	const tint = new THREE.Color();
	const shades = Array.from({ length: bulb.attributes.position.count }, (_, i) => tint.lerpColors(low, high, smoothstep(-0.42, 0.2, bulb.attributes.position.getY(i))).toArray());
	bulb.setAttribute('color', new THREE.Float32BufferAttribute(shades.flat(), 3));
	return bulb;
}

function createGlows(spots) {
	const puffs = createPuffs(spots.length, THREE.AdditiveBlending);
	const tint = new THREE.Color();
	spots.forEach((s, i) => puffs.set(i, s.x, s.y, s.z, tint.set(s.color ?? '#ff7a2e'), s.alpha ?? 0.5, s.size));
	puffs.commit();
	puffs.points.renderOrder = 7;
	return puffs.points;
}

function hearthFire(parent, x, y, z, size) {
	const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55 * size, 1.9 * size, 8).translate(0, 0.9 * size, 0), glowing('#ffb23c'));
	const core = new THREE.Mesh(new THREE.ConeGeometry(0.3 * size, 1.2 * size, 7).translate(0, 0.6 * size, 0), glowing('#fff0b0'));
	const group = new THREE.Group();
	group.add(flame, core, createGlows([{ x: 0, y: size, z: 0, size: 11 * size, color: '#ff8a30', alpha: 0.8 }]));
	group.position.set(x, y, z);
	parent.add(group);
	return (time, lit) => {
		group.visible = lit;
		flame.scale.set(1, 1 + Math.sin(time * 15) * 0.16, 1);
		core.scale.y = 1 + Math.sin(time * 21 + 1) * 0.2;
	};
}

function buildStairTown(textures) {
	const town = new THREE.Group();
	const at = (across, up, y, more = {}) => ({ ...fromTown(across, up), y, turn: TOWN_TURN, ...more });
	const walls = [];
	const roofs = [];
	const panes = [];
	const frames = [];
	const bulbs = [];
	const WALL_TINTS = ['#8a4b32', '#a8623c', '#74402f', '#c08a58', '#93583a'];
	const ROOF_TINTS = ['#c9502f', '#b8432c', '#d9663a', '#a63a2b'];
	for (const house of TOWN_HOUSES) {
		const { across, up, width, depth, wall, floor, shade } = house;
		walls.push(at(across, up, floor + wall / 2 - 0.6, { sx: width, sy: wall + 1.2, sz: depth, color: WALL_TINTS[Math.floor(shade * 4.99)] }));
		roofs.push(at(across, up, floor + wall - 0.1, { sx: width + 1.7, sy: 2.5, sz: depth + 2.6, color: ROOF_TINTS[Math.floor(shade * 3.99)] }));
		const front = up - depth / 2 - 0.06;
		for (let y = floor + 1.5; y < floor + wall - 0.8; y += 2.7) {
			const count = Math.round(width / 2.1);
			for (let i = 0; i < count; i += 1) panes.push(at(across + (i - (count - 1) / 2) * 1.95, front, y + 0.4, { sx: 1.35, sy: 1.5, sz: 1, color: (i + Math.floor(shade * 7)) % 4 ? '#ffc65c' : '#ff9a45' }));
			frames.push(at(across, front - 0.45, y - 0.75, { sx: width + 0.5, sy: 0.18, sz: 1, color: '#5a3020' }));
		}
		for (const side of [-0.42, 0.42]) bulbs.push(at(across + side * width, front - 1.05, floor + wall - 0.75, { sx: 0.95 }));
	}
	const stones = [];
	for (let row = 0; row < 5; row += 1) {
		for (const side of [-1, 1]) stones.push(at(side * 22.7, TOWN.stairFrom + TERRACE_DEPTH * row + 0.7, TOWN.base + TERRACE_RISE * row + 0.2, { sx: 36.5, sy: TERRACE_RISE - 0.2, sz: 1.5, color: '#b98d64' }));
	}
	stones.push(at(0, -10.6, TOWN.base + 0.45, { sx: 40, sy: 0.9, sz: 0.8, color: '#c79c70' }));
	const treads = [];
	const steps = 64;
	for (let i = 0; i < steps; i += 1) {
		const up = mix(TOWN.stairFrom, TOWN.stairTo, (i + 0.5) / steps);
		treads.push(at(0, up, stairHeight(up) - 0.42, { sx: 6.3, sy: 0.9, sz: 0.8, color: i % 2 ? '#d8b183' : '#c69c6e' }));
		for (const side of [-1, 1]) if (i % 2) stones.push(at(side * 3.45, up, stairHeight(up) - 0.4, { sx: 0.55, sy: 1.5, sz: 1.5, color: '#a97c57' }));
	}
	const posts = [];
	for (let up = TOWN.stairFrom + 0.5; up < TOWN.stairTo - 4; up += 5.1) {
		const y = stairHeight(up);
		for (const side of [-1, 1]) {
			posts.push(at(side * 3.45, up, y + 2.3, { sx: 0.2, sy: 4.8, sz: 0.2 }));
			bulbs.push(at(side * 3.45, up - 0.5, y + 3.5, { sx: 1.15 }));
		}
		for (let i = 1; i < 6; i += 1) {
			const t = i / 6;
			bulbs.push(at(mix(-3.45, 3.45, t), up, y + 4.7 - Math.sin(t * Math.PI) * 0.75, { sx: 0.72 }));
		}
	}
	scatterCopies(town, box(1, 1, 1), lambert('#ffffff', { map: textures.planks }), walls);
	scatterCopies(town, sweptRoofGeometry(), lambert('#ffffff', { map: textures.tiles, side: THREE.DoubleSide }), roofs);
	scatterCopies(town, new THREE.PlaneGeometry(1, 1), glowing('#ffffff'), panes, false);
	scatterCopies(town, box(1, 1, 1), lambert('#ffffff'), [...frames, ...stones, ...treads]);
	scatterCopies(town, box(1, 1, 1), lambert('#5d3423'), posts);
	scatterCopies(town, lanternBulbGeometry(), glowing('#ffffff', { vertexColors: true }), bulbs, false);
	scatterCopies(town, new THREE.CylinderGeometry(0.22, 0.22, 0.16, 7), glowing('#ffd27a'), bulbs.map((b) => ({ ...b, y: b.y + 0.44 * b.sx })), false);
	town.add(createGlows(bulbs.map((b) => ({ ...b, size: 3.6 * b.sx, alpha: 0.5 }))));

	const brick = lambert('#d2734d', { map: textures.brick });
	place(town, new THREE.SphereGeometry(2.7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), brick, KILN.x, TOWN.top - 0.1, KILN.z, TOWN_TURN);
	place(town, new THREE.CylinderGeometry(0.7, 1.1, 5, 10), brick, KILN.x, TOWN.top + 4, KILN.z);
	const mouth = fromTown(0, 60.3);
	place(town, new THREE.CircleGeometry(0.95, 14), glowing('#a83a16'), mouth.x, TOWN.top + 1, mouth.z, TOWN_TURN);
	const lamp = new THREE.PointLight('#ff8b3d', 300, 46, 1.7);
	const mid = fromTown(0, 36);
	lamp.position.set(mid.x, stairHeight(36) + 6, mid.z);
	const lower = lamp.clone();
	const plaza = fromTown(0, 8);
	lower.position.set(plaza.x, TOWN.base + 6, plaza.z);
	town.add(lamp, lower);
	const fire = hearthFire(town, mouth.x, TOWN.top + 0.4, mouth.z, 1.1);
	const flue = hearthFire(town, KILN.x, TOWN.top + 6.2, KILN.z, 1.5);
	return { group: town, update: (dt, time, lit) => { fire(time, lit.kiln); flue(time, lit.kiln); } };
}

function buildViaduct(textures) {
	const bridge = new THREE.Group();
	const from = DECK.from - 4;
	const length = DECK.to + 4 - from;
	const face = new THREE.Shape().moveTo(0, -12).lineTo(length, -12).lineTo(length, DECK.y - 0.2).lineTo(0, DECK.y - 0.2).lineTo(0, -12);
	const spans = 7;
	const bay = length / spans;
	const rings = [];
	for (let i = 0; i < spans; i += 1) {
		const centre = bay * (i + 0.5);
		const half = bay / 2 - 1.6;
		const spring = 21;
		face.holes.push(new THREE.Path().moveTo(centre - half, -11).lineTo(centre - half, spring).absarc(centre, spring, half, Math.PI, 0, true).lineTo(centre + half, -11).lineTo(centre - half, -11));
		rings.push({ x: from + centre, y: spring, z: DECK.z + 3.55 }, { x: from + centre, y: spring, z: DECK.z - 3.55 });
	}
	const depth = 6.8;
	const wall = textures.brick.clone();
	wall.repeat.set(0.16, 0.16);
	place(bridge, new THREE.ExtrudeGeometry(face, { depth, bevelEnabled: false, curveSegments: 14 }), lambert('#dc6a48', { map: wall }), from, 0, DECK.z - depth / 2);
	scatterCopies(bridge, new THREE.TorusGeometry(bay / 2 - 1.2, 0.5, 6, 20, Math.PI), lambert('#f3c08c'), rings);
	const trims = [];
	for (const side of [-1, 1]) {
		trims.push({ x: from + length / 2, y: DECK.y - 0.5, z: DECK.z + side * 3.5, sx: length, sy: 0.6, sz: 0.7, color: '#f0c08e' });
		trims.push({ x: from + length / 2, y: DECK.y + 0.5, z: DECK.z + side * 3.45, sx: length, sy: 1, sz: 0.35, color: '#c95d3f' });
		trims.push({ x: from + length / 2, y: DECK.y + 0.06, z: DECK.z + side * 0.8, sx: length + 26, sy: 0.16, sz: 0.16, color: '#4b4a55' });
	}
	for (let x = from - 10; x < from + length + 12; x += 1.9) trims.push({ x, y: DECK.y - 0.06, z: DECK.z, sx: 0.5, sy: 0.14, sz: 2.7, color: '#6b4632' });
	scatterCopies(bridge, box(1, 1, 1), lambert('#ffffff'), trims);

	const car = new THREE.Group();
	place(car, box(8, 1.5, 2.6), lambert('#c8372d'), 0, 1.35, 0);
	place(car, box(7.8, 1.3, 2.5), lambert('#f6e2b8'), 0, 2.7, 0);
	place(car, box(8.2, 0.35, 2.8), lambert('#7c2a27'), 0, 3.5, 0);
	for (const side of [-1.28, 1.28]) for (let i = -2; i <= 2; i += 1) place(car, box(1, 0.8, 0.06), glowing('#ffdc82'), i * 1.45, 2.75, side);
	bridge.add(car);

	const brazier = PLACES.viaduct;
	const hearth = { x: -33, z: -33 };
	place(bridge, new THREE.CylinderGeometry(1.3, 0.8, 1.2, 8), lambert('#4a3a3c'), hearth.x, brazier.y + 0.9, hearth.z);
	place(bridge, new THREE.CylinderGeometry(1.6, 1.9, 0.5, 8), lambert('#e0b184'), hearth.x, brazier.y + 0.2, hearth.z);
	const fire = hearthFire(bridge, hearth.x, brazier.y + 1.4, hearth.z, 1.3);

	const count = 64;
	const swarm = scatterCopies(bridge, new THREE.CylinderGeometry(0.85, 0.55, 1.7, 8), glowing('#ffffff'), Array.from({ length: count }, (_, i) => ({ x: 0, y: -50, z: 0, color: i % 3 ? '#ff8b3a' : '#ffc45a' })), false);
	const glows = createPuffs(count, THREE.AdditiveBlending);
	glows.points.renderOrder = 7;
	bridge.add(glows.points);
	const pose = new THREE.Object3D();
	const amber = new THREE.Color('#ff8a35');
	let released = 0;
	function update(dt, time, lit) {
		const sweep = (time * 0.028) % 2;
		car.position.set(mix(DECK.from - 9, DECK.to + 8, smoothstep(0, 1, sweep < 1 ? sweep : 2 - sweep)), DECK.y, DECK.z);
		fire(time, lit.viaduct);
		swarm.visible = glows.points.visible = lit.viaduct;
		if (!lit.viaduct) return;
		released += dt;
		for (let i = 0; i < count; i += 1) {
			const t = (released * 0.022 + i * 0.618) % 1;
			const born = smoothstep(0, 0.03, t) * (1 - smoothstep(0.9, 1, t));
			const x = mix(-30 + ((i * 37) % 96), 60 + ((i * 53) % 150), t ** 1.5);
			const z = DECK.z + Math.sin(i * 1.7) * (6 + 30 * t);
			const y = DECK.y + 2 + t * (34 + ((i * 13) % 26));
			pose.position.set(x, y, z);
			pose.rotation.set(Math.sin(time + i) * 0.12, i, 0);
			pose.scale.setScalar(Math.max(0.01, born) * (1 + (i % 4) * 0.14));
			pose.updateMatrix();
			swarm.setMatrixAt(i, pose.matrix);
			glows.set(i, x, y, z, amber, 0.55 * born, 6);
		}
		swarm.instanceMatrix.needsUpdate = true;
		glows.commit();
	}
	return { group: bridge, update };
}

function buildSaltPans(textures) {
	const pans = new THREE.Group();
	const dikes = [];
	for (let c = 0; c <= SALT.cols; c += 1) dikes.push({ x: SALT.x - SALT.halfX + (c * SALT.halfX * 2) / SALT.cols, y: 0.48, z: SALT.z, sx: 1.5, sy: 0.94, sz: SALT.halfZ * 2 + 1.5 });
	for (let r = 0; r <= SALT.rows; r += 1) dikes.push({ x: SALT.x, y: 0.47, z: SALT.z - SALT.halfZ + (r * SALT.halfZ * 2) / SALT.rows, sx: SALT.halfX * 2 + 1.5, sy: 0.94, sz: 1.5 });
	scatterCopies(pans, box(1, 1, 1), lambert('#a9744a'), dikes);
	const random = createScatter(9);
	const cones = [];
	const cellX = (SALT.halfX * 2) / SALT.cols;
	const cellZ = (SALT.halfZ * 2) / SALT.rows;
	for (let c = 0; c < SALT.cols; c += 1) {
		for (let r = 0; r < SALT.rows; r += 1) {
			const count = (c * 5 + r * 3) % 4;
			for (let i = 0; i < count; i += 1) {
				const size = 1.5 + random() * 1.5;
				cones.push({ x: SALT.x - SALT.halfX + cellX * (c + 0.25 + 0.25 * i), y: SALT.water + size * 0.62, z: SALT.z - SALT.halfZ + cellZ * (r + 0.3 + random() * 0.4), sx: size, sy: size * 1.3, turn: random() * 3 });
			}
		}
	}
	scatterCopies(pans, new THREE.ConeGeometry(1.15, 1, 7), lambert('#fffaf0', { flatShading: true }), cones);

	const { x, z } = SALT;
	place(pans, box(7, 0.4, 7), lambert('#c08e5c', { map: textures.planks }), x, 0.85, z);
	place(pans, new THREE.CylinderGeometry(1.5, 1.8, 1.4, 10), lambert('#d2734d', { map: textures.brick }), x, 1.7, z);
	for (const [px, pz] of [[-2.8, -2.8], [2.8, -2.8], [-2.8, 2.8], [2.8, 2.8]]) place(pans, box(0.28, 5, 0.28), lambert('#6b4430'), x + px, 3, z + pz);
	place(pans, new THREE.ConeGeometry(5.6, 2.8, 4, 1).rotateY(Math.PI / 4), lambert('#c9563a', { map: textures.tiles, flatShading: true }), x, 6.7, z);
	const fire = hearthFire(pans, x, 2.3, z, 1);
	const mill = new THREE.Group();
	mill.position.set(20, 0.5, 169);
	place(mill, new THREE.CylinderGeometry(1.1, 2, 9, 8), lambert('#f3dfbd'), 0, 4.5, 0);
	place(mill, new THREE.ConeGeometry(1.9, 1.8, 8), lambert('#b8432c'), 0, 9.8, 0);
	const sails = new THREE.Group();
	for (let i = 0; i < 6; i += 1) {
		const sail = place(sails, new THREE.PlaneGeometry(1.7, 4.6).translate(0.6, 3, 0), lambert(i % 2 ? '#fff0d4' : '#ee7a45', { side: THREE.DoubleSide }), 0, 0, 0);
		sail.rotation.z = (i * Math.PI) / 3;
	}
	sails.position.set(0, 8.6, 2.1);
	mill.add(sails);
	pans.add(mill);
	let spin = 0;
	return {
		group: pans,
		update(dt, time, lit) {
			fire(time, lit.salt);
			const wind = windAt(20, 12, 160, lit);
			mill.rotation.y = Math.atan2(wind.x, wind.z);
			spin += dt * Math.hypot(wind.x, wind.z) * 0.22;
			sails.rotation.z = spin;
		},
	};
}

function buildCapeLighthouse() {
	const cape = new THREE.Group();
	const random = createScatter(77);
	const columns = [];
	for (let i = 0; i < 330; i += 1) {
		const angle = random() * Math.PI * 2;
		const radius = 23.5 + random() * 17;
		const height = mix(TOWER.base + 2.5, 1.5, smoothstep(23, 41, radius)) * (0.8 + random() * 0.35);
		const size = 1.5 + random() * 0.9;
		columns.push({ x: TOWER.x + Math.cos(angle) * radius, y: height / 2 - 4, z: TOWER.z + Math.sin(angle) * radius, sx: size, sy: height + 8, turn: random(), color: ['#454754', '#555563', '#3a3c49', '#676270'][i % 4] });
	}
	scatterCopies(cape, new THREE.CylinderGeometry(1, 1.04, 1, 6), lambert('#ffffff', { flatShading: true }), columns);

	const bands = 7;
	const height = TOWER.gallery - TOWER.base;
	for (let i = 0; i < bands; i += 1) {
		const low = mix(6, 4.7, i / bands);
		const high = mix(6, 4.7, (i + 1) / bands);
		place(cape, new THREE.CylinderGeometry(high, low, height / bands, 28), lambert(i % 2 ? '#2a2c39' : '#fff6e6'), TOWER.x, TOWER.base + (height * (i + 0.5)) / bands, TOWER.z);
	}
	const treads = [];
	const total = 42 * TOWER.turns;
	for (let i = 0; i < total; i += 1) {
		const angle = TOWER.start + (i / 42) * Math.PI * 2;
		const y = spiralHeight(angle, Math.floor(i / 42));
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		treads.push({ x: TOWER.x + cos * 7.6, y: y - 0.15, z: TOWER.z + sin * 7.6, sx: 3.4, sy: 0.34, sz: 1.2, turn: -angle, color: '#d9b88f' });
		if (i % 2 === 0) treads.push({ x: TOWER.x + cos * 9.2, y: y + 0.7, z: TOWER.z + sin * 9.2, sx: 0.14, sy: 1.5, sz: 0.14, turn: -angle, color: '#b8432c' });
		treads.push({ x: TOWER.x + cos * 9.2, y: y + 1.45, z: TOWER.z + sin * 9.2, sx: 0.16, sy: 0.16, sz: 1.5, turn: -angle, color: '#b8432c' });
	}
	scatterCopies(cape, box(1, 1, 1), lambert('#ffffff'), treads);
	const top = TOWER.gallery;
	place(cape, new THREE.CylinderGeometry(TOWER.outer, 6.6, 1.3, 28), lambert('#2a2c39'), TOWER.x, top - 0.65, TOWER.z);
	place(cape, new THREE.TorusGeometry(TOWER.outer - 0.15, 0.13, 6, 32).rotateX(Math.PI / 2), lambert('#b8432c'), TOWER.x, top + 1.2, TOWER.z);
	const glass = place(cape, new THREE.CylinderGeometry(3, 3, 5, 12, 1, true), glowing('#ffe39a', { transparent: true, opacity: 0.75, side: THREE.DoubleSide }), TOWER.x, top + 2.6, TOWER.z);
	glass.castShadow = false;
	const bars = [];
	for (let i = 0; i < 12; i += 1) bars.push({ x: TOWER.x + Math.cos((i * Math.PI) / 6) * 3.05, y: top + 2.6, z: TOWER.z + Math.sin((i * Math.PI) / 6) * 3.05, sx: 0.18, sy: 5, sz: 0.18, color: '#2a2c39' });
	scatterCopies(cape, box(1, 1, 1), lambert('#ffffff'), bars);
	place(cape, new THREE.ConeGeometry(4.3, 3.6, 16), lambert('#c8372d'), TOWER.x, top + 6.9, TOWER.z);
	place(cape, new THREE.SphereGeometry(0.5, 8, 6), glowing('#ffd27a'), TOWER.x, top + 9, TOWER.z);

	const beamMaterial = litAirMaterial('#ffd16b', 'pow(vUp, 1.5) * 0.58');
	const beams = new THREE.Group();
	beams.position.set(TOWER.x, top + 2.8, TOWER.z);
	for (const [length, flip] of [[230, 1], [150, -1]]) {
		const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.4, length * 0.085, length, 24, 1, true).translate(0, -length / 2, 0).rotateZ((flip * Math.PI) / 2), beamMaterial);
		cone.renderOrder = 8;
		beams.add(cone);
	}
	const halo = createGlows([{ x: TOWER.x, y: top + 2.8, z: TOWER.z, size: 46, color: '#ffc45c', alpha: 0.85 }, { x: TOWER.x, y: top + 2.8, z: TOWER.z, size: 14, color: '#fff2c4', alpha: 1 }]);
	cape.add(beams, halo);
	return {
		group: cape,
		update(dt, time, lit) {
			beams.rotation.y = 2.35 + time * 0.16;
			beamMaterial.uniforms.strength.value = lit.cape ? 1.6 : 1;
		},
	};
}

function buildPaperCove(textures) {
	const cove = new THREE.Group();
	const turn = -Math.atan2(DOCK.dirZ, DOCK.dirX);
	const planks = [];
	for (let along = -3; along < DOCK.length; along += 1.05) planks.push({ x: DOCK.x + DOCK.dirX * along, y: DOCK.y - 0.12, z: DOCK.z + DOCK.dirZ * along, turn, sx: 0.94, sy: 0.22, sz: 4.2, color: Math.round(along) % 2 ? '#b57f50' : '#a06d43' });
	scatterCopies(cove, box(1, 1, 1), lambert('#ffffff'), planks);
	for (const [x, z, t] of [[-214, 124, 0.5], [-205, 132, 0.2]]) {
		const y = getTerrainHeight(x, z);
		place(cove, box(7, 4, 5), lambert('#a8623c', { map: textures.planks }), x, y + 1.8, z, t);
		place(cove, sweptRoofGeometry().scale(9, 2.6, 7.6), lambert('#c9502f', { map: textures.tiles, side: THREE.DoubleSide }), x, y + 3.7, z, t);
	}
	const banners = [[-184, 104], [-200, 104], [-160, 84], [-18, 132], [-46, -14], [-49, -36], [-70, -74], [-89, -72], [221, -14], [226, -57]].map(([x, z], i) => {
		const y = getSurfaceHeight(x, z);
		place(cove, new THREE.CylinderGeometry(0.1, 0.13, 7.5, 6), lambert('#7a4b33'), x, y + 3.6, z);
		const cloth = new THREE.PlaneGeometry(4.4, 1.5, 8, 1).translate(2.2, 0, 0);
		const flag = new THREE.Mesh(cloth, lambert(i % 2 ? '#ffd277' : '#e8402a', { side: THREE.DoubleSide }));
		flag.position.set(x, y + 6.4, z);
		cove.add(flag);
		return { flag, x, y, z };
	});
	const boats = [[-150, 70], [-96, 74], [-120, 30], [60, 70], [96, 120], [150, 20], [-60, 92]].map(([x, z], i) => {
		const boat = new THREE.Group();
		const hull = place(boat, new THREE.CylinderGeometry(1.5, 0.8, 7, 6, 1).rotateZ(Math.PI / 2), lambert(i % 2 ? '#a5412c' : '#3d6f78'), 0, 0.3, 0);
		hull.scale.y = 0.6;
		place(boat, box(2.4, 1.3, 1.8), lambert('#f0d6a4'), -0.8, 1.6, 0);
		place(boat, new THREE.CylinderGeometry(0.08, 0.08, 6, 5), lambert('#6b4430'), 1, 3.6, 0);
		const sail = place(boat, new THREE.CircleGeometry(3.1, 5, 0.25, 1.9), lambert(i % 2 ? '#ffe2b0' : '#f08a4b', { side: THREE.DoubleSide }), 0.9, 2.2, 0);
		sail.castShadow = false;
		boat.add(createGlows([{ x: -2.4, y: 2, z: 0, size: 6, color: '#ffa040', alpha: 0.8 }]));
		boat.position.set(x, 0, z);
		boat.rotation.y = i * 1.3;
		cove.add(boat);
		return boat;
	});
	return {
		group: cove,
		update(dt, time, lit) {
			banners.forEach(({ flag, x, y, z }, i) => {
				const wind = windAt(x, y + 14, z, lit);
				flag.rotation.y = -Math.atan2(wind.z, wind.x);
				const { position } = flag.geometry.attributes;
				for (let v = 0; v < position.count; v += 1) position.setZ(v, Math.sin(time * 6 + i - position.getX(v) * 1.7) * position.getX(v) * 0.12);
				position.needsUpdate = true;
			});
			boats.forEach((boat, i) => {
				boat.position.y = Math.sin(time * 1.1 + i * 2) * 0.16;
				boat.rotation.z = Math.sin(time * 0.9 + i) * 0.05;
			});
		},
	};
}

function growPlants() {
	const plants = new THREE.Group();
	const random = createScatter(2024);
	const trees = [];
	const trunks = [];
	const tufts = [];
	const GREENS = ['#3f7a4a', '#4d8a4c', '#2f6a4b', '#6a9a4a', '#8aa648'];
	const built = (x, z) => {
		const town = toTown(x, z);
		if (Math.abs(town.across) < 43 && town.up > -13 && town.up < 72) return true;
		if (Math.abs(z - DECK.z) < 9 && x > DECK.from - 24 && x < DECK.to + 20) return true;
		if (Math.abs(x - SALT.x) < SALT.halfX + 5 && Math.abs(z - SALT.z) < SALT.halfZ + 5) return true;
		return Object.values(PLACES).some((p) => Math.hypot(x - p.pad.x, z - p.pad.z) < 15);
	};
	for (let i = 0; i < 9000 && (trees.length < 760 || tufts.length < 1300); i += 1) {
		const x = (random() * 2 - 1) * WORLD_HALF;
		const z = (random() * 2 - 1) * WORLD_HALF;
		const y = getTerrainHeight(x, z);
		if (y < 1.4 || built(x, z) || getTerrainSlope(x, z) > 1.05) continue;
		if (Math.hypot(x - TOWER.x, z - TOWER.z) < 60) continue;
		if (y > 6 && random() < 0.62 && trees.length < 760) {
			const size = 1.7 + random() * 2;
			trees.push({ x, y: y + size * 1.25, z, sx: size, sy: size * (0.85 + random() * 0.5), turn: random() * 6, color: GREENS[Math.floor(random() * 5)] });
			trunks.push({ x, y: y + size * 0.3, z, sx: size * 0.16, sy: size * 1.6 });
		} else if (tufts.length < 1300) tufts.push({ x, y: y - 0.1, z, sx: 1 + random() * 0.9, turn: random() * 6 });
	}
	const crown = new THREE.IcosahedronGeometry(1, 1);
	const { position } = crown.attributes;
	for (let v = 0; v < position.count; v += 1) {
		const bulge = 0.86 + 0.3 * Math.sin(position.getX(v) * 5 + position.getY(v) * 4) * Math.cos(position.getZ(v) * 5);
		position.setXYZ(v, position.getX(v) * bulge, position.getY(v) * bulge, position.getZ(v) * bulge);
	}
	crown.computeVertexNormals();
	scatterCopies(plants, crown, lambert('#ffffff', { flatShading: true }), trees);
	scatterCopies(plants, new THREE.CylinderGeometry(0.7, 1, 1, 5), lambert('#6b4a34'), trunks);

	const blade = [];
	const shade = [];
	const root = new THREE.Color('#7f8a3f');
	const plume = new THREE.Color('#ffe9c6');
	for (let i = 0; i < 7; i += 1) {
		const angle = i * 2.4;
		const lean = 0.35 + (i % 3) * 0.16;
		const [c, s] = [Math.cos(angle), Math.sin(angle)];
		blade.push(-s * 0.09, 0, c * 0.09, s * 0.09, 0, -c * 0.09, c * lean, 1.7, s * lean);
		blade.push(c * lean * 0.75, 1.25, s * lean * 0.75, c * lean - s * 0.13, 1.75, s * lean + c * 0.13, c * lean * 1.35, 2.2, s * lean * 1.35);
		shade.push(...root.toArray(), ...root.toArray(), ...plume.toArray(), ...plume.toArray(), ...plume.toArray(), ...plume.toArray());
	}
	const tuft = buildGeometry({ position: [blade, 3], color: [shade, 3] });
	tuft.setAttribute('normal', new THREE.Float32BufferAttribute(blade.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
	const sway = { value: 0 };
	const grass = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
	grass.onBeforeCompile = (shader) => {
		shader.uniforms.sway = sway;
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nuniform float sway;')
			.replace('#include <project_vertex>', 'transformed.x += (0.25 + 0.2 * sin(sway * 1.9 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.13)) * transformed.y * 0.3;\n#include <project_vertex>');
	};
	scatterCopies(plants, tuft, grass, tufts, false);
	return { group: plants, update: (dt, time) => { sway.value = time; } };
}

export function createLandmarks(textures) {
	const parts = [buildStairTown(textures), buildViaduct(textures), buildSaltPans(textures), buildCapeLighthouse(), buildPaperCove(textures), growPlants()];
	const group = new THREE.Group();
	for (const part of parts) group.add(part.group);
	return {
		group,
		update(dt, time, lit) {
			for (const part of parts) part.update(dt, time, lit);
		},
	};
}
