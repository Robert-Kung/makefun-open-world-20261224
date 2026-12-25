// What moves on this coast by itself: the little hill train and its steam, fishing boats with lamplit wakes, and
// paper kites. All of it leans, trails and drifts on the same wind vectors that carry the lantern.
import * as THREE from 'three';
import {bothSides, box, cone, createGlows, cylinder, glowing, lambert, place, sphere} from './model-workshop.js';
import {buildGeometry, DECK, mix, ramp, surfaceAt} from './world-terrain.js';
import {createPuffs, windAt} from './wind-layers-and-thermals.js';

const {PI, atan2, cos, hypot, sin} = Math;
const STEAM = 26;

/** The train shuttles over the viaduct, easing at each end. */
function trainAt(time) {
	const sweep = (time * .022 + .3) % 2;
	return mix(DECK.from - 1, DECK.to - 4, ramp(0, 1, sweep < 1 ? sweep : 2 - sweep));
}

function buildHillTrain() {
	const group = new THREE.Group(),
		train = new THREE.Group(),
		[red, cream, dark] = [lambert('#d23a2c', {emissive: '#3a0a06'}), lambert('#f9e6bd'), lambert('#7c2a27')];
	for (const x of [-9.4, -.6]) {
		place(train, box(8, 1.5, 2.6), red, x, 1.35, 0);
		place(train, box(7.8, 1.3, 2.5), cream, x, 2.7, 0);
		place(train, box(8.2, .35, 2.8), dark, x, 3.5, 0);
		for (const side of [-1.28, 1.28]) for (let i = -2; i <= 2; i++) place(train, box(1, .8, .06), glowing('#ffdc82'), x + i * 1.45, 2.75, side);
	}
	for (const [paint, x, y, ...size] of [[dark, 7.4, 1, 6.6, .9, 2.6], [red, 5.2, 2.6, 2.4, 2.7, 2.6], [cream, 5.2, 4.1, 3, .3, 3]]) place(train, box(...size), paint, x, y, 0);
	place(train, cylinder(1.05, 1.05, 4.2, 12).rotateZ(PI / 2), red, 8.5, 2.4, 0);
	place(train, cylinder(.55, .34, 1.7, 9), dark, 9.6, 4.1, 0);
	place(train, sphere(.42, 8, 6), glowing('#fff3c0'), 10.7, 2.6, 0);
	train.add(createGlows([{x: 11.2, y: 2.6, z: 0, size: 9, color: '#ffd36b', alpha: 1}, {x: -13.6, y: 2.6, z: 0, size: 4, color: '#ff5a30', alpha: .8}]));
	const steam = createPuffs(STEAM),
		white = new THREE.Color('#fffaf2');
	group.add(train, steam.points);
	return {
		group,
		update(dt, time, lit) {
			train.position.set(trainAt(time), DECK.y, DECK.z);
			const wind = windAt(train.position.x, DECK.y + 8, DECK.z, lit);
			for (let i = 0; i < STEAM; i++) {
				const age = (time * .2 + i / STEAM) % 1,
					seconds = age * 5;
				steam.set(i, trainAt(time - seconds) + 9.6 + wind.x * seconds * .5, DECK.y + 5 + seconds * 1.7, DECK.z + wind.z * seconds * .5 + sin(i * 2.4) * age, white, .9 * (1 - age), 2.4 + age * 7);
			}
			steam.commit();
		},
	};
}

