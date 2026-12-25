// What people built on this coast: the stairway town, the brick viaduct, the mirror salt pans, the lighthouse on
// its basalt cape. Layout is data, so the walls you see also stop your feet.
import * as THREE from 'three';
import {basaltRing, blocks, bothSides, box, cone, createGlows, cylinder, glowing, hangLanterns, hearthFire, lambert, place, poseCopy, scatterCopies, sphere, spot, sweptRoofGeometry} from './model-workshop.js';
import {BEACON, buildGeometry, clamp, createScatter, DECK, DOCK, farFrom, fromTown, groundAt, mix, PLACES, ramp, SALT, slopeAt, spiralHeight, stairHeight, surfaceAt, TEA, TERRACE_DEPTH, TERRACE_RISE, toTown, TOWER, TOWN, WORLD_HALF} from './world-terrain.js';
import {buildFarHearths} from './jade-pavilion-and-tidewatch.js';
import {buildLivingCoast} from './living-coast.js';
import {createPuffs, KILN, litAirMaterial, windAt} from './wind-layers-and-thermals.js';

const {PI, abs, atan2, cos, hypot, round, sign, sin} = Math;
export const TOWN_HOUSES = (() => {
	const random = createScatter(41),
		houses = [];
	for (let row = 0; row < 5; row++) {
		for (const across of [-35, -27, -18.8, -10.6, 10.6, 18.8, 27, 35]) {
			const lookout = row === 4 && abs(across) === 10.6;
			if (lookout || (abs(across) > 30 && random() < .3)) continue;
			houses.push({across: across + random() * .6 - .3, up: TOWN.stairFrom + TERRACE_DEPTH * row + 5.2, width: 6.2 + random() * 1.2, depth: 5, wall: random() < .42 ? 6.6 : 4.2, floor: TOWN.base + TERRACE_RISE * (row + .5), shade: random()});
		}
	}
	houses.push({across: -14, up: 63, width: 12, depth: 7, wall: 5, floor: TOWN.top, shade: .3});
	houses.push({across: 15, up: 64, width: 8, depth: 6, wall: 4.4, floor: TOWN.top, shade: .7});
	return houses;
})();

export function pushOutOfWalls(walker) {
	const town = toTown(walker.x, walker.z);
	if (abs(town.across) < 45 && town.up > 0 && town.up < 74) {
		for (const house of TOWN_HOUSES) {
			const da = town.across - house.across,
				du = town.up - house.up,
				inA = house.width / 2 + .5 - abs(da),
				inU = house.depth / 2 + .5 - abs(du);
			if (inA <= 0 || inU <= 0 || walker.y > house.floor + house.wall || walker.y < house.floor - 3) continue;
			if (inA < inU) town.across += sign(da) * inA;
			else town.up += sign(du) * inU;
			Object.assign(walker, fromTown(town.across, town.up));
		}
		pushFromPost(walker, KILN.x, KILN.z, 2.9);
	}
	pushFromPost(walker, TEA.x, TEA.z, 1.8);
	pushFromPost(walker, BEACON.x, BEACON.z, 2.9);
	pushFromPost(walker, TOWER.x, TOWER.z, walker.y < TOWER.gallery - .4 ? TOWER.inner : 3.4);
	const radius = farFrom(TOWER, walker.x, walker.z),
		rail = TOWER.outer - .2;
	if (walker.y > TOWER.base + 1.5 && radius > rail && radius < rail + 1) {
		walker.x = mix(TOWER.x, walker.x, rail / radius);
		walker.z = mix(TOWER.z, walker.z, rail / radius);
	}
	if (walker.x > DECK.from + 3 && walker.x < DECK.to - 6 && abs(walker.y - DECK.y) < 1) walker.z = clamp(walker.z, DECK.z - DECK.half + .5, DECK.z + DECK.half - .5);
}

