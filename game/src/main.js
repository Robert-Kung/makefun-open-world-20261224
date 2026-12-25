// EMBER DRIFT: carry a sacred ember by sky lantern and on foot to Cape Lighthouse before sunset.
// Boot, input and one loop of fixed 1/60 s steps. ?shot=cover|wind|stairs|chart holds a played journey for a picture.
import * as THREE from 'three';
import {cylinder, glowing, lambert, place} from './model-workshop.js';
import {createWindView} from './wind-layers-and-thermals.js';
import {createLanternModel} from './sky-lantern-flight.js';
import {createWalkerView} from './on-foot-exploration.js';
import {createJourney, duskOf, setOff, stepJourney, SURVEY_STONES, travellerOf} from './ember-journey.js';
import {createDepthTexture, createTerrainMesh, farFrom, PLACES, sampleHeightGrid} from './world-terrain.js';
import {createLandmarks} from './coastal-landmarks.js';
import {createEvening, LIGHT_FROM} from './sunset-sky-and-mirror-sea.js';
import {createHorizonCamera} from './horizon-camera.js';
import {createChart} from './topographic-map.js';
import {createHud} from './hud-and-journal.js';
import {createSoundscape} from './sound-and-ambience.js';
import {stageShot, STEP} from './shots.js';

const $ = id => document.getElementById(id);
const HELD_KEYS = {
	KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', ShiftLeft: 'vent', ShiftRight: 'vent',
	KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'space',
};
const TILED_ART = {paper: 'lantern-paper', tiles: 'roof-tiles', brick: 'red-brick', planks: 'cedar-planks', weave: 'basket-weave'};
const CHART_ART = [...Object.keys(PLACES).map(id => `stamp-${id}`), 'hearth-flame', 'compass-rose'];

async function loadArt() {
	const loader = new THREE.TextureLoader(),
		textures = {images: {}};
	await Promise.all([
		...Object.entries(TILED_ART).map(async ([key, file]) => {
			const texture = await loader.loadAsync(`./art/${file}.svg`);
			texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
			texture.colorSpace = THREE.SRGBColorSpace;
			texture.anisotropy = 8;
			textures[key] = texture;
		}),
		...CHART_ART.map(async file => {
			textures.images[file] = await new THREE.ImageLoader().loadAsync(`./art/${file}.svg`);
		}),
	]);
	return textures;
}

function createStoneMarkers() {
	const group = new THREE.Group(),
		stone = lambert('#8d8794', {flatShading: true});
	const marks = SURVEY_STONES.map(spot => {
		place(group, cylinder(.42, .62, 2, 5), stone, spot.x, spot.y + .9, spot.z);
		return {spot, glyph: place(group, new THREE.OctahedronGeometry(.34), glowing('#7df0d0'), spot.x, spot.y + 2.7, spot.z)};
	});
	return {
		group,
		update(time, journey) {
			for (const {spot, glyph} of marks) {
				glyph.rotation.y = time;
				glyph.position.y = spot.y + 2.7 + Math.sin(time * 2) * .12;
				glyph.material.color.set(journey.stones.has(spot.id) ? '#ffcf6b' : '#7df0d0');
			}
		},
	};
}

function createWorldView(renderer, textures, grid) {
	const scene = new THREE.Scene(),
		evening = createEvening(renderer, scene, createDepthTexture(grid)),
		landmarks = createLandmarks(textures),
		wind = createWindView(),
		lantern = createLanternModel(textures, LIGHT_FROM),
		walker = createWalkerView(),
		stones = createStoneMarkers();
	scene.add(createTerrainMesh(grid), landmarks.group, wind.group, lantern.group, walker.group, stones.group);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.shadowMap.autoUpdate = false;
	renderer.shadowMap.needsUpdate = true;
	function update(journey, dt) {
		const {time, lit, flight} = journey;
		landmarks.update(dt, time, lit);
		wind.update(dt, time, lit);
		lantern.update(flight, time, journey.mode === 'lantern');
		walker.update(journey.walker, time, journey.mode === 'foot', journey.ember);
		stones.update(time, journey);
	}
	function draw(journey, camera) {
		evening.update(journey.time, duskOf(journey), camera);
		evening.reflect(camera, [wind.group]);
		renderer.render(scene, camera);
	}
	return {update, draw};
}

function readInput(held, taps, look) {
	return {
		burn: held.has('up') || held.has('space'), vent: held.has('down') || held.has('vent'), left: held.has('left'), right: held.has('right'),
		forward: held.has('up'), back: held.has('down'), jump: taps.delete('Space') || held.has('space'), look, use: taps.delete('KeyE'), swap: taps.delete('KeyF'),
	};
}

