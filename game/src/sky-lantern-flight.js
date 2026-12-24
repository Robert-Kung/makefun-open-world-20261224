// The vehicle: a paper sky lantern big enough to ride. You only ever change its heat, so you choose a height
// and the wind there chooses the way; the fins trim your heading by a few metres a second, never against a gale.
// It climbs CLIMB_ABOVE_LAUNCH over the ground it last left, so high ground (or rising air) opens the high wind.
import * as THREE from 'three';
import { buildGeometry, clamp, getSurfaceHeight, getTerrainHeight, mix, PLACES, smoothstep, TOWER, WORLD_HALF } from './world-terrain.js';
import { createPuffs, SKY_LIMIT, thermalLift, windAt } from './wind-layers-and-thermals.js';
import { createTravellerModel } from './on-foot-exploration.js';

export const CLIMB_ABOVE_LAUNCH = 45;
export const FIN_SPEED = 3.2;
const BURN_PER_SECOND = 4;
const NEUTRAL_HEAT = 0.5;
const LIFT_SPEED = 12;
export const MOOR_HEIGHT = 5;

export function createFlight() {
	const { x, z } = PLACES.cove.pad;
	return {
		x, z, y: PLACES.cove.y, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(PLACES.cape.z - z, PLACES.cape.x - x), turn: 0,
		heat: 0.3, fuel: 100, burning: false, resting: true, ceiling: PLACES.cove.y + CLIMB_ABOVE_LAUNCH, rising: false,
		wind: { x: 0, z: 0 }, moored: false, anchor: { x, y: PLACES.cove.y, z }, flame: 0,
	};
}

/** One fixed step of flight. `input` is { burn, vent, left, right }; `lit` says which hearths feed the wind. */
export function stepFlight(flight, input, lit, dt) {
	const f = flight;
	f.burning = Boolean(input.burn) && f.fuel > 0;
	if (f.burning) {
		f.fuel = Math.max(0, f.fuel - BURN_PER_SECOND * dt);
		f.heat += 0.55 * dt;
	}
	if (input.vent) f.heat -= 0.8 * dt;
	f.heat = clamp(f.heat + (0.25 - f.heat) * 0.26 * dt, 0, 1);
	f.flame += ((f.burning ? 1 : 0.28) - f.flame) * Math.min(1, dt * 9);

	const turn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
	f.turn += (turn * 0.85 - f.turn) * Math.min(1, dt * 2.4);
	f.yaw += f.turn * dt;

	// Rising air lifts the lantern and its ceiling together: what a thermal gives you, you keep until you land.
	const thermal = thermalLift(f.x, f.y, f.z, lit);
	f.rising = thermal > 0.5;
	if (f.rising) f.ceiling = Math.max(f.ceiling, Math.min(SKY_LIMIT, f.y + 26));
	const wanted = Math.min((f.heat - NEUTRAL_HEAT) * LIFT_SPEED + thermal, (f.ceiling - f.y) * 0.5);
	f.vy += (wanted - f.vy) * Math.min(1, dt * 1.5);

	f.wind = windAt(f.x, f.y + 4, f.z, lit);
	const trim = f.resting ? 0 : FIN_SPEED;
	const grip = Math.min(1, dt * (f.resting ? 4 : 0.6));
	f.vx += ((f.resting ? 0 : f.wind.x) + Math.cos(f.yaw) * trim - f.vx) * grip;
	f.vz += ((f.resting ? 0 : f.wind.z) + Math.sin(f.yaw) * trim - f.vz) * grip;

	const nx = clamp(f.x + f.vx * dt, -WORLD_HALF + 12, WORLD_HALF - 12);
	const nz = clamp(f.z + f.vz * dt, -WORLD_HALF + 12, WORLD_HALF - 12);
	const fromTower = Math.hypot(nx - TOWER.x, nz - TOWER.z);
	const wall = getTerrainHeight(nx, nz) > f.y + 1.6 || (fromTower < TOWER.outer + 2.5 && f.y < TOWER.gallery + 12);
	if (wall) {
		f.vx *= -0.35;
		f.vz *= -0.35;
	} else {
		f.x = nx;
		f.z = nz;
	}
	f.y += f.vy * dt;
	const floor = Math.max(0, getSurfaceHeight(f.x, f.z, f.y));
	f.resting = f.y <= floor + 0.02;
	if (f.resting) {
		f.y = floor;
		f.vy = Math.max(0, f.vy);
		f.ceiling = Math.min(SKY_LIMIT, floor + CLIMB_ABOVE_LAUNCH);
	}
	if (f.vy > 0.3) f.resting = false;
}

