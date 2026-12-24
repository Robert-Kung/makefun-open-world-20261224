// The courier on foot: running, jumping, climbing the lantern stairs, the viaduct deck and the lighthouse
// spiral, with weight in the start and stop. Steep ground and deep water turn you back; stairs never do.
// Also the traveller's body: straw hat, vermilion cape and the ember on its pole.
import * as THREE from 'three';
import { clamp, getSurfaceHeight, getTerrainHeight, WORLD_HALF } from './world-terrain.js';
import { pushOutOfWalls } from './coastal-landmarks.js';

const RUN_SPEED = 8;
const JUMP_SPEED = 7.4;
const GRAVITY = 21;
const STEEPEST_CLIMB = 1.35;
const DEEPEST_WADE = -0.7;

export function createWalker() {
	return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: 0, grounded: true, stride: 0 };
}

export function standAt(walker, x, z, y = 1e9) {
	Object.assign(walker, { x, z, y: getSurfaceHeight(x, z, y), vx: 0, vy: 0, vz: 0, grounded: true });
}

/** `input` is { forward, back, left, right, jump, look }: look is the camera's heading, so forward is "into view". */
export function stepWalker(walker, input, dt) {
	const w = walker;
	const ahead = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
	const aside = (input.right ? 1 : 0) - (input.left ? 1 : 0);
	const push = Math.hypot(ahead, aside) || 1;
	const cos = Math.cos(input.look);
	const sin = Math.sin(input.look);
	const wantX = ((cos * ahead - sin * aside) / push) * RUN_SPEED;
	const wantZ = ((sin * ahead + cos * aside) / push) * RUN_SPEED;
	const moving = ahead !== 0 || aside !== 0;
	const grip = Math.min(1, dt * (w.grounded ? (moving ? 7 : 11) : 1.6));
	w.vx += ((moving ? wantX : 0) - w.vx) * grip;
	w.vz += ((moving ? wantZ : 0) - w.vz) * grip;
	if (moving) {
		const turn = Math.atan2(Math.sin(Math.atan2(wantZ, wantX) - w.facing), Math.cos(Math.atan2(wantZ, wantX) - w.facing));
		w.facing += turn * Math.min(1, dt * 11);
	}
	if (input.jump && w.grounded) {
		w.vy = JUMP_SPEED;
		w.grounded = false;
	}

	const stepX = w.vx * dt;
	const stepZ = w.vz * dt;
	if (canStep(w, w.x + stepX, w.z + stepZ)) {
		w.x += stepX;
		w.z += stepZ;
	} else if (canStep(w, w.x + stepX, w.z)) w.x += stepX;
	else if (canStep(w, w.x, w.z + stepZ)) w.z += stepZ;
	pushOutOfWalls(w);

	const floor = getSurfaceHeight(w.x, w.z, w.y);
	if (w.grounded && w.y - floor < 0.7) w.y += (floor - w.y) * Math.min(1, dt * 18);
	else {
		w.grounded = false;
		w.vy -= GRAVITY * dt;
		w.y += w.vy * dt;
		if (w.y <= floor && w.vy <= 0) Object.assign(w, { y: floor, vy: 0, grounded: true });
	}
	w.stride += Math.hypot(w.vx, w.vz) * dt * 1.25;
}

function canStep(w, x, z) {
	if (Math.abs(x) > WORLD_HALF - 5 || Math.abs(z) > WORLD_HALF - 5) return false;
	const surface = getSurfaceHeight(x, z, w.y);
	if (surface < DEEPEST_WADE && surface <= getSurfaceHeight(w.x, w.z, w.y)) return false;
	const ground = getTerrainHeight(x, z);
	if (surface > ground + 0.01) return true;
	const run = Math.hypot(x - w.x, z - w.z) || 1e-6;
	return ground - w.y < 0.12 || (ground - w.y) / run < STEEPEST_CLIMB || ground - getTerrainHeight(w.x, w.z) < STEEPEST_CLIMB * run;
}

