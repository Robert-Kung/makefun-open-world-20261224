// A camera with weight that frames the distance: it trails the traveller off-centre, so the way ahead and the
// lighthouse always have room in the picture. Drag to look around; let go and it eases back behind you.
// It never dips under the land, and when the chart is open it slides the world clear of the paper.
import * as THREE from 'three';
import { clamp, getTerrainHeight, mix } from './world-terrain.js';

const FRAMING = {
	lantern: { pitch: 0.1, distance: 26, aside: 6.4, rise: 3, focus: 7.2 },
	title: { pitch: 0.1, distance: 30, aside: -8, rise: 0, focus: 7.2 },
	foot: { pitch: 0.24, distance: 10.4, aside: 1.9, rise: 1, focus: 1.9 },
};
const FIELD_OF_VIEW = 54;
const LOOK_HOLD = 1.6;
const LANTERN_BERTH = 3.4;

/** How far to raise a camera at `eye` so that its whole line of sight to `centre` clears the land. */
export function liftOverLand(centre, eye) {
	let lift = 0;
	for (const t of [0.3, 0.5, 0.7, 0.85, 1]) {
		const ground = Math.max(0.6, getTerrainHeight(mix(centre.x, eye.x, t), mix(centre.z, eye.z, t)));
		lift = Math.max(lift, (ground + 0.5 + 0.8 * t - mix(centre.y, eye.y, t)) / t);
	}
	return lift;
}

/** Sideways offset that keeps a tethered lantern out of the line of sight, for a boom `back` metres long. */
export function stepAside(centre, yaw, back, aside, lantern) {
	const [dx, dz] = [lantern.x - centre.x, lantern.z - centre.z];
	const t = -(dx * Math.cos(yaw) + dz * Math.sin(yaw)) / back;
	const side = dz * Math.cos(yaw) - dx * Math.sin(yaw);
	if (t < 0.15 || t > 1.3 || Math.abs(side - aside * t) > LANTERN_BERTH) return aside;
	return clamp(side < 0 ? (side + LANTERN_BERTH) / t : (side - LANTERN_BERTH) / t, -5, 5);
}

export function createHorizonCamera(element) {
	const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.3, 4000);
	const state = { yaw: -0.3, pitch: 0.1, distance: 26, aside: 6.4, rise: 3, focus: 7.2, zoom: 1, lift: 0, held: 0, dragging: false, slide: 0, pinned: null };
	const centre = new THREE.Vector3();
	let started = false;

	element.addEventListener('pointerdown', (event) => {
		state.dragging = true;
		element.setPointerCapture(event.pointerId);
	});
	element.addEventListener('pointermove', (event) => {
		if (!state.dragging) return;
		state.yaw += event.movementX * 0.0042;
		state.pitch = clamp(state.pitch + event.movementY * 0.003, -0.35, 1.1);
		state.held = LOOK_HOLD;
	});
	for (const over of ['pointerup', 'pointercancel']) element.addEventListener(over, () => (state.dragging = false));
	element.addEventListener('wheel', (event) => {
		event.preventDefault();
		state.zoom = clamp(state.zoom * Math.exp(event.deltaY * 0.0009), 0.6, 1.8);
	}, { passive: false });

	function resize(width, height) {
		camera.aspect = width / height;
		camera.userData.size = [width, height];
		camera.updateProjectionMatrix();
	}

	function follow(subject, mode, chartOpen, dt) {
		const frame = { ...FRAMING[mode], ...state.pinned };
		const snap = !started || state.pinned;
		const ease = snap ? 1 : 1 - Math.exp(-dt * 2.6);
		if (state.pinned) state.yaw = state.pinned.yaw;
		else if (state.dragging) state.held = LOOK_HOLD;
		else {
			state.held = Math.max(0, state.held - dt);
			if (state.held === 0 && subject.moving) {
				const turn = Math.atan2(Math.sin(subject.heading - state.yaw), Math.cos(subject.heading - state.yaw));
				state.yaw += turn * (started ? 1 - Math.exp(-dt * (mode === 'foot' ? 0.9 : 1.9)) : 1);
				state.pitch = mix(state.pitch, frame.pitch, ease * 0.4);
			}
		}
		if (snap) state.pitch = frame.pitch;
		const boom = frame.distance * state.zoom * Math.cos(state.pitch);
		if (subject.tethered && !state.pinned) frame.aside = stepAside(subject, state.yaw, boom, frame.aside, subject.tethered);
		for (const key of ['distance', 'aside', 'rise', 'focus']) state[key] = mix(state[key], frame[key], ease);

		const chase = snap ? 1 : 1 - Math.exp(-dt * 6);
		centre.x = mix(centre.x, subject.x, chase);
		centre.y = mix(centre.y, subject.y + state.focus, chase);
		centre.z = mix(centre.z, subject.z, chase);
		started = true;

		const [cos, sin] = [Math.cos(state.yaw), Math.sin(state.yaw)];
		const back = state.distance * state.zoom * Math.cos(state.pitch);
		camera.position.set(centre.x - cos * back - sin * state.aside, centre.y + state.rise + Math.sin(state.pitch) * state.distance * state.zoom, centre.z - sin * back + cos * state.aside);
		const lift = liftOverLand(centre, camera.position);
		state.lift = mix(state.lift, lift, snap ? 1 : 1 - Math.exp(-dt * (lift > state.lift ? 14 : 2)));
		camera.position.y += state.lift;
		const floor = Math.max(0.6, getTerrainHeight(camera.position.x, camera.position.z)) + 1.1;
		camera.position.y = Math.max(camera.position.y, floor);
		const down = state.pitch + Math.atan2(state.lift, back) * 0.8;
		camera.lookAt(camera.position.x + cos * Math.cos(down), camera.position.y - Math.sin(down), camera.position.z + sin * Math.cos(down));
		const wide = FIELD_OF_VIEW + clamp(subject.speed - 6, 0, 10) * 0.6;
		camera.fov = snap ? (frame.fov ?? wide) : mix(camera.fov, wide, ease * 0.5);

		state.slide = mix(state.slide, chartOpen ? 1 : 0, snap ? 1 : 1 - Math.exp(-dt * 7));
		const [width, height] = camera.userData.size ?? [1280, 800];
		if (state.slide > 0.002) camera.setViewOffset(width, height, -width * 0.28 * state.slide, 0, width, height);
		else camera.clearViewOffset();
		camera.updateProjectionMatrix();
	}

	function pin(view) {
		state.pinned = view;
	}
	return { camera, state, resize, follow, pin };
}
