// The vehicle: a paper sky lantern big enough to ride. You change only its heat: you choose a height and the wind
// there chooses the way. It climbs CLIMB_ABOVE_LAUNCH over its last ground, so high ground opens the high wind.
import {AdditiveBlending, CircleGeometry, Color, Group, Mesh, PlaneGeometry, PointLight, ShaderMaterial, TorusGeometry, Vector3} from 'three';
import {bothSides, cone, cylinder, glowing, lambert, place, sweptSheet} from './model-workshop.js';
import {clamp, farFrom, groundAt, mix, PLACES, ramp, surfaceAt, TEA, TOWER, WORLD_HALF} from './world-terrain.js';
import {airShader, createPuffs, SKY_LIMIT, thermalLift, windAt} from './wind-layers-and-thermals.js';
import {createTravellerModel} from './on-foot-exploration.js';

const {PI, abs, cos, max, min, sin, sqrt} = Math;
const CLIMB_ABOVE_LAUNCH = 45;
const FIN_SPEED = 3.2;
const BURN_PER_SECOND = 4;
const NEUTRAL_HEAT = .5;
const LIFT_SPEED = 12;
const MOOR_HEIGHT = 5;

export function createFlight() {
	const {x, z} = PLACES.cove.pad;
	return {
		x, z, y: PLACES.cove.y, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(PLACES.cape.z - z, PLACES.cape.x - x), turn: 0,
		heat: .3, fuel: 100, burning: false, resting: true, ceiling: PLACES.cove.y + CLIMB_ABOVE_LAUNCH, rising: false,
		wind: {x: 0, z: 0}, moored: false, anchor: {x, y: PLACES.cove.y, z}, flame: 0,
	};
}

/** One fixed step of flight; `lit` says which hearths feed the wind. */
export function stepFlight(flight, input, lit, dt) {
	const f = flight;
	f.burning = Boolean(input.burn) && f.fuel > 0;
	if (f.burning) {
		f.fuel = max(0, f.fuel - BURN_PER_SECOND * dt);
		f.heat += .55 * dt;
	}
	if (input.vent) f.heat -= .8 * dt;
	f.heat = clamp(f.heat + (.25 - f.heat) * .26 * dt, 0, 1);
	f.flame += ((f.burning ? 1 : .28) - f.flame) * min(1, dt * 9);
	const turn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
	f.turn += (turn * .85 - f.turn) * min(1, dt * 2.4);
	f.yaw += f.turn * dt;
	// Rising air lifts the lantern and its ceiling together: what a thermal gives you, you keep until you land.
	const thermal = thermalLift(f.x, f.y, f.z, lit);
	f.rising = thermal > .5;
	if (f.rising) f.ceiling = max(f.ceiling, min(SKY_LIMIT, f.y + 26));
	const wanted = min((f.heat - NEUTRAL_HEAT) * LIFT_SPEED + thermal, (f.ceiling - f.y) * .5);
	f.vy += (wanted - f.vy) * min(1, dt * 1.5);
	f.wind = windAt(f.x, f.y + 4, f.z, lit);
	const trim = f.resting ? 0 : FIN_SPEED,
		grip = min(1, dt * (f.resting ? 4 : .6));
	f.vx += ((f.resting ? 0 : f.wind.x) + cos(f.yaw) * trim - f.vx) * grip;
	f.vz += ((f.resting ? 0 : f.wind.z) + sin(f.yaw) * trim - f.vz) * grip;
	const nx = clamp(f.x + f.vx * dt, -WORLD_HALF + 12, WORLD_HALF - 12),
		nz = clamp(f.z + f.vz * dt, -WORLD_HALF + 12, WORLD_HALF - 12),
		fromTower = farFrom(TOWER, nx, nz),
		wall = groundAt(nx, nz) > f.y + 1.6 || (fromTower < TOWER.outer + 2.5 && f.y < TOWER.gallery + 12) || (farFrom(TEA, nx, nz) < 13 && f.y < TEA.floor + 25);
	if (wall) {
		f.vx *= -.35;
		f.vz *= -.35;
	} else {
		f.x = nx;
		f.z = nz;
	}
	f.y += f.vy * dt;
	const floor = max(0, surfaceAt(f.x, f.z, f.y));
	f.resting = f.y <= floor + .02;
	if (f.resting) {
		f.y = floor;
		f.vy = max(0, f.vy);
		f.ceiling = min(SKY_LIMIT, floor + CLIMB_ABOVE_LAUNCH);
	}
	if (f.vy > .3) f.resting = false;
}