function cameraSubject(journey) {
	const body = travellerOf(journey),
		speed = Math.hypot(body.vx, body.vz),
		foot = journey.mode === 'foot';
	return {x: body.x, y: body.y, z: body.z, heading: foot ? body.facing : body.yaw, speed, moving: !foot || speed > 1, tethered: foot ? journey.flight : null};
}

async function start() {
	const canvas = $('world');
	if (!document.createElement('canvas').getContext('webgl2')) {
		document.body.dataset.phase = 'unsupported';
		return;
	}
	const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'}),
		grid = sampleHeightGrid(),
		textures = await loadArt(),
		world = createWorldView(renderer, textures, grid),
		eye = createHorizonCamera(canvas),
		hud = createHud(),
		sound = createSoundscape(),
		held = new Set(),
		taps = new Set();
	let journey = createJourney(),
		paused = false;
	const chart = createChart({
		grid, textures, corner: $('corner-chart'), sheet: $('sheet-chart'),
		onWaypoint(point) {
			const old = journey.waypoint;
			journey.waypoint = old && farFrom(point, old.x, old.z) < 14 ? null : point;
			sound.cue('waypoint');
		},
	});
	const size = {width: 0, height: 0};
	function resize() {
		Object.assign(size, {width: innerWidth, height: innerHeight});
		renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
		renderer.setSize(size.width, size.height, false);
		eye.resize(size.width, size.height);
	}
	addEventListener('resize', resize);
	resize();
	function present(dt) {
		world.update(journey, dt);
		eye.follow(cameraSubject(journey), journey.phase === 'title' ? 'title' : journey.mode, chart.isOpen(), dt);
		eye.camera.userData.heading = eye.state.yaw;
		world.draw(journey, eye.camera);
		chart.draw(journey);
		hud.update(journey, eye.camera, dt, {...size, chartOpen: chart.isOpen()});
	}
	const shot = new URLSearchParams(location.search).get('shot');
	if (shot) {
		const scene = stageShot(shot, journey);
		eye.pin(scene.view);
		chart.toggle(Boolean(scene.chart));
		for (let i = 0; i < 90; i++) world.update(journey, 1 / 15);
		let frames = 0;
		renderer.setAnimationLoop(() => {
			present(0);
			frames += 1;
			if (frames === 4) window.__shotReady = true;
		});
		window.__ember = {journey, renderer};
		return;
	}
	function begin() {
		sound.wake();
		if (journey.phase !== 'title') journey = window.__ember.journey = createJourney();
		chart.toggle(false);
		setOff(journey);
		canvas.focus();
	}
	function setPaused(value) {
		paused = value && journey.phase === 'travel';
		document.body.classList.toggle('paused', paused);
	}
	const buttons = {
		'set-off': begin, again: begin, resume: () => setPaused(false), corner: () => chart.toggle(true), 'close-chart': () => chart.toggle(false),
		restart() {
			setPaused(false);
			begin();
		},
	};
	for (const [id, act] of Object.entries(buttons)) $(id).addEventListener('click', act);
	addEventListener('keydown', event => {
		if (event.code in HELD_KEYS) {
			held.add(HELD_KEYS[event.code]);
			event.preventDefault();
		}
		if (event.repeat) return;
		if (event.code === 'KeyN') $('sound-state').textContent = sound.toggleMute() ? 'off' : 'on';
		if (journey.phase !== 'travel') {
			if (event.code === 'Enter') begin();
			return;
		}
		if (event.code === 'KeyM') chart.toggle();
		else if (event.code === 'Escape' && chart.isOpen()) chart.toggle(false);
		else if (event.code === 'Escape' || event.code === 'KeyP') setPaused(!paused);
		else taps.add(event.code);
	});
	addEventListener('keyup', event => held.delete(HELD_KEYS[event.code]));
	addEventListener('blur', () => {
		held.clear();
		setPaused(true);
	});
	function handleEvents() {
		for (const event of journey.events.splice(0)) {
			sound.cue(event.kind);
			hud.announce(event);
			if (event.kind !== 'deliver' && event.kind !== 'dark') continue;
			chart.draw(journey);
			hud.showJournal(journey);
		}
	}
	let last = performance.now(),
		owed = 0;
	renderer.setAnimationLoop(now => {
		const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
		last = now;
		if (!paused && !chart.isOpen()) {
			for (owed += dt; owed >= STEP; owed -= STEP) {
				stepJourney(journey, readInput(held, taps, eye.state.yaw), STEP);
				taps.clear();
			}
		} else taps.clear();
		handleEvents();
		present(dt);
		sound.update(journey, dt);
	});
	window.__ember = {journey, renderer, chart, eye};
	document.body.dataset.phase = 'title';
}

start();
