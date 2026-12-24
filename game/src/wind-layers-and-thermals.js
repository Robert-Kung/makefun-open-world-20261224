// The wind is the road network. Three altitude layers each carry named wind roads; choosing a height is
// choosing a route. Lighting a hearth rewrites the wind for good: it turns a headwind road around or feeds
// it into a gale. The ribbons, smoke and egrets drawn here follow the very vectors that push the lantern.
import * as THREE from 'three';
import { buildGeometry, clamp, getTerrainHeight, mix, PLACES, smoothstep } from './world-terrain.js';

export const LAYERS = [
	{ id: 'low', name: 'SEA BREEZE', from: 0, to: 28, ribbonY: 15, color: '#22dd9c' },
	{ id: 'mid', name: 'VALLEY WIND', from: 28, to: 62, ribbonY: 44, color: '#ffab00' },
	{ id: 'high', name: 'RIDGE MONSOON', from: 62, to: 105, ribbonY: 78, color: '#ff4a1c' },
];
export const SKY_LIMIT = 105;

/** `calm` is the road's speed before its hearth burns (negative: it blows backwards), `roused` after. */
export const WIND_ROADS = [
	{ id: 'salt-breeze', name: 'Salt Breeze', layer: 0, calm: 6.5, roused: 6.5, hearth: null, path: [[-205, 96], [-150, 108], [-92, 122], [-30, 138]] },
	{ id: 'creek-breeze', name: 'Creek Breeze', layer: 0, calm: 5.5, roused: 5.5, hearth: null, path: [[-185, 88], [-130, 52], [-82, 14], [-46, -20]] },
	{ id: 'brine-gale', name: 'Brine Gale', layer: 0, calm: -4.5, roused: 12, hearth: 'salt', path: [[-25, 142], [56, 128], [140, 62], [205, -12], [232, -32]] },
	{ id: 'cliff-wind', name: 'Cliff Wind', layer: 1, calm: 6.5, roused: 6.5, hearth: null, path: [[-196, 112], [-176, 40], [-134, -36], [-80, -84]] },
	{ id: 'valley-wind', name: 'Valley Wind', layer: 1, calm: -4.5, roused: 12, hearth: 'viaduct', path: [[-72, -14], [-28, -22], [60, -22], [150, 2], [232, -32]] },
	{ id: 'ridge-monsoon', name: 'Ridge Monsoon', layer: 2, calm: 8, roused: 15, hearth: 'kiln', path: [[-250, -140], [-112, -126], [-20, -78], [95, -62], [234, -36]] },
];

export const KILN = { x: PLACES.town.pad.x - 0.5 * 63, z: PLACES.town.pad.z - 0.866 * 63 };

export const THERMALS = [
	{ id: 'kiln', hearth: 'kiln', x: KILN.x, z: KILN.z, radius: 15, lift: 9, top: 100 },
	{ id: 'west-head', hearth: null, x: -238, z: -8, radius: 13, lift: 6, top: 84 },
	{ id: 'bay-stack', hearth: null, x: 131, z: 80, radius: 13, lift: 6, top: 80 },
	{ id: 'pine-stack', hearth: null, x: 174, z: -109, radius: 12, lift: 5.5, top: 78 },
];

const BACKGROUND = [{ x: -2.4, z: 0.4 }, { x: -3, z: 0.6 }, { x: 5, z: 0.8 }];
const ROAD_REACH = 42;