function pushFromPost(walker, x, z, radius) {
	const far = hypot(walker.x - x, walker.z - z) || .01;
	if (far >= radius) return;
	walker.x = mix(x, walker.x, radius / far);
	walker.z = mix(z, walker.z, radius / far);
}

const TOWN_TURN = atan2(-TOWN.dirX, -TOWN.dirZ);

function buildStairTown(textures) {
	const town = new THREE.Group();
	const at = (across, up, y, sx, sy, sz, color) => {
		const {x, z} = fromTown(across, up);
		return spot(x, y, z, sx, sy, sz, TOWN_TURN, color);
	};
	const walls = [],
		roofs = [],
		panes = [],
		frames = [],
		bulbs = [],
		WALL_TINTS = ['#8a4b32', '#a8623c', '#74402f', '#c08a58', '#93583a'],
		ROOF_TINTS = ['#c9502f', '#b8432c', '#d9663a', '#a63a2b'];
	for (const house of TOWN_HOUSES) {
		const {across, up, width, depth, wall, floor, shade} = house;
		walls.push(at(across, up, floor + wall / 2 - .6, width, wall + 1.2, depth, WALL_TINTS[Math.floor(shade * 4.99)]));
		roofs.push(at(across, up, floor + wall - .1, width + 1.7, 2.5, depth + 2.6, ROOF_TINTS[Math.floor(shade * 3.99)]));
		const front = up - depth / 2 - .06;
		for (let y = floor + 1.5; y < floor + wall - .8; y += 2.7) {
			const count = round(width / 2.1);
			for (let i = 0; i < count; i++) panes.push(at(across + (i - (count - 1) / 2) * 1.95, front, y + .4, 1.35, 1.5, 1, (i + Math.floor(shade * 7)) % 4 ? '#ffc65c' : '#ff9a45'));
			frames.push(at(across, front - .45, y - .75, width + .5, .18, 1, '#5a3020'));
		}
		for (const side of [-.42, .42]) bulbs.push(at(across + side * width, front - 1.05, floor + wall - .75, .95));
	}
	const stones = [];
	for (let row = 0; row < 5; row++) {
		for (const side of [-1, 1]) stones.push(at(side * 22.7, TOWN.stairFrom + TERRACE_DEPTH * row + .7, TOWN.base + TERRACE_RISE * row + .2, 36.5, TERRACE_RISE - .2, 1.5, '#b98d64'));
	}
	stones.push(at(0, -10.6, TOWN.base + .45, 40, .9, .8, '#c79c70'));
	const treads = [],
		steps = 64;
	for (let i = 0; i < steps; i++) {
		const up = mix(TOWN.stairFrom, TOWN.stairTo, (i + .5) / steps);
		treads.push(at(0, up, stairHeight(up) - .42, 6.3, .9, .8, i % 2 ? '#d8b183' : '#c69c6e'));
		for (const side of [-1, 1]) if (i % 2) stones.push(at(side * 3.45, up, stairHeight(up) - .4, .55, 1.5, 1.5, '#a97c57'));
	}
	const posts = [];
	for (let up = TOWN.stairFrom + .5; up < TOWN.stairTo - 4; up += 5.1) {
		const y = stairHeight(up);
		for (const side of [-1, 1]) {
			posts.push(at(side * 3.45, up, y + 2.3, .2, 4.8));
			bulbs.push(at(side * 3.45, up - .5, y + 3.5, 1.15));
		}
		for (let i = 1; i < 6; i++) {
			const t = i / 6;
			bulbs.push(at(mix(-3.45, 3.45, t), up, y + 4.7 - sin(t * PI) * .75, .72));
		}
	}
	scatterCopies(town, box(1, 1, 1), lambert('#ffffff', {map: textures.planks}), walls);
	scatterCopies(town, sweptRoofGeometry(), lambert('#ffffff', {map: textures.tiles, ...bothSides}), roofs);
	scatterCopies(town, new THREE.PlaneGeometry(1, 1), glowing('#ffffff'), panes, false);
	blocks(town, [...frames, ...stones, ...treads]);
	scatterCopies(town, box(1, 1, 1), lambert('#5d3423'), posts);
	hangLanterns(town, bulbs);
	scatterCopies(town, cylinder(.22, .22, .16, 7), glowing('#ffd27a'), bulbs.map(b => ({...b, y: b.y + .44 * b.sx})), false);
	const brick = lambert('#d2734d', {map: textures.brick});
	place(town, sphere(2.7, 14, 8, 0, PI * 2, 0, PI / 2), brick, KILN.x, TOWN.top - .1, KILN.z, TOWN_TURN);
	place(town, cylinder(.7, 1.1, 5, 10), brick, KILN.x, TOWN.top + 4, KILN.z);
	const mouth = fromTown(0, 60.3);
	place(town, new THREE.CircleGeometry(.95, 14), glowing('#a83a16'), mouth.x, TOWN.top + 1, mouth.z, TOWN_TURN);
	for (const [up, y] of [[36, stairHeight(36)], [8, TOWN.base]]) {
		const lamp = new THREE.PointLight('#ff8b3d', 300, 46, 1.7),
			{x, z} = fromTown(0, up);
		lamp.position.set(x, y + 6, z);
		town.add(lamp);
	}
	const fire = hearthFire(town, mouth.x, TOWN.top + .4, mouth.z, 1.1),
		flue = hearthFire(town, KILN.x, TOWN.top + 6.2, KILN.z, 1.5);
	return {group: town, update: (dt, time, lit) => {fire(time, lit.kiln); flue(time, lit.kiln);}};
}

