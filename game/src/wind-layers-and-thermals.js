// The wind is the road network: three altitude layers of named wind roads, so choosing a height is choosing a route.
// A lit hearth turns a road around or feeds it into a gale. Ribbons, smoke and egrets follow the same vectors.
import * as THREE from 'three';
import {poseCopy} from './model-workshop.js';
import {buildGeometry, clamp, farFrom, groundAt, mix, PLACES, ramp} from './world-terrain.js';

const {PI, atan2, ceil, cos, exp, floor, max, min, sin} = Math;
export const LAYERS = [
	{id: 'low', to: 28, ribbonY: 15, color: '#22dd9c'},
	{id: 'mid', to: 62, ribbonY: 44, color: '#ffab00'},
	{id: 'high', to: 105, ribbonY: 78, color: '#ff4a1c'},
];
export const SKY_LIMIT = 105;

/** `calm` is a road's speed before any hearth in `fed` burns (negative: it blows backwards), `fed` its speed after. */
export const WIND_ROADS = [
	{id: 'salt-breeze', layer: 0, calm: 6.5, fed: {salt: 10}, path: [[-205, 96], [-150, 108], [-92, 122], [-30, 138], [40, 126], [92, 106]]},
	{id: 'creek-breeze', layer: 0, calm: 5.5, fed: {}, path: [[-185, 88], [-130, 52], [-82, 14], [-46, -20]]},
	{id: 'brine-gale', layer: 0, calm: -4.5, fed: {salt: 12}, path: [[112, 94], [164, 70], [212, 18], [233, -28]]},
	{id: 'cliff-wind', layer: 1, calm: 6.5, fed: {}, path: [[-196, 112], [-176, 40], [-134, -36], [-80, -84]]},
	{id: 'valley-wind', layer: 1, calm: -4.5, fed: {viaduct: 12}, path: [[-72, -14], [-28, -22], [60, -22], [150, 2], [232, -32]]},
	{id: 'tide-draft', layer: 1, calm: -3, fed: {islet: 13}, path: [[126, 80], [150, 46], [194, 0], [231, -32]]},
	{id: 'ridge-monsoon', layer: 2, calm: 8, fed: {kiln: 15, pavilion: 17}, path: [[-250, -140], [-112, -126], [-52, -80], [0, -92], [48, -64], [108, -82], [168, -40], [234, -36]], straight: [[-250, -140], [-112, -120], [-20, -84], [95, -62], [234, -36]]},
];

export const KILN = {x: PLACES.town.pad.x - .5 * 63, z: PLACES.town.pad.z - .866 * 63};

export const THERMALS = [
	{id: 'kiln', hearth: 'kiln', x: KILN.x, z: KILN.z, radius: 15, lift: 9, top: 100},
	{id: 'west-head', hearth: null, x: -238, z: -8, radius: 13, lift: 6, top: 84},
	{id: 'islet', hearth: 'islet', x: 131, z: 80, radius: 15, lift: 9, top: 96},
	{id: 'pine-stack', hearth: null, x: 174, z: -109, radius: 12, lift: 5.5, top: 78},
];

const BACKGROUND = [{x: -2.4, z: .4}, {x: -3, z: .6}, {x: 5, z: .8}];
const ROAD_REACH = 42;

function layCourse(path) {
	const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'),
		length = curve.getLength(),
		count = Math.round(length / 7);
	const samples = curve.getSpacedPoints(count).map((p, i) => {
		const t = curve.getTangentAt(i / count);
		return {x: p.x, z: p.z, dx: t.x, dz: t.z};
	});
	return {samples, length};
}
for (const road of WIND_ROADS) road.courses = [road.path, road.straight].filter(Boolean).map(layCourse);

export const isFed = (road, lit) => Object.keys(road.fed).some(id => lit[id]);
export const roadSpeed = (road, lit) => Object.entries(road.fed).reduce((speed, [id, fed]) => (lit[id] ? max(speed, fed) : speed), road.calm);
/** The tea ridge brazier pulls the winding monsoon straight. */
export const courseOf = (road, lit) => road.courses[lit.pavilion && road.straight ? 1 : 0];

export function layerWeights(y) {
	const midIn = ramp(25, 31, y),
		highIn = ramp(59, 65, y);
	return [1 - midIn, midIn * (1 - highIn), highIn];
}
export const layerIndexAt = y => (y < LAYERS[0].to ? 0 : y < LAYERS[1].to ? 1 : 2);

