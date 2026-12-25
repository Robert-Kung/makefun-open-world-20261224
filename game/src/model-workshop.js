// The workshop every model on this coast is built in: plain shapes, two paints, instanced copies, the swept tile
// roof, the paper bulb with its glow, and the hearth fire.
import * as THREE from 'three';
import {buildGeometry, createScatter, mix, ramp} from './world-terrain.js';
import {createPuffs} from './wind-layers-and-thermals.js';

export const cylinder = (...size) => new THREE.CylinderGeometry(...size);
export const cone = (...size) => new THREE.ConeGeometry(...size);
export const sphere = (...size) => new THREE.SphereGeometry(...size);
export const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({color, ...extra});
export const glowing = (color, extra = {}) => new THREE.MeshBasicMaterial({color, ...extra});
export const bothSides = {side: THREE.DoubleSide};
export const box = (...size) => new THREE.BoxGeometry(...size);

export function place(parent, geometry, material, x, y, z, turn = 0) {
	const mesh = new THREE.Mesh(geometry, material);
	mesh.position.set(x, y, z);
	mesh.rotation.y = turn;
	mesh.castShadow = mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

export const spot = (x, y, z, sx = 1, sy = sx, sz = sx, turn = 0, color = null) => ({x, y, z, sx, sy, sz, turn, color});

const pose = new THREE.Object3D();
export function poseCopy(mesh, i, {x, y, z, sx, sy, sz, turn, lean = 0}) {
	pose.position.set(x, y, z);
	pose.rotation.set(lean, turn, 0, 'YXZ');
	pose.scale.set(sx, sy, sz);
	pose.updateMatrix();
	mesh.setMatrixAt(i, pose.matrix);
	mesh.instanceMatrix.needsUpdate = true;
}

export function scatterCopies(parent, geometry, material, spots, shadows = true) {
	const mesh = new THREE.InstancedMesh(geometry, material, spots.length),
		tint = new THREE.Color();
	spots.forEach((at, i) => {
		poseCopy(mesh, i, at);
		if (at.color) mesh.setColorAt(i, tint.set(at.color));
	});
	mesh.castShadow = mesh.receiveShadow = shadows;
	mesh.frustumCulled = false;
	parent.add(mesh);
	return mesh;
}

export function sweptRoofGeometry() {
	const profile = [[-.5, 0], [-.27, .34], [0, 1], [.27, .34], [.5, 0]],
		position = [],
		uv = [];
	for (let i = 0; i < 4; i++) {
		const [z0, y0] = profile[i],
			[z1, y1] = profile[i + 1];
		position.push(-.5, y0, z0, -.5, y1, z1, .5, y1, z1, -.5, y0, z0, .5, y1, z1, .5, y0, z0);
		uv.push(0, i, 0, i + 1, 4, i + 1, 0, i, 4, i + 1, 4, i);
		for (const x of [-.46, .46]) {
			position.push(x, 0, z0, x, y0, z0, x, y1, z1, x, 0, z0, x, y1, z1, x, 0, z1);
			uv.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
		}
	}
	return buildGeometry({position: [position, 3], uv: [uv, 2]});
}

function lanternBulbGeometry() {
	const bulb = sphere(.5, 12, 9).scale(1, .86, 1),
		[low, high] = [new THREE.Color('#ffb03a'), new THREE.Color('#e2331a')],
		tint = new THREE.Color(),
		shades = Array.from({length: bulb.attributes.position.count}, (_, i) => tint.lerpColors(low, high, ramp(-.42, .2, bulb.attributes.position.getY(i))).toArray());
	bulb.setAttribute('color', new THREE.Float32BufferAttribute(shades.flat(), 3));
	return bulb;
}

export function createGlows(spots) {
	const puffs = createPuffs(spots.length, THREE.AdditiveBlending),
		tint = new THREE.Color();
	spots.forEach((s, i) => puffs.set(i, s.x, s.y, s.z, tint.set(s.color ?? '#ff7a2e'), s.alpha ?? .5, s.size));
	puffs.commit();
	return puffs.points;
}

export const blocks = (parent, spots) => scatterCopies(parent, box(1, 1, 1), lambert('#ffffff'), spots);

export function hangLanterns(parent, spots) {
	scatterCopies(parent, lanternBulbGeometry(), glowing('#ffffff', {vertexColors: true}), spots, false);
	parent.add(createGlows(spots.map(({x, y, z, sx}) => ({x, y, z, size: 3.8 * sx}))));
}

export function hearthFire(parent, x, y, z, size) {
	const flame = new THREE.Mesh(cone(.55 * size, 1.9 * size, 8).translate(0, .9 * size, 0), glowing('#ffb23c')),
		core = new THREE.Mesh(cone(.3 * size, 1.2 * size, 7).translate(0, .6 * size, 0), glowing('#fff0b0')),
		group = new THREE.Group();
	group.add(flame, core, createGlows([{x: 0, y: size, z: 0, size: 11 * size, color: '#ff8a30', alpha: .8}]));
	group.position.set(x, y, z);
	parent.add(group);
	return (time, lit) => {
		group.visible = lit;
		flame.scale.set(1, 1 + Math.sin(time * 15) * .16, 1);
		core.scale.y = 1 + Math.sin(time * 21 + 1) * .2;
	};
}


/** Six-sided basalt columns crowding a shore, tall inside and sinking seaward. `clear` keeps a landing open. */
export function basaltRing(parent, seed, count, {x, z, from, to, high, low}, clear = () => true) {
	const random = createScatter(seed);
	const columns = Array.from({length: count}, (_, i) => {
		const angle = random() * Math.PI * 2,
			radius = mix(from, to, random()),
			tall = mix(high, low, ramp(from, to, radius)) * (.8 + random() * .35),
			wide = 1.5 + random() * .9;
		return spot(x + Math.cos(angle) * radius, tall / 2 - 4, z + Math.sin(angle) * radius, wide, tall + 8, wide, random(), ['#454754', '#555563', '#3a3c49', '#676270'][i % 4]);
	});
	scatterCopies(parent, cylinder(1, 1.04, 1, 6), lambert('#ffffff', {flatShading: true}), columns.filter(c => clear(c.x, c.z)));
}

/** A closed sheet of rings swept around the y axis: `shape(t, angle)` gives [x, y, z, u, v], t running 0 to 1. */
export function sweptSheet(rings, around, shape) {
	const position = [],
		uv = [],
		index = [];
	for (let r = 0; r <= rings; r++) {
		for (let a = 0; a <= around; a++) {
			const [x, y, z, u, v] = shape(r / rings, (a / around) * Math.PI * 2),
				i = r * (around + 1) + a;
			position.push(x, y, z);
			uv.push(u, v);
			if (r && a) index.push(i, i - 1, i - around - 2, i, i - around - 2, i - around - 1);
		}
	}
	return buildGeometry({position: [position, 3], uv: [uv, 2]}, index);
}