function buildViaduct(textures) {
	const bridge = new THREE.Group(),
		from = DECK.from - 4,
		length = DECK.to + 4 - from,
		face = new THREE.Shape().moveTo(0, -12).lineTo(length, -12).lineTo(length, DECK.y - .2).lineTo(0, DECK.y - .2).lineTo(0, -12),
		spans = 7,
		bay = length / spans,
		rings = [];
	for (let i = 0; i < spans; i++) {
		const centre = bay * (i + .5),
			half = bay / 2 - 1.6,
			spring = 21;
		face.holes.push(new THREE.Path().moveTo(centre - half, -11).lineTo(centre - half, spring).absarc(centre, spring, half, PI, 0, true).lineTo(centre + half, -11).lineTo(centre - half, -11));
		for (const side of [-3.55, 3.55]) rings.push(spot(from + centre, spring, DECK.z + side));
	}
	const depth = 6.8,
		wall = textures.brick.clone();
	wall.repeat.set(.16, .16);
	place(bridge, new THREE.ExtrudeGeometry(face, {depth, bevelEnabled: false, curveSegments: 14}), lambert('#dc6a48', {map: wall}), from, 0, DECK.z - depth / 2);
	scatterCopies(bridge, new THREE.TorusGeometry(bay / 2 - 1.2, .5, 6, 20, PI), lambert('#f3c08c'), rings);
	const trims = [],
		middle = from + length / 2;
	for (const side of [-1, 1]) {
		trims.push(spot(middle, DECK.y - .5, DECK.z + side * 3.5, length, .6, .7, 0, '#f0c08e'));
		trims.push(spot(middle, DECK.y + .5, DECK.z + side * 3.45, length, 1, .35, 0, '#c95d3f'));
		trims.push(spot(middle, DECK.y + .06, DECK.z + side * .8, length + 26, .16, .16, 0, '#4b4a55'));
	}
	for (let x = from - 10; x < from + length + 12; x += 1.9) trims.push(spot(x, DECK.y - .06, DECK.z, .5, .14, 2.7, 0, '#6b4632'));
	blocks(bridge, trims);
	place(bridge, cylinder(1.3, .8, 1.2, 8), lambert('#4a3a3c'), -33, 34.9, -33);
	place(bridge, cylinder(1.6, 1.9, .5, 8), lambert('#e0b184'), -33, 34.2, -33);
	const fire = hearthFire(bridge, -33, 35.4, -33, 1.3);
	const count = 64,
		swarm = scatterCopies(bridge, cylinder(.85, .55, 1.7, 8), glowing('#ffffff'), Array.from({length: count}, (_, i) => spot(0, -50, 0, 1, 1, 1, 0, i % 3 ? '#ff8b3a' : '#ffc45a')), false),
		glows = createPuffs(count, THREE.AdditiveBlending);
	bridge.add(glows.points);
	const amber = new THREE.Color('#ff8a35');
	let released = 0;
	function update(dt, time, lit) {
		fire(time, lit.viaduct);
		swarm.visible = glows.points.visible = lit.viaduct;
		if (!lit.viaduct) return;
		released += dt;
		for (let i = 0; i < count; i++) {
			const t = (released * .022 + i * .618) % 1,
				born = ramp(0, .03, t) * (1 - ramp(.9, 1, t)),
				x = mix(-30 + ((i * 37) % 96), 60 + ((i * 53) % 150), t ** 1.5),
				z = DECK.z + sin(i * 1.7) * (6 + 30 * t),
				y = DECK.y + 2 + t * (34 + ((i * 13) % 26));
			poseCopy(swarm, i, spot(x, y, z, Math.max(.01, born) * (1 + (i % 4) * .14), undefined, undefined, i));
			glows.set(i, x, y, z, amber, .55 * born, 6);
		}
		glows.commit();
	}
	return {group: bridge, update};
}