function launchBoats() {
	const group = new THREE.Group(),
		wakeShape = buildGeometry({position: [[-2, 0, 1, -14, 0, 6, -15, 0, 3, -2, 0, 1, -15, 0, 3, -5, 0, 0, -2, 0, -1, -15, 0, -3, -14, 0, -6, -2, 0, -1, -5, 0, 0, -15, 0, -3], 3], color: [[0, 1, 1, 0, 1, 2, 0, 1, 1, 0, 2, 1].flatMap(v => Array(3).fill(v ? 0 : 1)), 3]}),
		foam = glowing('#ffd9a8', {vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, ...bothSides});
	const boats = [[-150, 70], [-96, 74], [-120, 30], [60, 78], [108, 136], [150, 20], [-60, 92]].map(([x, z], i) => {
		const boat = new THREE.Group();
		place(boat, cylinder(1.5, .8, 7, 6, 1).rotateZ(PI / 2).scale(1, .6, 1), lambert(i % 2 ? '#a5412c' : '#3d6f78'), 0, .3, 0);
		place(boat, box(2.4, 1.3, 1.8), lambert('#f0d6a4'), -.8, 1.6, 0);
		place(boat, cylinder(.08, .08, 6, 5), lambert('#6b4430'), 1, 3.6, 0);
		place(boat, new THREE.CircleGeometry(3.1, 5, .25, 1.9), lambert(i % 2 ? '#ffe2b0' : '#f08a4b', bothSides), .9, 2.2, 0).castShadow = false;
		const wake = new THREE.Mesh(wakeShape, foam);
		boat.add(wake, createGlows([{x: -2.4, y: 2, z: 0, size: 7, color: '#ffa040', alpha: .9}]));
		group.add(boat);
		return {boat, wake, x, z};
	});
	return {
		group,
		update(dt, time) {
			boats.forEach(({boat, wake, x, z}, i) => {
				const round = time * .1 + i * 1.3;
				boat.position.set(x + cos(round) * 9, sin(time * 1.1 + i * 2) * .16, z + sin(round) * 9);
				boat.rotation.set(0, -round - PI / 2, sin(time * .9 + i) * .05, 'YXZ');
				wake.position.y = .22 - boat.position.y;
				wake.scale.z = 1 + sin(time * 1.7 + i) * .12;
			});
		},
	};
}

/** Diamond kites on long strings: a stronger wind pulls them further out and lays them flatter. */
function flyKites() {
	const group = new THREE.Group(),
		sail = buildGeometry({position: [[0, 2.6, 0, 0, .6, 1.9, .3, 0, 0, 0, .6, -1.9, 0, 2.6, 0, .3, 0, 0, 0, .6, 1.9, 0, -3, 0, .3, 0, 0, .3, 0, 0, 0, -3, 0, 0, .6, -1.9], 3]});
	const kites = [[-153, 78, 34, '#ff4a2a'], [-77, 124, 30, '#ffc23a'], [27, 149, 14, '#37c9a4']].map(([x, z, up, color]) => {
		const kite = new THREE.Group();
		kite.add(new THREE.Mesh(sail, glowing(color, bothSides)));
		const bows = Array.from({length: 6}, (_, i) => place(kite, cone(.42, .9, 4), glowing(i % 2 ? '#fff0cf' : color), 0, -3.8 - i * 1.1, 0)),
			string = new THREE.Line(buildGeometry({position: [[0, 0, 0, 0, 0, 0], 3]}), new THREE.LineBasicMaterial({color: '#fff0cf'}));
		string.frustumCulled = false;
		group.add(kite, string);
		return {kite, bows, string, x, y: surfaceAt(x, z) + 1, z, up};
	});
	return {
		group,
		update(dt, time, lit) {
			kites.forEach(({kite, bows, string, x, y, z, up}, i) => {
				const wind = windAt(x, y + up, z, lit),
					pull = hypot(wind.x, wind.z);
				kite.position.set(x + wind.x * 1.8 + sin(time * .7 + i) * 1.4, y + up + sin(time * .9 + i * 2) * 1.2, z + wind.z * 1.8 + cos(time * .6 + i) * 1.4);
				kite.rotation.set(sin(time * 1.3 + i) * .22, -atan2(wind.z, wind.x), -.25 - pull * .05, 'YXZ');
				bows.forEach((bow, b) => bow.position.set(b * .16 * pull, bow.position.y, sin(time * 3.2 - b * .9 + i) * .16 * (b + 1)));
				const {position} = string.geometry.attributes;
				position.setXYZ(0, x, y, z);
				position.setXYZ(1, ...kite.position.toArray());
				position.needsUpdate = true;
			});
		},
	};
}

export const buildLivingCoast = () => [buildHillTrain(), launchBoats(), flyKites()];