export function canMoor(flight) {
	const ground = getSurfaceHeight(flight.x, flight.z, flight.y);
	return ground > 0.25 && flight.y - ground < MOOR_HEIGHT;
}

export function moorLantern(flight) {
	const ground = getSurfaceHeight(flight.x, flight.z, flight.y);
	Object.assign(flight, { moored: true, burning: false, vx: 0, vy: 0, vz: 0, anchor: { x: flight.x, y: ground, z: flight.z } });
}

export function stepMooring(flight, lit, time, dt) {
	const { anchor } = flight;
	flight.wind = windAt(anchor.x, anchor.y + 12, anchor.z, lit);
	const ease = Math.min(1, dt * 1.1);
	flight.x += (anchor.x + flight.wind.x * 0.28 + Math.sin(time * 0.7) * 0.5 - flight.x) * ease;
	flight.z += (anchor.z + flight.wind.z * 0.28 + Math.cos(time * 0.55) * 0.5 - flight.z) * ease;
	flight.y += (anchor.y + 3.2 + Math.sin(time * 0.9) * 0.35 - flight.y) * ease;
	flight.flame += (0.4 - flight.flame) * ease;
}

export function boardLantern(flight) {
	Object.assign(flight, { moored: false, heat: 0.5, resting: false, ceiling: Math.min(SKY_LIMIT, flight.anchor.y + CLIMB_ABOVE_LAUNCH) });
}

const PAPER_HEIGHT = 10.5;
const SPARKS = 26;

function paperGeometry() {
	const rings = 22;
	const around = 48;
	const position = [];
	const uv = [];
	const index = [];
	for (let r = 0; r <= rings; r += 1) {
		const v = r / rings;
		const width = v < 0.72 ? mix(2.2, 4.5, Math.sin((v / 0.72) * Math.PI * 0.5)) : 4.5 * Math.sqrt(Math.max(0, 1 - ((v - 0.72) / 0.28) ** 2.6));
		for (let a = 0; a <= around; a += 1) {
			const angle = (a / around) * Math.PI * 2;
			const c = Math.cos(angle);
			const s = Math.sin(angle);
			const square = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3);
			position.push(c * width * square, v * PAPER_HEIGHT, s * width * square);
			uv.push((a / around) * 4 + 0.5, v);
			if (r && a) {
				const i = r * (around + 1) + a;
				index.push(i, i - 1, i - around - 2, i, i - around - 2, i - around - 1);
			}
		}
	}
	return buildGeometry({ position: [position, 3], uv: [uv, 2] }, index);
}