function buildSaltPans(textures) {
	const pans = new THREE.Group(),
		dikes = [];
	const panX = c => SALT.x + SALT.halfX * ((c * 2) / SALT.cols - 1),
		panZ = r => SALT.z + SALT.halfZ * ((r * 2) / SALT.rows - 1);
	for (let c = 0; c <= SALT.cols; c++) dikes.push(spot(panX(c), .48, SALT.z, 1.5, .94, SALT.halfZ * 2 + 1.5));
	for (let r = 0; r <= SALT.rows; r++) dikes.push(spot(SALT.x, .47, panZ(r), SALT.halfX * 2 + 1.5, .94, 1.5));
	scatterCopies(pans, box(1, 1, 1), lambert('#a9744a'), dikes);
	const random = createScatter(9),
		cones = [];
	for (let c = 0; c < SALT.cols; c++) {
		for (let r = 0; r < SALT.rows; r++) {
			for (let i = 0; i < (c * 5 + r * 3) % 4; i++) {
				const size = 1.5 + random() * 1.5;
				cones.push(spot(panX(c + .25 + .25 * i), SALT.water + size * .62, panZ(r + .3 + random() * .4), size, size * 1.3, size, random() * 3));
			}
		}
	}
	scatterCopies(pans, cone(1.15, 1, 7), lambert('#fffaf0', {flatShading: true}), cones);
	const {x, z} = SALT;
	place(pans, box(7, .4, 7), lambert('#c08e5c', {map: textures.planks}), x, .85, z);
	place(pans, cylinder(1.5, 1.8, 1.4, 10), lambert('#d2734d', {map: textures.brick}), x, 1.7, z);
	for (const [px, pz] of [[-2.8, -2.8], [2.8, -2.8], [-2.8, 2.8], [2.8, 2.8]]) place(pans, box(.28, 5, .28), lambert('#6b4430'), x + px, 3, z + pz);
	place(pans, cone(5.6, 2.8, 4, 1).rotateY(PI / 4), lambert('#c9563a', {map: textures.tiles, flatShading: true}), x, 6.7, z);
	const fire = hearthFire(pans, x, 2.3, z, 1),
		mill = new THREE.Group();
	mill.position.set(20, .5, 169);
	place(mill, cylinder(1.1, 2, 9, 8), lambert('#f3dfbd'), 0, 4.5, 0);
	place(mill, cone(1.9, 1.8, 8), lambert('#b8432c'), 0, 9.8, 0);
	const sails = new THREE.Group();
	for (let i = 0; i < 6; i++) {
		place(sails, new THREE.PlaneGeometry(1.7, 4.6).translate(.6, 3, 0), lambert(i % 2 ? '#fff0d4' : '#ee7a45', bothSides), 0, 0, 0).rotation.z = (i * PI) / 3;
	}
	sails.position.set(0, 8.6, 2.1);
	mill.add(sails);
	pans.add(mill);
	let spin = 0;
	return {
		group: pans,
		update(dt, time, lit) {
			fire(time, lit.salt);
			const wind = windAt(20, 12, 160, lit);
			mill.rotation.y = atan2(wind.x, wind.z);
			spin += dt * hypot(wind.x, wind.z) * .22;
			sails.rotation.z = spin;
		},
	};
}