function layerWind(layer, x, z, lit) {
	let total = 0,
		wx = 0,
		wz = 0;
	for (const road of WIND_ROADS) {
		if (road.layer !== layer) continue;
		let near = null,
			best = 1e9;
		for (const sample of courseOf(road, lit).samples) {
			const d = (sample.x - x) ** 2 + (sample.z - z) ** 2;
			if (d < best) [best, near] = [d, sample];
		}
		const far = Math.sqrt(best),
			weight = exp(-((far / ROAD_REACH) ** 2)),
			speed = roadSpeed(road, lit),
			pull = far > 1 ? (min(far / ROAD_REACH, 1) * 1.8) / far : 0;
		wx += weight * (near.dx * speed + (near.x - x) * pull);
		wz += weight * (near.dz * speed + (near.z - z) * pull);
		total += weight;
	}
	const share = max(1, total),
		rest = 1 - min(1, total);
	return {x: wx / share + BACKGROUND[layer].x * rest, z: wz / share + BACKGROUND[layer].z * rest};
}

/** Wind vector (m/s) at a point, given which hearths burn. Lee of the ground and the landing pads is calmer. */
export function windAt(x, y, z, lit) {
	const weights = layerWeights(y);
	let wx = 0,
		wz = 0;
	for (let i = 0; i < 3; i++) {
		if (weights[i] < .001) continue;
		const wind = layerWind(i, x, z, lit);
		wx += wind.x * weights[i];
		wz += wind.z * weights[i];
	}
	let shelter = mix(.3, 1, ramp(1, 9, y - max(0, groundAt(x, z))));
	for (const place of Object.values(PLACES)) {
		const far = farFrom(place.pad, x, z);
		if (far < 40 && y - place.y < 26) shelter *= mix(.4, 1, max(ramp(10, 40, far), ramp(12, 26, y - place.y)));
	}
	return {x: wx * shelter, z: wz * shelter};
}

export function thermalLift(x, y, z, lit) {
	let lift = 0;
	for (const thermal of THERMALS) {
		if (thermal.hearth && !lit[thermal.hearth]) continue;
		const far = farFrom(thermal, x, z);
		if (far < thermal.radius) lift += thermal.lift * (1 - ramp(thermal.radius * .6, thermal.radius, far)) * (1 - ramp(thermal.top - 14, thermal.top, y));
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
		vec4 view = modelViewMatrix * vec4(position, 1.);
		vec3 side = normalize(cross(normalize((modelViewMatrix * vec4(along, .0)).xyz), normalize(view.xyz)) + 1e-4);
		vFar = -view.z;
		view.xyz += side * flowUv.y * max(flowUv.z, vFar * .0035);
		gl_Position = projectionMatrix * view;
	}`;
const RIBBON_FRAGMENT = `
	uniform vec3 color;
	uniform float drift;
	uniform float strength, span, side;
	varying vec2 vUv;
	varying float vFar;
	void main() {
		float across = abs(vUv.y);
		float head = fract((vUv.x * side - drift) / 30.);
		float dash = smoothstep(.0, .8, head) * (1. - smoothstep(.93, 1., head + across * .12));
		float body = 1. - smoothstep(mix(.15, .85, head), mix(.4, 1., head), across);
		float ends = smoothstep(.0, 24., vUv.x) * (1. - smoothstep(span - 24., span, vUv.x));
		float alpha = (.4 * (1. - across * across) + .75 * dash * body) * ends * strength;
		alpha *= smoothstep(6., 34., vFar);
		gl_FragColor = vec4(mix(color, vec3(1.), dash * body * .12), alpha);
		#include <colorspace_fragment>
	}`;

/** A see-through, unlit shader for ribbons, light, flame and smoke. */
export const airShader = more => new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, ...more});

function ribbonMaterial(color, span) {
	return airShader({
		vertexShader: RIBBON_VERTEX,
		fragmentShader: RIBBON_FRAGMENT,
		uniforms: {color: {value: new THREE.Color(color)}, drift: {value: 0}, strength: {value: 1}, span: {value: span}, side: {value: 1}},
	});
}

function streamerGeometry(strands) {
	const position = [],
		flowUv = [],
		along = [],
		index = [];
	for (const strand of strands) {
		const first = position.length / 3;
		strand.forEach((p, i) => {
			const from = strand[max(0, i - 1)],
				to = strand[min(strand.length - 1, i + 1)];
			for (const edge of [-1, 1]) {
				position.push(p.x, p.y, p.z);
				along.push(to.x - from.x, to.y - from.y, to.z - from.z);
				flowUv.push(p.s, edge, p.half);
			}
			if (i > 0) index.push(first + i * 2 - 2, first + i * 2, first + i * 2 - 1, first + i * 2 - 1, first + i * 2, first + i * 2 + 1);
		});
	}
	return buildGeometry({position: [position, 3], flowUv: [flowUv, 3], along: [along, 3]}, index);
}

function roadStrands(road, {samples, length}) {
	const height = LAYERS[road.layer].ribbonY;
	return [[0, 0, 1.7], [-10, 4, .8], [9, -3.5, 1]].map(([offset, rise, half], strand) => samples.map((p, i) => {
		const s = (i / (samples.length - 1)) * length,
			sway = offset + sin(s / 31 + strand * 2.1) * 2.6,
			x = p.x - p.dz * sway,
			z = p.z + p.dx * sway,
			y = max(height + rise + sin(s / 23 + strand) * 1.8, groundAt(x, z) + 5);
		return {x, y, z, half, s};
	}));
}

function thermalStrands(thermal, foot) {
	const strands = [];
	for (let arm = 0; arm < 4; arm++) {
		const strand = [];
		for (let i = 0; i <= 90; i++) {
			const t = i / 90,
				angle = arm * (PI / 2) + t * 9,
				radius = thermal.radius * (.35 + .4 * t);
			strand.push({x: thermal.x + cos(angle) * radius, y: mix(foot, thermal.top + 8, t), z: thermal.z + sin(angle) * radius, half: thermal.hearth ? 1.5 : .5, s: t * 150});
		}
		strands.push(strand);
	}
	return strands;
}

/** Glowing air seen edge-soft, for light beams and hot columns; `fade` is GLSL over vUp (0 foot, 1 top). */
export function litAirMaterial(color, fade) {
	return airShader({
		uniforms: {strength: {value: 1}, color: {value: new THREE.Color(color)}},
		vertexShader: 'varying float vUp; varying float vFacing; void main() { vUp = uv.y; vec4 view = modelViewMatrix * vec4(position, 1.); vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz))); gl_Position = projectionMatrix * view; }',
		fragmentShader: `uniform float strength; uniform vec3 color; varying float vUp; varying float vFacing; void main() { gl_FragColor = vec4(color, pow(vFacing, 1.5) * ${fade} * strength); \n#include <colorspace_fragment>\n }`,
		blending: THREE.AdditiveBlending,
	});
}

