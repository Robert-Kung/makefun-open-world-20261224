// A weighty camera that trails the traveller off-centre, so the way ahead always has room in the picture. It never
// dips under the land, and slides the world clear of the open chart.
import * as THREE from 'three';
import {clamp, groundAt, mix, turnBetween} from './world-terrain.js';

const {atan2, exp, max} = Math;
const FRAMING = {
	lantern: {pitch: .1, distance: 26, aside: 6.4, rise: 3, focus: 7.2},
	title: {pitch: .1, distance: 30, aside: -8, rise: 0, focus: 7.2},
	foot: {pitch: .24, distance: 10.4, aside: 1.9, rise: 1, focus: 1.9},
};
const FIELD_OF_VIEW = 54;
const LOOK_HOLD = 1.6;
const LANTERN_BERTH = 3.4;

/** How far to raise a camera at `eye` so that its whole line of sight to `centre` clears the land. */
export function liftOverLand(centre, eye) {
	let lift = 0;
	for (const t of [.3, .5, .7, .85, 1]) {
		const ground = max(.6, groundAt(mix(centre.x, eye.x, t), mix(centre.z, eye.z, t)));
		lift = max(lift, (ground + .5 + .8 * t - mix(centre.y, eye.y, t)) / t);
	}
	return lift;
}

/** Sideways offset that keeps a tethered lantern out of the line of sight, for a boom `back` metres long. */
export function stepAside(centre, yaw, back, aside, lantern) {
	const [dx, dz] = [lantern.x - centre.x, lantern.z - centre.z],
		t = -(dx * Math.cos(yaw) + dz * Math.sin(yaw)) / back,
		side = dz * Math.cos(yaw) - dx * Math.sin(yaw);
	if (t < .15 || t > 1.3 || Math.abs(side - aside * t) > LANTERN_BERTH) return aside;
	return clamp(side < 0 ? (side + LANTERN_BERTH) / t : (side - LANTERN_BERTH) / t, -5, 5);
}

export function createHorizonCamera(element) {
	const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, .3, 4000),
		state = {yaw: -.3, pitch: .1, distance: 26, aside: 6.4, rise: 3, focus: 7.2, zoom: 1, lift: 0, held: 0, dragging: false, slide: 0, pinned: null},
		centre = new THREE.Vector3();
	let started = false;
	element.addEventListener('pointerdown', event => {
		state.dragging = true;
		element.setPointerCapture(event.pointerId);
	});
	element.addEventListener('pointermove', event => {
		if (!state.dragging) return;
		state.yaw += event.movementX * .0042;
		state.pitch = clamp(state.pitch + event.movementY * .003, -.35, 1.1);
		state.held = LOOK_HOLD;
	});
	for (const over of ['pointerup', 'pointercancel']) element.addEventListener(over, () => (state.dragging = false));
	element.addEventListener('wheel', event => {
		event.preventDefault();
		state.zoom = clamp(state.zoom * exp(event.deltaY * .0009), .6, 1.8);
	}, {passive: false});
	function resize(width, height) {
		camera.aspect = width / height;
		camera.userData.size = [width, height];
		camera.updateProjectionMatrix();
	}
	function follow(subject, mode, chartOpen, dt) {
		const frame = {...FRAMING[mode], ...state.pinned},
			snap = !started || state.pinned,
			ease = snap ? 1 : 1 - exp(-dt * 2.6);
		if (state.pinned) state.yaw = state.pinned.yaw;
		else if (state.dragging) state.held = LOOK_HOLD;
		else {
			state.held = max(0, state.held - dt);
			if (state.held === 0 && subject.moving) {
				state.yaw += turnBetween(state.yaw, subject.heading) * (started ? 1 - exp(-dt * (mode === 'foot' ? .9 : 1.9)) : 1);
				state.pitch = mix(state.pitch, frame.pitch, ease * .4);
			}
		}
		if (snap) state.pitch = frame.pitch;
		const boom = frame.distance * state.zoom * Math.cos(state.pitch);
		if (subject.tethered && !state.pinned) frame.aside = stepAside(subject, state.yaw, boom, frame.aside, subject.tethered);
		for (const key of ['distance', 'aside', 'rise', 'focus']) state[key] = mix(state[key], frame[key], ease);
		const chase = snap ? 1 : 1 - exp(-dt * 6);
		centre.x = mix(centre.x, subject.x, chase);
		centre.y = mix(centre.y, subject.y + state.focus, chase);
		centre.z = mix(centre.z, subject.z, chase);
		started = true;
		const [cos, sin] = [Math.cos(state.yaw), Math.sin(state.yaw)],
			back = state.distance * state.zoom * Math.cos(state.pitch);
		camera.position.set(centre.x - cos * back - sin * state.aside, centre.y + state.rise + Math.sin(state.pitch) * state.distance * state.zoom, centre.z - sin * back + cos * state.aside);
		const lift = liftOverLand(centre, camera.position);
		state.lift = mix(state.lift, lift, snap ? 1 : 1 - exp(-dt * (lift > state.lift ? 14 : 2)));
		camera.position.y += state.lift;
		const floor = max(.6, groundAt(camera.position.x, camera.position.z)) + 1.1;
		camera.position.y = max(camera.position.y, floor);
		const down = state.pitch + atan2(state.lift, back) * .8;
		camera.lookAt(camera.position.x + cos * Math.cos(down), camera.position.y - Math.sin(down), camera.position.z + sin * Math.cos(down));
		const wide = FIELD_OF_VIEW + clamp(subject.speed - 6, 0, 10) * .6;
		camera.fov = snap ? (frame.fov ?? wide) : mix(camera.fov, wide, ease * .5);
		state.slide = mix(state.slide, chartOpen ? 1 : 0, snap ? 1 : 1 - exp(-dt * 7));
		const [width, height] = camera.userData.size ?? [1280, 800];
		if (state.slide > .002) camera.setViewOffset(width, height, -width * .28 * state.slide, 0, width, height);
		else camera.clearViewOffset();
		camera.updateProjectionMatrix();
	}
	function pin(view) {
		state.pinned = view;
	}
	return {camera, state, resize, follow, pin};
}