function buildCapeLighthouse() {
	const cape = new THREE.Group();
	cape.position.set(TOWER.x, 0, TOWER.z);
	basaltRing(cape, 77, 330, {x: 0, z: 0, from: 23.5, to: 40.5, high: TOWER.base + 2.5, low: 1.5});
	const bands = 7,
		height = TOWER.gallery - TOWER.base;
	for (let i = 0; i < bands; i++) {
		const low = mix(6, 4.7, i / bands),
			high = mix(6, 4.7, (i + 1) / bands);
		place(cape, cylinder(high, low, height / bands, 28), lambert(i % 2 ? '#2a2c39' : '#fff6e6'), 0, TOWER.base + (height * (i + .5)) / bands, 0);
	}
	const treads = [],
		total = 42 * TOWER.turns;
	for (let i = 0; i < total; i++) {
		const angle = TOWER.start + (i / 42) * PI * 2,
			y = spiralHeight(angle, Math.floor(i / 42)),
			[c, s] = [cos(angle), sin(angle)];
		treads.push(spot(c * 7.6, y - .15, s * 7.6, 3.4, .34, 1.2, -angle, '#d9b88f'));
		if (i % 2 === 0) treads.push(spot(c * 9.2, y + .7, s * 9.2, .14, 1.5, .14, -angle, '#b8432c'));
		treads.push(spot(c * 9.2, y + 1.45, s * 9.2, .16, .16, 1.5, -angle, '#b8432c'));
	}
	blocks(cape, treads);
	const top = TOWER.gallery;
	place(cape, cylinder(TOWER.outer, 6.6, 1.3, 28), lambert('#2a2c39'), 0, top - .65, 0);
	place(cape, new THREE.TorusGeometry(TOWER.outer - .15, .13, 6, 32).rotateX(PI / 2), lambert('#b8432c'), 0, top + 1.2, 0);
	place(cape, cylinder(3, 3, 5, 12, 1, true), glowing('#ffe39a', {transparent: true, opacity: .75, ...bothSides}), 0, top + 2.6, 0).castShadow = false;
	const bars = [];
	for (let i = 0; i < 12; i++) bars.push(spot(cos((i * PI) / 6) * 3.05, top + 2.6, sin((i * PI) / 6) * 3.05, .18, 5, .18, 0, '#2a2c39'));
	blocks(cape, bars);
	place(cape, cone(4.3, 3.6, 16), lambert('#c8372d'), 0, top + 6.9, 0);
	place(cape, sphere(.5, 8, 6), glowing('#ffd27a'), 0, top + 9, 0);
	const beamMaterial = litAirMaterial('#ffd16b', 'pow(vUp, 1.5) * .58'),
		beams = new THREE.Group();
	beams.position.set(0, top + 2.8, 0);
	for (const [length, flip] of [[230, 1], [150, -1]]) {
		const cone = new THREE.Mesh(cylinder(1.4, length * .085, length, 24, 1, true).translate(0, -length / 2, 0).rotateZ((flip * PI) / 2), beamMaterial);
		cone.renderOrder = 8;
		beams.add(cone);
	}
	const halo = createGlows([{x: 0, y: top + 2.8, z: 0, size: 46, color: '#ffc45c', alpha: .85}, {x: 0, y: top + 2.8, z: 0, size: 14, color: '#fff2c4', alpha: 1}]);
	cape.add(beams, halo);
	return {
		group: cape,
		update(dt, time, lit) {
			beams.rotation.y = 2.35 + time * .16;
			beamMaterial.uniforms.strength.value = lit.cape ? 1.6 : 1;
		},
	};
}