export function canMoor(flight) {
	const ground = surfaceAt(flight.x, flight.z, flight.y);
	return ground > .25 && flight.y - ground < MOOR_HEIGHT;
}

export function moorLantern(flight) {
	const ground = surfaceAt(flight.x, flight.z, flight.y);
	Object.assign(flight, {moored: true, burning: false, vx: 0, vy: 0, vz: 0, anchor: {x: flight.x, y: ground, z: flight.z}});
}

export function stepMooring(flight, lit, time, dt) {
	const {anchor} = flight;
	flight.wind = windAt(anchor.x, anchor.y + 12, anchor.z, lit);
	const ease = min(1, dt * 1.1);
	flight.x += (anchor.x + flight.wind.x * .28 + sin(time * .7) * .5 - flight.x) * ease;
	flight.z += (anchor.z + flight.wind.z * .28 + cos(time * .55) * .5 - flight.z) * ease;
	flight.y += (anchor.y + 3.2 + sin(time * .9) * .35 - flight.y) * ease;
	flight.flame += (.4 - flight.flame) * ease;
}

export function boardLantern(flight) {
	Object.assign(flight, {moored: false, heat: .5, resting: false, ceiling: min(SKY_LIMIT, flight.anchor.y + CLIMB_ABOVE_LAUNCH)});
}

const SPARKS = 26;

const paperEnvelope = () => sweptSheet(22, 48, (t, angle) => {
	const [c, s] = [cos(angle), sin(angle)],
		wide = (t < .72 ? mix(2.2, 4.5, sin((t / .72) * PI * .5)) : 4.5 * sqrt(max(0, 1 - ((t - .72) / .28) ** 2.6))) * (abs(c) ** 3 + abs(s) ** 3) ** (-1 / 3);
	return [c * wide, t * 10.5, s * wide, (angle * 2) / PI + .5, t];
});

const PAPER_VERTEX = 'varying vec2 vUv; varying vec3 vNormalW; varying vec3 vView; void main() { vUv = uv; vNormalW = normalize(mat3(modelMatrix) * normal); vec4 world = modelMatrix * vec4(position, 1.); vView = cameraPosition - world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }';
const PAPER_FRAGMENT = `
	uniform sampler2D paper;
	uniform float flame;
	uniform vec3 sunward;
	varying vec2 vUv;
	varying vec3 vNormalW, vView;
	void main() {
		vec3 ink = texture2D(paper, vUv).rgb;
		vec3 hot = vec3(1., .72, .2);
		vec3 warm = vec3(1., .2, .05);
		vec3 crown = vec3(.66, .05, .035);
		vec3 glow = mix(hot, warm, smoothstep(.0, .46, vUv.y));
		glow = mix(glow, crown, smoothstep(.42, 1., vUv.y));
		float sun = max(.0, dot(vNormalW, sunward));
		float facing = abs(dot(vNormalW, normalize(vView)));
		vec3 color = ink * glow * (.74 + .36 * flame) * (.72 + .34 * facing) + ink * vec3(.5, .22, .09) * sun;
		gl_FragColor = vec4(color, 1.);
		#include <colorspace_fragment>
	}`;

const flameMaterial = () => airShader({
	uniforms: {time: {value: 0}, power: {value: 1}},
	vertexShader: 'uniform float time; uniform float power; varying float vUp; varying float vCore; void main() { vUp = uv.y; vCore = abs(normalize(normalMatrix * normal).z); vec3 p = position; p.xz *= .35 + smoothstep(.0, .25, vUp); p.y *= power; p.x += sin(time * 17. + p.y * 3.) * .12 * vUp; p.z += cos(time * 13. + p.y * 4.) * .12 * vUp; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
	fragmentShader: 'varying float vUp; varying float vCore; void main() { float hot = smoothstep(.35, .95, vCore) * (1. - smoothstep(.2, .75, vUp)); gl_FragColor = vec4(mix(vec3(1., .1, .01), vec3(1., .68, .16), hot), 1. - vUp * .5); \n#include <colorspace_fragment>\n }',
});

