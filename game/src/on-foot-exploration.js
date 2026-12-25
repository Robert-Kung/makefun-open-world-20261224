// The courier on foot, with weight in the start and stop: beaches, lantern stairs, viaduct, lighthouse spiral.
// Steep ground and deep water turn you back. Also the body: straw hat, vermilion cape, ember on its pole.
import * as THREE from 'three';
import {bothSides, box, cone, cylinder, glowing, lambert, place, sphere} from './model-workshop.js';
import {clamp, farFrom, groundAt, surfaceAt, turnBetween, WORLD_HALF} from './world-terrain.js';
import {pushOutOfWalls} from './coastal-landmarks.js';

const {PI, abs, atan2, hypot, min} = Math;
const RUN_SPEED = 8;
const JUMP_SPEED = 7.4;
const GRAVITY = 21;
const STEEPEST_CLIMB = 1.35;
const DEEPEST_WADE = -.7;

export function createWalker() {
	return {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: 0, grounded: true, stride: 0};
}

export function standAt(walker, x, z, y = 1e9) {
	Object.assign(walker, {x, z, y: surfaceAt(x, z, y), vx: 0, vy: 0, vz: 0, grounded: true});
}

/** `input.look` is the camera's heading, so forward is "into view". */
export function stepWalker(walker, input, dt) {
	const w = walker,
		ahead = (input.forward ? 1 : 0) - (input.back ? 1 : 0),
		aside = (input.right ? 1 : 0) - (input.left ? 1 : 0),
		push = hypot(ahead, aside) || 1,
		cos = Math.cos(input.look),
		sin = Math.sin(input.look),
		wantX = ((cos * ahead - sin * aside) / push) * RUN_SPEED,
		wantZ = ((sin * ahead + cos * aside) / push) * RUN_SPEED,
		moving = ahead !== 0 || aside !== 0,
		grip = min(1, dt * (w.grounded ? (moving ? 7 : 11) : 1.6));
	w.vx += ((moving ? wantX : 0) - w.vx) * grip;
	w.vz += ((moving ? wantZ : 0) - w.vz) * grip;
	if (moving) w.facing += turnBetween(w.facing, atan2(wantZ, wantX)) * min(1, dt * 11);
	if (input.jump && w.grounded) {
		w.vy = JUMP_SPEED;
		w.grounded = false;
	}
	const stepX = w.vx * dt,
		stepZ = w.vz * dt;
	if (canStep(w, w.x + stepX, w.z + stepZ)) {
		w.x += stepX;
		w.z += stepZ;
	} else if (canStep(w, w.x + stepX, w.z)) w.x += stepX;
	else if (canStep(w, w.x, w.z + stepZ)) w.z += stepZ;
	pushOutOfWalls(w);
	const floor = surfaceAt(w.x, w.z, w.y);
	if (w.grounded && w.y - floor < .7) w.y += (floor - w.y) * min(1, dt * 18);
	else {
		w.grounded = false;
		w.vy -= GRAVITY * dt;
		w.y += w.vy * dt;
		if (w.y <= floor && w.vy <= 0) Object.assign(w, {y: floor, vy: 0, grounded: true});
	}
	w.stride += hypot(w.vx, w.vz) * dt * 1.25;
}

function canStep(w, x, z) {
	if (abs(x) > WORLD_HALF - 5 || abs(z) > WORLD_HALF - 5) return false;
	const surface = surfaceAt(x, z, w.y);
	if (surface < DEEPEST_WADE && surface <= surfaceAt(w.x, w.z, w.y)) return false;
	const ground = groundAt(x, z);
	if (surface > ground + .01) return true;
	const run = farFrom(w, x, z) || 1e-6;
	return ground - w.y < .12 || (ground - w.y) / run < STEEPEST_CLIMB || ground - groundAt(w.x, w.z) < STEEPEST_CLIMB * run;
}

export function createTravellerModel() {
	const group = new THREE.Group(),
		body = new THREE.Group(),
		add = (parent, geometry, color, x, y, z) => place(parent, geometry, color.isMaterial ? color : lambert(color, bothSides), x, y, z);
	group.add(body);
	add(body, cylinder(.2, .33, .75, 9), '#2f4a63', 0, 1.02, 0);
	add(body, sphere(.2, 12, 9), '#e9b48a', .03, 1.6, 0);
	add(body, sphere(.205, 10, 8, 0, PI * 2, 0, PI * .55), '#2b2430', -.02, 1.62, 0);
	add(body, cone(.58, .34, 18), '#efc878', 0, 1.88, 0);
	add(body, cylinder(.3, .33, .05, 16), '#b5402c', 0, 1.83, 0);
	add(body, new THREE.TorusGeometry(.2, .05, 6, 12).rotateX(PI / 2), '#ffcf6b', 0, 1.4, 0);
	const limbs = (spread, parent, y, ...parts) => [-spread, spread].map(z => {
		const limb = new THREE.Group();
		limb.position.set(0, y, z);
		for (const part of parts) add(limb, ...part);
		parent.add(limb);
		return limb;
	});
	const cape = add(body, cylinder(.21, .62, 1.02, 14, 4, true, PI * .82, PI * 1.36).translate(0, -.5, 0), '#e2341f', .02, 1.42, 0),
		satchel = add(body, box(.3, .24, .14), '#a06a3c', .05, .84, .33);
	satchel.rotation.y = .2;
	const legs = limbs(.13, group, .7, [cylinder(.1, .09, .6, 7), '#e8d7b4', 0, -.3, 0], [box(.28, .12, .15), '#5a3626', .05, -.64, 0]),
		arms = limbs(.28, body, 1.32, [cylinder(.075, .07, .55, 7), '#35566f', 0, -.26, 0], [sphere(.08, 8, 6), '#e9b48a', 0, -.55, 0]),
		pole = add(body, cylinder(.028, .028, 2, 6), '#8a5a35', .2, 1.52, .34);
	pole.rotation.z = -1.05;
	const ember = new THREE.Group();
	ember.position.set(1.06, 1.68, .34);
	add(ember, cylinder(.13, .1, .32, 6), glowing('#ffc04d'), 0, 0, 0);
	add(ember, cone(.2, .14, 6), '#b5402c', 0, .23, 0);
	body.add(ember);
	function pose(run, phase, riding = false) {
		const swing = Math.sin(phase * 2) * .85 * run;
		legs[0].rotation.z = swing;
		legs[1].rotation.z = -swing;
		arms[0].rotation.z = -swing * .8 + (riding ? 1.9 : .1);
		arms[1].rotation.z = .9 + swing * .15;
		body.position.y = abs(Math.cos(phase * 2)) * .07 * run;
		body.rotation.z = -.16 * run;
		cape.rotation.z = -.1 - .42 * run - Math.sin(phase * 3) * .05;
		ember.rotation.z = Math.sin(phase * 1.7) * .12;
	}
	return {group, pose};
}

export function createWalkerView() {
	const model = createTravellerModel();
	model.group.scale.setScalar(1.25);
	const light = new THREE.PointLight('#ffb454', 40, 17, 1.7);
	light.position.set(1.05, 1.9, .34);
	model.group.add(light);
	function update(walker, time, visible, ember) {
		model.group.visible = visible;
		if (!visible) return;
		const speed = hypot(walker.vx, walker.vz);
		model.group.position.set(walker.x, walker.y, walker.z);
		model.group.rotation.y = -walker.facing;
		model.pose(clamp(speed / RUN_SPEED, 0, 1), speed > .4 ? walker.stride : time * .6);
		light.intensity = 6 + 16 * (ember / 100);
	}
	return {group: model.group, update};
}