function buildPaperCove(textures) {
	const cove = new THREE.Group(),
		turn = -atan2(DOCK.dirZ, DOCK.dirX),
		planks = [];
	for (let along = -3; along < DOCK.length; along += 1.05) planks.push(spot(DOCK.x + DOCK.dirX * along, DOCK.y - .12, DOCK.z + DOCK.dirZ * along, .94, .22, 4.2, turn, round(along) % 2 ? '#b57f50' : '#a06d43'));
	blocks(cove, planks);
	for (const [x, z, t] of [[-214, 124, .5], [-205, 132, .2], [36, -121, 1.2]]) {
		const y = groundAt(x, z);
		place(cove, box(7, 4, 5), lambert('#a8623c', {map: textures.planks}), x, y + 1.8, z, t);
		place(cove, sweptRoofGeometry().scale(9, 2.6, 7.6), lambert('#c9502f', {map: textures.tiles, ...bothSides}), x, y + 3.7, z, t);
	}
	const banners = [[-184, 104], [-200, 104], [-160, 84], [-18, 132], [-46, -14], [-49, -36], [-70, -74], [-89, -72], [221, -14], [226, -57], [46, -124], [80, -121, 2.6], [87, -145, 2.6], [102, -119, 2.6], [128, 71, 1.6]].map(([x, z, long = 1], i) => {
		const y = surfaceAt(x, z);
		place(cove, cylinder(.1, .13, 6 + 2 * long, 6), lambert('#7a4b33'), x, y + 2.6 + long, z);
		const cloth = new THREE.PlaneGeometry(4.4 * long, 1.5, 8, 1).translate(2.2 * long, 0, 0),
			flag = new THREE.Mesh(cloth, lambert(i % 2 && long === 1 ? '#ffd277' : '#e8402a', bothSides));
		flag.position.set(x, y + 4.4 + 2 * long, z);
		cove.add(flag);
		return {flag, x, y, z};
	});
	return {
		group: cove,
		update(dt, time, lit) {
			banners.forEach(({flag, x, y, z}, i) => {
				const wind = windAt(x, y + 14, z, lit);
				flag.rotation.y = -atan2(wind.z, wind.x);
				const {position} = flag.geometry.attributes;
				for (let v = 0; v < position.count; v++) position.setZ(v, sin(time * 6 + i - position.getX(v) * 1.7) * position.getX(v) * .12);
				position.needsUpdate = true;
			});
		},
	};
}