export function createLanternModel(textures, sunward) {
	const group = new Group(),
		craft = new Group(),
		paper = new ShaderMaterial({uniforms: {paper: {value: textures.paper}, flame: {value: .3}, sunward: {value: sunward}}, vertexShader: PAPER_VERTEX, fragmentShader: PAPER_FRAGMENT, ...bothSides}),
		envelope = new Mesh(paperEnvelope(), paper);
	envelope.position.y = 4.9;
	craft.add(envelope);
	const add = (geometry, material, x, y, z) => place(craft, geometry, material, x, y, z),
		bamboo = lambert('#d9a552'),
		ring = (radius, wide) => new TorusGeometry(radius, wide, 6, 24).rotateX(PI / 2);
	add(cylinder(1.75, 1.35, 1.35, 16, 1, true), lambert('#ffffff', {map: textures.weave, ...bothSides}), 0, .68, 0);
	add(cylinder(1.4, 1.4, .1, 16), bamboo, 0, .1, 0);
	add(ring(1.75, .12), bamboo, 0, 1.36, 0);
	add(ring(2.35, .11), bamboo, 0, 4.95, 0);
	add(cylinder(.72, .42, .5, 9), lambert('#5b3a2c'), 0, 3.25, 0);
	const tails = [0, 1, 2, 3].map(i => {
		const angle = PI / 4 + (i * PI) / 2,
			[c, s] = [cos(angle), sin(angle)];
		add(cylinder(.06, .06, 3.7, 5), bamboo, c * 2, 3.15, s * 2).rotation.set(s * .17, 0, -c * .17);
		return add(new PlaneGeometry(.45, 2.2).translate(0, -1.1, 0), glowing(i % 2 ? '#ffd277' : '#e8402a', bothSides), c * 2.4, 5, s * 2.4);
	});
	const flame = add(cone(.62, 2, 12, 10, true).translate(0, 1, 0), flameMaterial(), 0, 3.4, 0),
		light = new PointLight('#ff9a3c', 260, 46, 1.8);
	light.position.y = 3.8;
	const passenger = createTravellerModel();
	passenger.group.scale.setScalar(1.35);
	passenger.group.position.set(.5, .12, 0);
	const sparks = createPuffs(SPARKS, AdditiveBlending),
		[bowlGlow, sparkTint] = [new Color('#ff8a2e'), new Color('#ffc861')];
	craft.add(light, passenger.group, sparks.points);
	const line = new Mesh(cylinder(.07, .07, 1, 6).translate(0, .5, 0), glowing('#ffd98a')),
		stake = new Mesh(cone(.35, 1, 6), glowing('#ff9d45')),
		shade = new Mesh(new CircleGeometry(3.4, 24).rotateX(-PI / 2), glowing('#1c2238', {transparent: true, opacity: .34, depthWrite: false}));
	group.add(craft, line, stake, shade);
	const up = new Vector3(0, 1, 0),
		rope = new Vector3();
	function update(flight, time, aboard) {
		craft.position.set(flight.x, flight.y, flight.z);
		const push = flight.moored ? .25 : 1;
		craft.rotation.set(sin(time * .8) * .02 + (flight.wind.z - flight.vz) * .012 * push, -flight.yaw, sin(time * .65) * .02 - flight.turn * .05, 'YXZ');
		const flicker = .9 + sin(time * 23) * .05 + sin(time * 37) * .05;
		paper.uniforms.flame.value = flight.flame * flicker;
		flame.material.uniforms.time.value = time;
		flame.material.uniforms.power.value = (.45 + flight.flame * .85) * flicker;
		light.intensity = (110 + 260 * flight.flame) * flicker;
		sparks.set(0, 0, 4.4, 0, bowlGlow, (.1 + .35 * flight.flame) * flicker, 6);
		for (let i = 1; i < SPARKS; i++) {
			const age = (time * (.2 + (i % 5) * .03) + i * .618) % 1,
				angle = i * 2.4 + age * 2.2,
				wide = 1 + 4.6 * sqrt(age);
			sparks.set(i, cos(angle) * wide, 3.6 + age * 9, sin(angle) * wide, sparkTint, (1 - age * age) * (.7 + .3 * flight.flame), .75 + (i % 3) * .25);
		}
		sparks.commit();
		passenger.group.visible = aboard;
		passenger.pose(0, time, true);
		for (const tail of tails) tail.rotation.set(sin(time * 2.2 + tail.position.x) * .25, 0, cos(time * 1.9 + tail.position.z) * .22);
		line.visible = stake.visible = flight.moored;
		if (flight.moored) {
			const {x, y, z} = flight.anchor;
			stake.position.set(x, y + .4, z);
			line.position.copy(stake.position);
			rope.set(flight.x - x, flight.y - y, flight.z - z);
			line.scale.y = rope.length();
			line.quaternion.setFromUnitVectors(up, rope.normalize());
		}
		const ground = max(0, surfaceAt(flight.x, flight.z, flight.y));
		shade.position.set(flight.x, ground + .12, flight.z);
		shade.scale.setScalar(1 + (flight.y - ground) * .02);
		shade.material.opacity = .36 * (1 - ramp(8, 70, flight.y - ground));
	}
	return {group, update};
}