export function createTravellerModel() {
	const group = new THREE.Group();
	const paint = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
	const add = (parent, geometry, color, x, y, z) => {
		const mesh = new THREE.Mesh(geometry, color.isMaterial ? color : paint(color));
		mesh.position.set(x, y, z);
		mesh.castShadow = true;
		parent.add(mesh);
		return mesh;
	};
	const body = new THREE.Group();
	group.add(body);
	add(body, new THREE.CylinderGeometry(0.2, 0.33, 0.75, 9), '#2f4a63', 0, 1.02, 0);
	add(body, new THREE.SphereGeometry(0.2, 12, 9), '#e9b48a', 0.03, 1.6, 0);
	add(body, new THREE.SphereGeometry(0.205, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), '#2b2430', -0.02, 1.62, 0);
	add(body, new THREE.ConeGeometry(0.58, 0.34, 18), '#efc878', 0, 1.88, 0);
	add(body, new THREE.CylinderGeometry(0.3, 0.33, 0.05, 16), '#b5402c', 0, 1.83, 0);
	add(body, new THREE.TorusGeometry(0.2, 0.05, 6, 12).rotateX(Math.PI / 2), '#ffcf6b', 0, 1.4, 0);
	const cape = add(body, new THREE.CylinderGeometry(0.21, 0.62, 1.02, 14, 4, true, Math.PI * 0.82, Math.PI * 1.36).translate(0, -0.5, 0), '#e2341f', 0.02, 1.42, 0);
	const satchel = add(body, new THREE.BoxGeometry(0.3, 0.24, 0.14), '#a06a3c', 0.05, 0.84, 0.33);
	satchel.rotation.y = 0.2;
	const legs = [-0.13, 0.13].map((z) => {
		const leg = new THREE.Group();
		leg.position.set(0, 0.7, z);
		add(leg, new THREE.CylinderGeometry(0.1, 0.09, 0.6, 7), '#e8d7b4', 0, -0.3, 0);
		add(leg, new THREE.BoxGeometry(0.28, 0.12, 0.15), '#5a3626', 0.05, -0.64, 0);
		group.add(leg);
		return leg;
	});
	const arms = [-0.28, 0.28].map((z) => {
		const arm = new THREE.Group();
		arm.position.set(0, 1.32, z);
		add(arm, new THREE.CylinderGeometry(0.075, 0.07, 0.55, 7), '#35566f', 0, -0.26, 0);
		add(arm, new THREE.SphereGeometry(0.08, 8, 6), '#e9b48a', 0, -0.55, 0);
		body.add(arm);
		return arm;
	});
	const pole = add(body, new THREE.CylinderGeometry(0.028, 0.028, 2, 6), '#8a5a35', 0.2, 1.52, 0.34);
	pole.rotation.z = -1.05;
	const ember = new THREE.Group();
	ember.position.set(1.06, 1.68, 0.34);
	add(ember, new THREE.CylinderGeometry(0.13, 0.1, 0.32, 6), new THREE.MeshBasicMaterial({ color: '#ffc04d' }), 0, 0, 0);
	add(ember, new THREE.ConeGeometry(0.2, 0.14, 6), '#b5402c', 0, 0.23, 0);
	body.add(ember);

	function pose(run, phase, riding = false) {
		const swing = Math.sin(phase * 2) * 0.85 * run;
		legs[0].rotation.z = swing;
		legs[1].rotation.z = -swing;
		arms[0].rotation.z = -swing * 0.8 + (riding ? 1.9 : 0.1);
		arms[1].rotation.z = 0.9 + swing * 0.15;
		body.position.y = Math.abs(Math.cos(phase * 2)) * 0.07 * run;
		body.rotation.z = -0.16 * run;
		cape.rotation.z = -0.1 - 0.42 * run - Math.sin(phase * 3) * 0.05;
		ember.rotation.z = Math.sin(phase * 1.7) * 0.12;
	}
	return { group, pose, ember };
}

export function createWalkerView() {
	const model = createTravellerModel();
	model.group.scale.setScalar(1.25);
	const light = new THREE.PointLight('#ffb454', 40, 17, 1.7);
	light.position.set(1.05, 1.9, 0.34);
	model.group.add(light);
	function update(walker, time, visible, ember) {
		model.group.visible = visible;
		if (!visible) return;
		const speed = Math.hypot(walker.vx, walker.vz);
		model.group.position.set(walker.x, walker.y, walker.z);
		model.group.rotation.y = -walker.facing;
		model.pose(clamp(speed / RUN_SPEED, 0, 1), speed > 0.4 ? walker.stride : time * 0.6);
		light.intensity = 6 + 16 * (ember / 100);
	}
	return { group: model.group, update };
}
