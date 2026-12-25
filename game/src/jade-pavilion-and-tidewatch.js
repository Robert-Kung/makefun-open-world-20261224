// The two far hearths. North: a scarlet pavilion with two tiers of flying eaves, on the crown of a terraced tea
// ridge. Mid-bay: a black-reef islet with a vermilion sea gate, a causeway the tide half swallows, and a beacon.
import {Group} from 'three';
import {basaltRing, blocks, bothSides, box, cone, createGlows, cylinder, glowing, hangLanterns, hearthFire, lambert, place, scatterCopies, sphere, spot, sweptSheet} from './model-workshop.js';
import {BEACON, CAUSEWAY, createScatter, groundAt, offPath, onPath, PLACES, TEA, teaStairHeight, teaTerraceHeight} from './world-terrain.js';

const {PI, abs, atan2, cos, floor, hypot, max, sin} = Math;
const red = lambert('#e23a22', {emissive: '#4a0d06'});
const gold = lambert('#ffc94d', {emissive: '#6a4208'});

/** A four-sided tile roof, one unit from middle to eave, whose corners sweep up and out like wings. */
const flyingEaves = () => sweptSheet(8, 48, (t, angle) => {
	const square = 1 / max(abs(cos(angle)), abs(sin(angle))),
		corner = ((square - 1) / .414) ** 2 * t ** 4,
		wide = t * square * (1 + .1 * corner);
	return [cos(angle) * wide, (1 - t) ** 1.7 + .42 * corner, -sin(angle) * wide, angle * 1.9, t * 3];
});

/** Lays things out along a straight path: distance down it, distance beside it, height, size and tint. */
const alongLine = path => (far, aside, y, sx, sy, sz, color) => {
	const {x, z} = offPath(path, far, aside);
	return spot(x, y, z, sx, sy, sz, atan2(path.dirX, path.dirZ), color);
};

function buildTeaRidge(textures) {
	const ridge = new Group(),
		hedges = [],
		random = createScatter(88);
	for (let row = 0; row < 10; row++) {
		const radius = TEA.crown + TEA.run * row + 1.1;
		for (let angle = 0; angle < PI * 2; angle += 2 / radius) {
			const [x, z] = [TEA.x + cos(angle) * radius, TEA.z + sin(angle) * radius],
				y = groundAt(x, z),
				{out, aside} = onPath(TEA, x, z);
			if (abs(y - teaTerraceHeight(x, z)) < .8 && (out < 0 || abs(aside) > 5)) hedges.push(spot(x, y + .4, z, 1.25, .85 + random() * .3, .85, -angle - PI / 2, ['#4f9a3c', '#5fae42', '#3f8a3a'][floor(random() * 3)]));
		}
	}
	scatterCopies(ridge, sphere(1, 7, 5), lambert('#ffffff', {flatShading: true}), hedges);
	const steps = [],
		bulbs = [],
		beside = alongLine(TEA);
	for (let out = 11; out < TEA.stairFoot + 1; out += .75) steps.push(beside(out, 0, teaStairHeight(out) - .45, 5.2, 1, .85, steps.length % 2 ? '#e3c096' : '#c9a273'));
	for (let out = 15; out < 46; out += 5) {
		for (const side of [-2.9, 2.9]) {
			steps.push(beside(out, side, teaStairHeight(out) + 1.4, .24, 4, .24, '#8c2a1c'));
			bulbs.push(beside(out, side, teaStairHeight(out) + 3.1, 1.2));
		}
	}
	const hall = new Group();
	hall.position.set(TEA.x, TEA.floor, TEA.z);
	hall.rotation.y = atan2(TEA.dirZ, -TEA.dirX);
	const tiles = lambert('#ff5a3a', {map: textures.tiles, ...bothSides, emissive: '#5c1108'});
	place(hall, box(20, 2.4, 20), lambert('#d9b48a'), 0, -1.2, 0);
	for (const a of [-7.4, -2.6, 2.6, 7.4]) for (const b of [-7.4, 7.4]) for (const [x, z] of [[a, b], [b, a]]) place(hall, cylinder(.5, .58, 9, 10), red, x, 4.5, z);
	for (const [y, wide, tall] of [[8.4, 10.8, 5.6], [16.4, 8, 6.6]]) {
		place(hall, box(wide * 1.5, .9, wide * 1.5), gold, 0, y - .3, 0);
		place(hall, flyingEaves().scale(wide, tall, wide), tiles, 0, y, 0);
		hangLanterns(hall, [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => spot(a * wide, y + tall * .42 - 1.4, b * wide, 1.5)));
	}
	place(hall, box(9, 5, 9), red, 0, 13.6, 0);
	for (const turn of [0, 1]) place(hall, box(9.1, 1.9, 6.4), glowing('#ffcf6a'), 0, 14.4, 0, (turn * PI) / 2);
	place(hall, sphere(1.1, 12, 9), gold, 0, 23.4, 0);
	place(hall, cone(.5, 2.6, 8), gold, 0, 25.4, 0);
	place(hall, cylinder(1.5, .9, 1.3, 9), lambert('#4a3a3c'), 0, .65, 0);
	hall.add(createGlows([{x: 0, y: 6, z: 0, size: 26, alpha: .5, color: '#ff9a3c'}, {x: 0, y: 15, z: 0, size: 22, alpha: .35, color: '#ffb04a'}]));
	const fire = hearthFire(hall, 0, 1.2, 0, 2);
	ridge.add(hall);
	blocks(ridge, steps);
	hangLanterns(ridge, bulbs);
	return {group: ridge, update: (dt, time, lit) => fire(time, lit.pavilion)};
}