function columnMesh(thermal, foot) {
	const height = thermal.top + 14 - foot,
		geometry = new THREE.CylinderGeometry(thermal.radius * .8, thermal.radius * .3, height, 24, 1, true),
		mesh = new THREE.Mesh(geometry, litAirMaterial('#ffa21f', '.5 * (1. - vUp)'));
	mesh.position.set(thermal.x, foot + height / 2, thermal.z);
	return mesh;
}

export function createPuffs(count, blending = THREE.NormalBlending) {
	const geometry = new THREE.BufferGeometry();
	for (const [name, width] of [['position', 3], ['tint', 4], ['size', 1]]) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * width), width));
	const material = airShader({
		uniforms: {scale: {value: 700}},
		vertexShader: 'attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint; void main() { vTint = tint; vec4 view = modelViewMatrix * vec4(position, 1.); gl_PointSize = min(300., size * scale / -view.z); gl_Position = projectionMatrix * view; }',
		fragmentShader: 'varying vec4 vTint; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = pow(max(.0, 1. - r), 1.7); gl_FragColor = vec4(vTint.rgb, vTint.a * a); \n#include <colorspace_fragment>\n }',
		blending,
	});
	const points = new THREE.Points(geometry, material);
	points.frustumCulled = false;
	points.renderOrder = blending === THREE.AdditiveBlending ? 7 : 4;
	const {position, tint, size} = geometry.attributes;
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

const CHIMNEYS = [[-104, 58, -96], [-62, 46, -118], [-118, 52, -112], [-205, 9, 132], [-47, 6, 160], [36, 57, -121]];
const PUFFS = 12;
const CIRCLING = 7;
/** Egrets in a V, riding a wind road from end to end: [road, height, head start]. */
const SKEINS = [[0, 24, .12], [1, 21, .3], [3, 52, .45], [4, 50, .6]];
const IN_SKEIN = 9;

function createEgrets() {
	const wing = buildGeometry({position: [[.6, 0, 0, -.5, 0, 0, 0, .5, 1.7, .6, 0, 0, 0, .5, -1.7, -.5, 0, 0, 1, 0, 0, -.9, 0, .14, -.9, 0, -.14], 3]}),
		count = CIRCLING * THERMALS.length + SKEINS.length * IN_SKEIN,
		flock = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({color: '#fff6e6', side: THREE.DoubleSide}), count);
	flock.frustumCulled = false;
	return flock;
}