for (const road of WIND_ROADS) {
	const curve = new THREE.CatmullRomCurve3(road.path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
	const count = Math.round(curve.getLength() / 7);
	road.length = curve.getLength();
	road.samples = curve.getSpacedPoints(count).map((p, i) => {
		const t = curve.getTangentAt(i / count);
		return { x: p.x, z: p.z, dx: t.x, dz: t.z };
	});
}

export const roadSpeed = (road, lit) => (road.hearth && lit[road.hearth] ? road.roused : road.calm);

export function layerWeights(y) {
	const midIn = smoothstep(25, 31, y);
	const highIn = smoothstep(59, 65, y);
	return [1 - midIn, midIn * (1 - highIn), highIn];
}
export const layerIndexAt = (y) => (y < LAYERS[0].to ? 0 : y < LAYERS[1].to ? 1 : 2);

function layerWind(layer, x, z, lit) {
	let total = 0;
	let wx = 0;
	let wz = 0;
	for (const road of WIND_ROADS) {
		if (road.layer !== layer) continue;
		let near = null;
		let best = 1e9;
		for (const sample of road.samples) {
			const d = (sample.x - x) ** 2 + (sample.z - z) ** 2;
			if (d < best) [best, near] = [d, sample];
		}
		const far = Math.sqrt(best);
		const weight = Math.exp(-((far / ROAD_REACH) ** 2));
		const speed = roadSpeed(road, lit);
		const pull = far > 1 ? (Math.min(far / ROAD_REACH, 1) * 1.8) / far : 0;
		wx += weight * (near.dx * speed + (near.x - x) * pull);
		wz += weight * (near.dz * speed + (near.z - z) * pull);
		total += weight;
	}
	const share = Math.max(1, total);
	const rest = 1 - Math.min(1, total);
	return { x: wx / share + BACKGROUND[layer].x * rest, z: wz / share + BACKGROUND[layer].z * rest };
}

/** Wind vector (m/s) at a point, given which hearths burn. Lee of the ground and the landing pads is calmer. */
export function windAt(x, y, z, lit) {
	const weights = layerWeights(y);
	let wx = 0;
	let wz = 0;
	for (let i = 0; i < 3; i += 1) {
		if (weights[i] < 0.001) continue;
		const wind = layerWind(i, x, z, lit);
		wx += wind.x * weights[i];
		wz += wind.z * weights[i];
	}
	let shelter = mix(0.3, 1, smoothstep(1, 9, y - Math.max(0, getTerrainHeight(x, z))));
	for (const place of Object.values(PLACES)) {
		const far = Math.hypot(x - place.pad.x, z - place.pad.z);
		if (far < 40 && y - place.y < 26) shelter *= mix(0.4, 1, Math.max(smoothstep(10, 40, far), smoothstep(12, 26, y - place.y)));
	}
	return { x: wx * shelter, z: wz * shelter };
}

export function thermalLift(x, y, z, lit) {
	let lift = 0;
	for (const thermal of THERMALS) {
		if (thermal.hearth && !lit[thermal.hearth]) continue;
		const far = Math.hypot(x - thermal.x, z - thermal.z);
		if (far < thermal.radius) lift += thermal.lift * (1 - smoothstep(thermal.radius * 0.6, thermal.radius, far)) * (1 - smoothstep(thermal.top - 14, thermal.top, y));
	}
	return lift;
}

const RIBBON_VERTEX = `
	attribute vec3 flowUv;
	attribute vec3 along;
	varying vec2 vUv;
	varying float vFar;
	void main() {
		vUv = flowUv.xy;
		vec4 view = modelViewMatrix * vec4(position, 1.0);
		vec3 side = normalize(cross(normalize((modelViewMatrix * vec4(along, 0.0)).xyz), normalize(view.xyz)) + 1e-4);
		vFar = -view.z;
		view.xyz += side * flowUv.y * max(flowUv.z, vFar * 0.0035);
		gl_Position = projectionMatrix * view;
	}`;
const RIBBON_FRAGMENT = `
	uniform vec3 color;
	uniform float drift;
	uniform float strength;
	uniform float span;
	uniform float side;
	varying vec2 vUv;
	varying float vFar;
	void main() {
		float across = abs(vUv.y);
		float head = fract((vUv.x * side - drift) / 30.0);
		float dash = smoothstep(0.0, 0.8, head) * (1.0 - smoothstep(0.93, 1.0, head + across * 0.12));
		float body = 1.0 - smoothstep(mix(0.15, 0.85, head), mix(0.4, 1.0, head), across);
		float ends = smoothstep(0.0, 24.0, vUv.x) * (1.0 - smoothstep(span - 24.0, span, vUv.x));
		float alpha = (0.4 * (1.0 - across * across) + 0.75 * dash * body) * ends * strength;
		alpha *= smoothstep(6.0, 34.0, vFar);
		gl_FragColor = vec4(mix(color, vec3(1.0), dash * body * 0.12), alpha);
		#include <colorspace_fragment>
	}`;

function ribbonMaterial(color, span) {
	return new THREE.ShaderMaterial({
		vertexShader: RIBBON_VERTEX,
		fragmentShader: RIBBON_FRAGMENT,
		uniforms: { color: { value: new THREE.Color(color) }, drift: { value: 0 }, strength: { value: 1 }, span: { value: span }, side: { value: 1 } },
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
	});
}

function streamerGeometry(strands) {
	const position = [];
	const flowUv = [];
	const along = [];
	const index = [];
	for (const strand of strands) {
		const first = position.length / 3;
		strand.forEach((p, i) => {
			const from = strand[Math.max(0, i - 1)];
			const to = strand[Math.min(strand.length - 1, i + 1)];
			for (const edge of [-1, 1]) {
				position.push(p.x, p.y, p.z);
				along.push(to.x - from.x, to.y - from.y, to.z - from.z);
				flowUv.push(p.s, edge, p.half);
			}
			if (i > 0) index.push(first + i * 2 - 2, first + i * 2, first + i * 2 - 1, first + i * 2 - 1, first + i * 2, first + i * 2 + 1);
		});
	}
	return buildGeometry({ position: [position, 3], flowUv: [flowUv, 3], along: [along, 3] }, index);
}

function roadStrands(road) {
	const height = LAYERS[road.layer].ribbonY;
	return [[0, 0, 1.7], [-10, 4, 0.8], [9, -3.5, 1]].map(([offset, rise, half], strand) => road.samples.map((p, i) => {
		const s = (i / (road.samples.length - 1)) * road.length;
		const sway = offset + Math.sin(s / 31 + strand * 2.1) * 2.6;
		const x = p.x - p.dz * sway;
		const z = p.z + p.dx * sway;
		const y = Math.max(height + rise + Math.sin(s / 23 + strand) * 1.8, getTerrainHeight(x, z) + 5);
		return { x, y, z, half, s };
	}));
}

function thermalStrands(thermal, foot) {
	const strands = [];
	for (let arm = 0; arm < 4; arm += 1) {
		const strand = [];
		for (let i = 0; i <= 90; i += 1) {
			const t = i / 90;
			const angle = arm * (Math.PI / 2) + t * 9;
			const radius = thermal.radius * (0.35 + 0.4 * t);
			strand.push({ x: thermal.x + Math.cos(angle) * radius, y: mix(foot, thermal.top + 8, t), z: thermal.z + Math.sin(angle) * radius, half: thermal.hearth ? 1.5 : 0.5, s: t * 150 });
		}
		strands.push(strand);
	}
	return strands;
}

/** Glowing air seen edge-soft, for light beams and hot columns; `fade` is GLSL over vUp (0 foot, 1 top). */
export function litAirMaterial(color, fade) {
	return new THREE.ShaderMaterial({
		uniforms: { strength: { value: 1 }, color: { value: new THREE.Color(color) } },
		vertexShader: 'varying float vUp; varying float vFacing; void main() { vUp = uv.y; vec4 view = modelViewMatrix * vec4(position, 1.0); vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz))); gl_Position = projectionMatrix * view; }',
		fragmentShader: `uniform float strength; uniform vec3 color; varying float vUp; varying float vFacing; void main() { gl_FragColor = vec4(color, pow(vFacing, 1.5) * ${fade} * strength); \n#include <colorspace_fragment>\n }`,
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
		blending: THREE.AdditiveBlending,
	});
}

function columnMesh(thermal, foot) {
	const height = thermal.top + 14 - foot;
	const geometry = new THREE.CylinderGeometry(thermal.radius * 0.8, thermal.radius * 0.3, height, 24, 1, true);
	const mesh = new THREE.Mesh(geometry, litAirMaterial('#ffa21f', '0.5 * (1.0 - vUp)'));
	mesh.position.set(thermal.x, foot + height / 2, thermal.z);
	return mesh;
}

export function createPuffs(count, blending = THREE.NormalBlending) {
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
	geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
	geometry.setAttribute('size', new THREE.BufferAttribute(new Float32Array(count), 1));
	const material = new THREE.ShaderMaterial({
		uniforms: { scale: { value: 700 } },
		vertexShader: 'attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint; void main() { vTint = tint; vec4 view = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(300.0, size * scale / -view.z); gl_Position = projectionMatrix * view; }',
		fragmentShader: 'varying vec4 vTint; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 1.7); gl_FragColor = vec4(vTint.rgb, vTint.a * a); \n#include <colorspace_fragment>\n }',
		transparent: true,
		depthWrite: false,
		blending,
	});
	const points = new THREE.Points(geometry, material);
	points.frustumCulled = false;
	const { position, tint, size } = geometry.attributes;
	return {
		points,
		set(i, x, y, z, color, alpha, width) {
			position.setXYZ(i, x, y, z);
			tint.setXYZW(i, color.r, color.g, color.b, alpha);
			size.setX(i, width);
		},
		commit() {
			position.needsUpdate = tint.needsUpdate = size.needsUpdate = true;
		},
	};
}

const CHIMNEYS = [[-104, 58, -96], [-62, 46, -118], [-118, 52, -112], [-172, 9, 122], [-47, 6, 160]];
const PUFFS_PER_CHIMNEY = 12;
const EGRETS_PER_THERMAL = 7;

function createEgrets() {
	const wing = buildGeometry({ position: [[0.6, 0, 0, -0.5, 0, 0, 0, 0.5, 1.7, 0.6, 0, 0, 0, 0.5, -1.7, -0.5, 0, 0, 1, 0, 0, -0.9, 0, 0.14, -0.9, 0, -0.14], 3] });
	const count = EGRETS_PER_THERMAL * THERMALS.length;
	const flock = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: '#fff6e6', side: THREE.DoubleSide }), count);
	flock.frustumCulled = false;
	return flock;
}