function buildTidewatchIslet() {
	const islet = new Group(),
		{x, z, dirX, dirZ, length, gate} = CAUSEWAY,
		turn = atan2(dirX, dirZ),
		along = alongLine(CAUSEWAY);
	basaltRing(islet, 5, 150, {...PLACES.islet, from: 11.5, to: 20, high: 6.4, low: .6}, (px, pz) => hypot(px - x, pz - z) > 6);
	const stones = [],
		lamps = [];
	for (let far = -4; far < length; far += 1.7) stones.push(along(far, 0, CAUSEWAY.y - .7 - (stones.length % 2) * .1, 4.3 - (stones.length % 3) * .3, 1.4, 1.5, stones.length % 2 ? '#8b8792' : '#747280'));
	for (let far = 4; far < length; far += 8) {
		for (const side of [-2.3, 2.3]) {
			stones.push(along(far, side, 1.6, .22, 3.4, .22, '#4a2f2a'));
			lamps.push(along(far, side, 3.4, 1.1));
		}
	}
	for (const side of [-8, 8]) {
		stones.push(along(gate, side, 0, 3.4, 3.4, 3.4, '#33343f'));
		for (const y of [11, 15]) lamps.push(along(gate, side * .62, y, 1.7));
	}
	blocks(islet, stones);
	hangLanterns(islet, lamps);
	const arch = new Group(),
		foot = along(gate, 0, 0);
	arch.position.set(foot.x, 0, foot.z);
	arch.rotation.y = turn;
	for (const side of [-8, 8]) place(arch, cylinder(.95, 1.2, 30, 12), red, side, 5, 0);
	place(arch, box(23, 1.7, 1.9), red, 0, 18.6, 0);
	place(arch, box(18, 1.3, 1.4), red, 0, 14, 0);
	place(arch, box(4.6, 3, 1), gold, 0, 16.3, 0);
	place(arch, box(24.4, .6, 2.6), gold, 0, 19.7, 0);
	place(arch, flyingEaves().scale(14, 3.4, 3), lambert('#b8261a', {...bothSides, emissive: '#48100a'}), 0, 20, 0);
	islet.add(arch);
	const {x: bx, z: bz, y} = BEACON;
	place(islet, cylinder(1.5, 2.5, 6, 8), lambert('#5b5a68', {flatShading: true}), bx, y + 3, bz);
	place(islet, cylinder(2.3, 1.4, 1.2, 8), lambert('#e0b184'), bx, y + 6.5, bz);
	const fire = hearthFire(islet, bx, y + 7, bz, 2);
	return {group: islet, update: (dt, time, lit) => fire(time, lit.islet)};
}

export const buildFarHearths = textures => [buildTeaRidge(textures), buildTidewatchIslet()];