const PAPER_VERTEX = 'varying vec2 vUv; varying vec3 vNormalW; varying vec3 vView; void main() { vUv = uv; vNormalW = normalize(mat3(modelMatrix) * normal); vec4 world = modelMatrix * vec4(position, 1.0); vView = cameraPosition - world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }';
const PAPER_FRAGMENT = `
	uniform sampler2D paper;
	uniform float flame;
	uniform vec3 sunward;
	varying vec2 vUv;
	varying vec3 vNormalW;
	varying vec3 vView;
	void main() {
		vec3 ink = texture2D(paper, vUv).rgb;
		vec3 hot = vec3(1.0, 0.72, 0.2);
		vec3 warm = vec3(1.0, 0.2, 0.05);
		vec3 crown = vec3(0.66, 0.05, 0.035);
		vec3 glow = mix(hot, warm, smoothstep(0.0, 0.46, vUv.y));
		glow = mix(glow, crown, smoothstep(0.42, 1.0, vUv.y));
		float sun = max(0.0, dot(vNormalW, sunward));
		float facing = abs(dot(vNormalW, normalize(vView)));
		vec3 color = ink * glow * (0.74 + 0.36 * flame) * (0.72 + 0.34 * facing) + ink * vec3(0.5, 0.22, 0.09) * sun;
		gl_FragColor = vec4(color, 1.0);
		#include <colorspace_fragment>
	}`;

function flameMesh() {
	const material = new THREE.ShaderMaterial({
		uniforms: { time: { value: 0 }, power: { value: 1 } },
		vertexShader: 'uniform float time; uniform float power; varying float vUp; varying float vCore; void main() { vUp = uv.y; vCore = abs(normalize(normalMatrix * normal).z); vec3 p = position; p.xz *= 0.35 + smoothstep(0.0, 0.25, vUp); p.y *= power; p.x += sin(time * 17.0 + p.y * 3.0) * 0.12 * vUp; p.z += cos(time * 13.0 + p.y * 4.0) * 0.12 * vUp; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
		fragmentShader: 'varying float vUp; varying float vCore; void main() { float hot = smoothstep(0.35, 0.95, vCore) * (1.0 - smoothstep(0.2, 0.75, vUp)); gl_FragColor = vec4(mix(vec3(1.0, 0.1, 0.01), vec3(1.0, 0.68, 0.16), hot), 1.0 - vUp * 0.5); \n#include <colorspace_fragment>\n }',
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
	});
	const geometry = new THREE.ConeGeometry(0.62, 2, 12, 10, true).translate(0, 1, 0);
	const mesh = new THREE.Mesh(geometry, material);
	mesh.position.y = 3.4;
	return mesh;
}