export function createWindView() {
	const group = new THREE.Group();
	const roads = WIND_ROADS.map((road) => {
		const material = ribbonMaterial(LAYERS[road.layer].color, road.length);
		const mesh = new THREE.Mesh(streamerGeometry(roadStrands(road)), material);
		mesh.renderOrder = 5;
		group.add(mesh);
		return { road, material, drift: 0, strength: 0.6 };
	});
	const columns = THERMALS.map((thermal) => {
		const foot = Math.max(1, getTerrainHeight(thermal.x, thermal.z)) + (thermal.hearth ? 5 : 1);
		const material = ribbonMaterial(thermal.hearth ? '#ffbe2e' : '#fff1cf', 150);
		const spiral = new THREE.Mesh(streamerGeometry(thermalStrands(thermal, foot)), material);
		const column = columnMesh(thermal, foot);
		column.material.uniforms.strength.value = 0;
		spiral.renderOrder = column.renderOrder = 6;
		group.add(spiral, column);
		return { thermal, material, column, strength: 0 };
	});
	const smoke = createPuffs(CHIMNEYS.length * PUFFS_PER_CHIMNEY);
	smoke.points.renderOrder = 4;
	const flock = createEgrets();
	group.add(smoke.points, flock);
	const smokeTint = new THREE.Color('#fff0dc');
	const pose = new THREE.Object3D();

	function update(dt, time, lit) {
		const ease = 1 - Math.exp(-dt * 1.2);
		for (const view of roads) {
			const speed = roadSpeed(view.road, lit);
			view.drift += dt * Math.abs(speed) * 1.5;
			const target = view.road.hearth && lit[view.road.hearth] ? 1 : speed < 0 ? 0.5 : 0.85;
			view.strength = mix(view.strength, target, ease);
			const { uniforms } = view.material;
			uniforms.side.value = Math.sign(speed);
			uniforms.drift.value = view.drift;
			uniforms.strength.value = view.strength;
		}
		for (const view of columns) {
			const burning = !view.thermal.hearth || lit[view.thermal.hearth];
			view.strength = mix(view.strength, burning ? (view.thermal.hearth ? 1 : 0.3) : 0, ease);
			view.material.uniforms.drift.value = time * 17;
			view.material.uniforms.strength.value = view.strength;
			view.column.material.uniforms.strength.value = view.thermal.hearth ? view.strength : view.strength * 0.25;
		}
		CHIMNEYS.forEach(([x, y, z], c) => {
			const wind = windAt(x, y + 14, z, lit);
			for (let i = 0; i < PUFFS_PER_CHIMNEY; i += 1) {
				const age = (time * 0.09 + i / PUFFS_PER_CHIMNEY + c * 0.13) % 1;
				const seconds = age * 9;
				const curl = Math.sin(i * 2.4 + time * 0.7) * age * 1.6;
				smoke.set(c * PUFFS_PER_CHIMNEY + i, x + wind.x * seconds * 0.5 + curl, y + seconds * 1.7, z + wind.z * seconds * 0.5 + curl, smokeTint, 0.5 * smoothstep(0, 0.1, age) * (1 - age), 2.2 + age * 8);
			}
		});
		smoke.commit();
		THERMALS.forEach((thermal, t) => {
			for (let i = 0; i < EGRETS_PER_THERMAL; i += 1) {
				const angle = time * (0.32 + i * 0.012) + (i * Math.PI * 2) / EGRETS_PER_THERMAL;
				const radius = thermal.radius * (0.7 + 0.4 * ((i * 7) % 5) / 5);
				pose.position.set(thermal.x + Math.cos(angle) * radius, (thermal.hearth ? 72 : 34) + ((i * 11 + t * 5) % 34) + Math.sin(time * 0.5 + i) * 2, thermal.z + Math.sin(angle) * radius);
				pose.rotation.set(0.35, -angle - Math.PI / 2, 0, 'YXZ');
				pose.scale.set(1.2, clamp(1 + Math.sin(time * 5 + i * 1.9) * 0.9, 0.1, 2), 1.2);
				pose.updateMatrix();
				flock.setMatrixAt(t * EGRETS_PER_THERMAL + i, pose.matrix);
			}
		});
		flock.instanceMatrix.needsUpdate = true;
	}
	return { group, update };
}