export function createWindView() {
	const group = new THREE.Group();
	const roads = WIND_ROADS.flatMap(road => road.courses.map(course => {
		const material = ribbonMaterial(LAYERS[road.layer].color, course.length),
			mesh = new THREE.Mesh(streamerGeometry(roadStrands(road, course)), material);
		mesh.renderOrder = 5;
		group.add(mesh);
		return {road, course, material, drift: 0, strength: 0};
	}));
	const columns = THERMALS.map(thermal => {
		const foot = max(1, groundAt(thermal.x, thermal.z)) + (thermal.hearth ? 5 : 1),
			material = ribbonMaterial(thermal.hearth ? '#ffbe2e' : '#fff1cf', 150),
			spiral = new THREE.Mesh(streamerGeometry(thermalStrands(thermal, foot)), material),
			column = columnMesh(thermal, foot);
		column.material.uniforms.strength.value = 0;
		spiral.renderOrder = column.renderOrder = 6;
		group.add(spiral, column);
		return {thermal, material, column, strength: 0};
	});
	const smoke = createPuffs(CHIMNEYS.length * PUFFS),
		flock = createEgrets();
	group.add(smoke.points, flock);
	const smokeTint = new THREE.Color('#fff0dc');
	function update(dt, time, lit) {
		const ease = 1 - exp(-dt * 1.2);
		for (const view of roads) {
			const speed = roadSpeed(view.road, lit);
			view.drift += dt * Math.abs(speed) * 1.5;
			const target = courseOf(view.road, lit) !== view.course ? 0 : isFed(view.road, lit) ? 1 : speed < 0 ? .5 : .85;
			view.strength = mix(view.strength, target, ease);
			const {uniforms} = view.material;
			uniforms.side.value = Math.sign(speed);
			uniforms.drift.value = view.drift;
			uniforms.strength.value = view.strength;
		}
		for (const view of columns) {
			const burning = !view.thermal.hearth || lit[view.thermal.hearth];
			view.strength = mix(view.strength, burning ? (view.thermal.hearth ? 1 : .3) : 0, ease);
			view.material.uniforms.drift.value = time * 17;
			view.material.uniforms.strength.value = view.strength;
			view.column.material.uniforms.strength.value = view.thermal.hearth ? view.strength : view.strength * .25;
		}
		CHIMNEYS.forEach(([x, y, z], c) => {
			const wind = windAt(x, y + 14, z, lit);
			for (let i = 0; i < PUFFS; i++) {
				const age = (time * .09 + i / PUFFS + c * .13) % 1,
					seconds = age * 9,
					curl = sin(i * 2.4 + time * .7) * age * 1.6;
				smoke.set(c * PUFFS + i, x + wind.x * seconds * .5 + curl, y + seconds * 1.7, z + wind.z * seconds * .5 + curl, smokeTint, .5 * ramp(0, .1, age) * (1 - age), 2.2 + age * 8);
			}
		});
		smoke.commit();
		THERMALS.forEach((thermal, t) => {
			for (let i = 0; i < CIRCLING; i++) {
				const angle = time * (.32 + i * .012) + (i * PI * 2) / CIRCLING,
					radius = thermal.radius * (.7 + .4 * ((i * 7) % 5) / 5);
				poseCopy(flock, t * CIRCLING + i, {
					x: thermal.x + cos(angle) * radius, y: (thermal.hearth ? 72 : 34) + ((i * 11 + t * 5) % 34) + sin(time * .5 + i) * 2, z: thermal.z + sin(angle) * radius,
					sx: 1.2, sy: clamp(1 + sin(time * 5 + i * 1.9) * .9, .1, 2), sz: 1.2, turn: -angle - PI / 2, lean: .35,
				});
			}
		});
		SKEINS.forEach(([road, height, start], s) => {
			const {samples} = WIND_ROADS[road].courses[0],
				at = ((time * .012 + start) % 1) * (samples.length - 2),
				[from, to] = [samples[floor(at)], samples[floor(at) + 1]];
			for (let i = 0; i < IN_SKEIN; i++) {
				const [back, side] = [ceil(i / 2) * 3.4, ceil(i / 2) * (i % 2 ? 3 : -3)];
				poseCopy(flock, THERMALS.length * CIRCLING + s * IN_SKEIN + i, {
					x: mix(from.x, to.x, at % 1) - from.dx * back - from.dz * side, y: height + sin(time * .8 + i) * .7, z: mix(from.z, to.z, at % 1) - from.dz * back + from.dx * side,
					sx: 1.7, sy: 1.9 * sin(time * 6.5 + i * .9 + s), sz: 1.7, turn: -atan2(from.dz, from.dx),
				});
			}
		});
	}
	return {group, update};
}