function growPlants() {
	const plants = new THREE.Group(),
		random = createScatter(2024),
		trees = [],
		trunks = [],
		tufts = [],
		GREENS = ['#3f7a4a', '#4d8a4c', '#2f6a4b', '#6a9a4a', '#8aa648'];
	const built = (x, z) => {
		const town = toTown(x, z);
		if (abs(town.across) < 43 && town.up > -13 && town.up < 72) return true;
		if (abs(z - DECK.z) < 9 && x > DECK.from - 24 && x < DECK.to + 20) return true;
		if (abs(x - SALT.x) < SALT.halfX + 5 && abs(z - SALT.z) < SALT.halfZ + 5) return true;
		return Object.values(PLACES).some(p => farFrom(p.pad, x, z) < 15);
	};
	for (let i = 0; i < 9000 && (trees.length < 760 || tufts.length < 1300); i++) {
		const x = (random() * 2 - 1) * WORLD_HALF,
			z = (random() * 2 - 1) * WORLD_HALF,
			y = groundAt(x, z);
		if (y < 1.4 || built(x, z) || slopeAt(x, z) > 1.05) continue;
		if (farFrom(TOWER, x, z) < 60 || farFrom(TEA, x, z) < 66 || hypot(x - 131, z - 80) < 24) continue;
		if (y > 6 && random() < .62 && trees.length < 760) {
			const size = 1.7 + random() * 2;
			trees.push(spot(x, y + size * 1.25, z, size, size * (.85 + random() * .5), size, random() * 6, GREENS[Math.floor(random() * 5)]));
			trunks.push(spot(x, y + size * .3, z, size * .16, size * 1.6));
		} else if (tufts.length < 1300) {
			const wide = 1 + random() * .9;
			tufts.push(spot(x, y - .1, z, wide, wide, wide, random() * 6));
		}
	}
	const crown = new THREE.IcosahedronGeometry(1, 1),
		{position} = crown.attributes;
	for (let v = 0; v < position.count; v++) {
		const bulge = .86 + .3 * sin(position.getX(v) * 5 + position.getY(v) * 4) * cos(position.getZ(v) * 5);
		position.setXYZ(v, position.getX(v) * bulge, position.getY(v) * bulge, position.getZ(v) * bulge);
	}
	crown.computeVertexNormals();
	scatterCopies(plants, crown, lambert('#ffffff', {flatShading: true}), trees);
	scatterCopies(plants, cylinder(.7, 1, 1, 5), lambert('#6b4a34'), trunks);
	const blade = [],
		shade = [],
		root = new THREE.Color('#7f8a3f'),
		plume = new THREE.Color('#ffe9c6');
	for (let i = 0; i < 7; i++) {
		const angle = i * 2.4,
			lean = .35 + (i % 3) * .16,
			[c, s] = [cos(angle), sin(angle)];
		blade.push(-s * .09, 0, c * .09, s * .09, 0, -c * .09, c * lean, 1.7, s * lean);
		blade.push(c * lean * .75, 1.25, s * lean * .75, c * lean - s * .13, 1.75, s * lean + c * .13, c * lean * 1.35, 2.2, s * lean * 1.35);
		for (const tint of [root, root, plume, plume, plume, plume]) shade.push(...tint);
	}
	const tuft = buildGeometry({position: [blade, 3], color: [shade, 3]});
	tuft.setAttribute('normal', new THREE.Float32BufferAttribute(blade.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
	const sway = {value: 0},
		grass = new THREE.MeshLambertMaterial({vertexColors: true, ...bothSides});
	grass.onBeforeCompile = shader => {
		shader.uniforms.sway = sway;
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nuniform float sway;')
			.replace('#include <project_vertex>', 'transformed.x += (.25 + .2 * sin(sway * 1.9 + instanceMatrix[3].x * .21 + instanceMatrix[3].z * .13)) * transformed.y * .3;\n#include <project_vertex>');
	};
	scatterCopies(plants, tuft, grass, tufts, false);
	return {group: plants, update: (dt, time) => {sway.value = time;}};
}

export function createLandmarks(textures) {
	const parts = [buildStairTown(textures), buildViaduct(textures), buildSaltPans(textures), buildCapeLighthouse(), buildPaperCove(textures), growPlants(), ...buildFarHearths(textures), ...buildLivingCoast()],
		group = new THREE.Group();
	for (const part of parts) group.add(part.group);
	return {
		group,
		update(dt, time, lit) {
			for (const part of parts) part.update(dt, time, lit);
		},
	};
}