export function createLanternModel(textures, sunward) {
	const group = new THREE.Group();
	const craft = new THREE.Group();
	const paper = new THREE.ShaderMaterial({ uniforms: { paper: { value: textures.paper }, flame: { value: 0.3 }, sunward: { value: sunward } }, vertexShader: PAPER_VERTEX, fragmentShader: PAPER_FRAGMENT, side: THREE.DoubleSide });
	const envelope = new THREE.Mesh(paperGeometry(), paper);
	envelope.position.y = 4.9;
	const bamboo = new THREE.MeshLambertMaterial({ color: '#d9a552' });
	const wicker = new THREE.MeshLambertMaterial({ map: textures.weave, side: THREE.DoubleSide });
	const basket = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.35, 1.35, 16, 1, true).translate(0, 0.68, 0), wicker);
	const deck = new THREE.Mesh(new THREE.CircleGeometry(1.4, 16).rotateX(-Math.PI / 2).translate(0, 0.12, 0), bamboo);
	const rim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.12, 6, 20).rotateX(Math.PI / 2).translate(0, 1.36, 0), bamboo);
	const mouth = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.11, 6, 24).rotateX(Math.PI / 2).translate(0, 4.95, 0), bamboo);
	const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.42, 0.5, 9).translate(0, 3.25, 0), new THREE.MeshLambertMaterial({ color: '#5b3a2c' }));
	craft.add(envelope, basket, deck, rim, mouth, brazier);
	for (let i = 0; i < 4; i += 1) {
		const angle = Math.PI / 4 + (i * Math.PI) / 2;
		const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.7, 5), bamboo);
		stay.position.set(Math.cos(angle) * 2, 3.15, Math.sin(angle) * 2);
		stay.rotation.set(Math.sin(angle) * 0.17, 0, -Math.cos(angle) * 0.17);
		const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 2.2).translate(0, -1.1, 0), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffd277' : '#e8402a', side: THREE.DoubleSide }));
		tail.position.set(Math.cos(angle) * 2.4, 5, Math.sin(angle) * 2.4);
		tail.name = 'tail';
		craft.add(stay, tail);
	}
	const flame = flameMesh();
	const light = new THREE.PointLight('#ff9a3c', 260, 46, 1.8);
	light.position.y = 3.8;
	const passenger = createTravellerModel();
	passenger.group.scale.setScalar(1.35);
	passenger.group.position.set(0.5, 0.12, 0);
	// Slot 0 is the glow of the fire bowl, the rest are sparks that curl up past the paper.
	const sparks = createPuffs(SPARKS, THREE.AdditiveBlending);
	sparks.points.renderOrder = 7;
	const [bowlGlow, sparkTint] = [new THREE.Color('#ff8a2e'), new THREE.Color('#ffc861')];
	craft.add(flame, light, passenger.group, sparks.points);

	const line = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
	const stake = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1, 6), new THREE.MeshBasicMaterial({ color: '#ff9d45' }));
	const shade = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1c2238', transparent: true, opacity: 0.34, depthWrite: false }));
	group.add(craft, line, stake, shade);
	const up = new THREE.Vector3(0, 1, 0);
	const rope = new THREE.Vector3();

	function update(flight, time, aboard) {
		craft.position.set(flight.x, flight.y, flight.z);
		const push = flight.moored ? 0.25 : 1;
		craft.rotation.set(Math.sin(time * 0.8) * 0.02 + (flight.wind.z - flight.vz) * 0.012 * push, -flight.yaw, Math.sin(time * 0.65) * 0.02 - flight.turn * 0.05, 'YXZ');
		const flicker = 0.9 + Math.sin(time * 23) * 0.05 + Math.sin(time * 37) * 0.05;
		paper.uniforms.flame.value = flight.flame * flicker;
		flame.material.uniforms.time.value = time;
		flame.material.uniforms.power.value = (0.45 + flight.flame * 0.85) * flicker;
		light.intensity = (110 + 260 * flight.flame) * flicker;
		sparks.set(0, 0, 4.4, 0, bowlGlow, (0.1 + 0.35 * flight.flame) * flicker, 6);
		for (let i = 1; i < SPARKS; i += 1) {
			const age = (time * (0.2 + (i % 5) * 0.03) + i * 0.618) % 1;
			const angle = i * 2.4 + age * 2.2;
			const wide = 1 + 4.6 * Math.sqrt(age);
			sparks.set(i, Math.cos(angle) * wide, 3.6 + age * 9, Math.sin(angle) * wide, sparkTint, (1 - age * age) * (0.7 + 0.3 * flight.flame), 0.75 + (i % 3) * 0.25);
		}
		sparks.commit();
		passenger.group.visible = aboard;
		passenger.pose(0, time, true);
		for (const part of craft.children) if (part.name === 'tail') part.rotation.set(Math.sin(time * 2.2 + part.position.x) * 0.25, 0, Math.cos(time * 1.9 + part.position.z) * 0.22);
		line.visible = stake.visible = flight.moored;
		if (flight.moored) {
			stake.position.set(flight.anchor.x, flight.anchor.y + 0.4, flight.anchor.z);
			line.position.copy(stake.position);
			rope.set(flight.x - flight.anchor.x, flight.y - flight.anchor.y, flight.z - flight.anchor.z);
			line.scale.y = rope.length();
			line.quaternion.setFromUnitVectors(up, rope.normalize());
		}
		const ground = Math.max(0, getSurfaceHeight(flight.x, flight.z, flight.y));
		shade.position.set(flight.x, ground + 0.12, flight.z);
		shade.scale.setScalar(1 + (flight.y - ground) * 0.02);
		shade.material.opacity = 0.36 * (1 - smoothstep(8, 70, flight.y - ground));
	}
	return { group, update };
}
