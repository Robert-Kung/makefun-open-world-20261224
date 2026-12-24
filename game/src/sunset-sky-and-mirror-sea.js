// The evening itself: a gradient sky with streaked clouds and a sinking sun, blue ridges beyond the map, the
// light on the land, and water that truly mirrors the scene (one low-resolution reflected pass shared by the
// rippled sea and the still salt pans), with shallows and surf drawn from the terrain's own depth.
import * as THREE from 'three';
import { buildGeometry, mix, SALT, valueNoise, WORLD_HALF } from './world-terrain.js';

const SUN_BEARING = 0.13;
export const LIGHT_FROM = new THREE.Vector3(0.42, 0.5, 0.76).normalize();
export const HAZE = '#eaa27c';

const color = (hex) => ({ value: new THREE.Color(hex) });
const SKY_GLSL = `
	uniform vec3 sunDirection;
	uniform float dusk;
	uniform vec3 horizonColor;
	uniform vec3 coralColor;
	uniform vec3 skyColor;
	uniform vec3 zenithColor;
	float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
	float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
	vec3 skyGradient(vec3 dir) {
		float up = max(dir.y, 0.0);
		float toSun = max(0.0, dot(normalize(vec3(dir.x, 0.0, dir.z) + 1e-5), normalize(vec3(sunDirection.x, 0.0, sunDirection.z))));
		vec3 low = mix(horizonColor, vec3(1.0, 0.72, 0.36), pow(toSun, 5.0) * 0.55);
		vec3 c = mix(low, coralColor, smoothstep(0.015, 0.15, up));
		c = mix(c, skyColor, smoothstep(0.1, 0.34, up));
		c = mix(c, zenithColor, smoothstep(0.3, 0.85, up));
		c += vec3(1.0, 0.5, 0.16) * pow(max(dot(dir, sunDirection), 0.0), 14.0) * 0.42;
		return c * mix(1.0, 0.62, dusk * dusk);
	}`;

function skyUniforms(sunDirection) {
	return { sunDirection: { value: sunDirection }, dusk: { value: 0 }, horizonColor: color('#f6b06c'), coralColor: color('#dc7553'), skyColor: color('#3d6591'), zenithColor: color('#1b3258') };
}

function createSkyDome(uniforms) {
	const material = new THREE.ShaderMaterial({
		uniforms,
		side: THREE.BackSide,
		depthWrite: false,
		vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
		fragmentShader: `${SKY_GLSL}
			varying vec3 vDir;
			void main() {
				vec3 dir = normalize(vDir);
				vec3 c = skyGradient(dir);
				float bearing = atan(dir.z, dir.x);
				vec2 p = vec2(bearing * 3.2, dir.y * 26.0);
				float streak = noise(p) * 0.55 + noise(p * vec2(2.3, 2.1) + 7.0) * 0.3 + noise(p * vec2(5.0, 4.2)) * 0.15;
				float edge = 0.56 - 0.1 * smoothstep(0.05, 0.2, dir.y);
				float cloud = smoothstep(edge, edge + 0.07, streak) * smoothstep(0.03, 0.09, dir.y) * (1.0 - smoothstep(0.42, 0.62, dir.y));
				float under = smoothstep(edge, edge + 0.2, streak);
				float sunSide = pow(max(dot(dir, sunDirection), 0.0), 3.0);
				vec3 cloudColor = mix(vec3(1.0, 0.56, 0.32), vec3(0.62, 0.3, 0.33), under) + vec3(0.35, 0.24, 0.1) * sunSide;
				c = mix(c, cloudColor * mix(1.0, 0.7, dusk), cloud * 0.72);
				float disc = dot(dir, sunDirection);
				c = mix(c, vec3(1.0, 0.8, 0.36), smoothstep(0.9989, 0.9991, disc));
				gl_FragColor = vec4(c, 1.0);
				#include <colorspace_fragment>
			}`,
	});
	const dome = new THREE.Mesh(new THREE.SphereGeometry(1900, 48, 32), material);
	dome.renderOrder = -10;
	dome.frustumCulled = false;
	return dome;
}

function createFarRidges() {
	const group = new THREE.Group();
	for (const [radius, tall, from, to, hex, seed] of [[1500, 170, -2.9, -0.62, '#b9748a', 3], [1250, 120, -2.7, -0.86, '#8d6484', 11], [1400, 74, 0.72, 1.7, '#c07b78', 23], [1550, 40, -0.16, 0.0, '#d98f70', 31]]) {
		const position = [];
		const index = [];
		const count = 90;
		for (let i = 0; i <= count; i += 1) {
			const bearing = mix(from, to, i / count);
			const ends = Math.min(1, Math.min(i, count - i) / 16);
			const peak = tall * ends * (0.35 + 0.65 * (valueNoise(i / 7 + seed, seed) * 0.7 + valueNoise(i / 2.6, seed) * 0.3));
			const [x, z] = [Math.cos(bearing) * radius, Math.sin(bearing) * radius];
			position.push(x, -4, z, x, peak, z);
			if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
		}
		const ridge = new THREE.Mesh(buildGeometry({ position: [position, 3] }, index), new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, fog: false }));
		ridge.renderOrder = -9;
		group.add(ridge);
	}
	return group;
}

function waterMaterial(sky, shared, still) {
	return new THREE.ShaderMaterial({
		uniforms: { ...sky, ...shared, still: { value: still }, deepColor: color(still ? '#c98f86' : '#1a6076'), shallowColor: color(still ? '#c98f86' : '#4fb8a8') },
		vertexShader: 'uniform mat4 mirrorMatrix; varying vec3 vWorld; varying vec4 vMirror; void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vMirror = mirrorMatrix * world; gl_Position = projectionMatrix * viewMatrix * world; }',
		fragmentShader: `${SKY_GLSL}
			uniform sampler2D mirror;
			uniform sampler2D depthMap;
			uniform float time;
			uniform float still;
			uniform vec3 deepColor;
			uniform vec3 shallowColor;
			varying vec3 vWorld;
			varying vec4 vMirror;
			void main() {
				vec3 toEye = cameraPosition - vWorld;
				float far = length(toEye);
				toEye /= far;
				vec2 p = vWorld.xz;
				vec2 ripple = vec2(noise(p * 0.32 + time * 0.5) + noise(p * 0.9 - time * 0.7) * 0.5, noise(p * 0.3 - time * 0.45 + 9.0) + noise(p * 0.8 + time * 0.6 + 4.0) * 0.5) - 0.75;
				float calm = mix(1.0, 0.07, still);
				vec3 normal = normalize(vec3(ripple.x * 0.22 * calm, 1.0, ripple.y * 0.22 * calm));
				vec2 span = p / ${(WORLD_HALF * 2).toFixed(1)} + 0.5;
				float inside = step(0.0, span.x) * step(span.x, 1.0) * step(0.0, span.y) * step(span.y, 1.0);
				float depth = mix(16.0, texture2D(depthMap, span).r, inside);
				vec3 body = mix(shallowColor, deepColor, smoothstep(0.2, 6.5, depth + ripple.x));
				body *= 0.9 + 0.22 * noise(p * vec2(0.05, 0.11) + time * 0.05);
				vec2 mirrorUv = vMirror.xy / vMirror.w + ripple * vec2(0.012, 0.05) * calm;
				vec3 image = texture2D(mirror, clamp(mirrorUv, 0.002, 0.998)).rgb;
				float graze = pow(1.0 - max(dot(toEye, normal), 0.0), 2.6);
				vec3 c = mix(body, image, mix(0.1 + 0.62 * graze, 0.55 + 0.4 * graze, still));
				vec3 bounce = reflect(-toEye, normal);
				float glint = pow(max(dot(bounce, sunDirection), 0.0), 60.0);
				float sparkle = smoothstep(0.62, 0.95, noise(p * vec2(1.7, 0.6) + time * 0.9)) * exp(-far * 0.004);
				c += vec3(1.0, 0.66, 0.3) * (glint * 0.6 + pow(max(dot(bounce, sunDirection), 0.0), 9.0) * sparkle * 0.55) * (1.0 - still) * (1.0 - dusk * 0.5);
				float alpha = 1.0;
				if (still < 0.5) {
					float wash = depth + (noise(p * 0.35) - 0.5) * 0.8;
					float ring = smoothstep(0.75, 0.98, sin(wash * 3.6 + time * 0.9)) * (1.0 - smoothstep(0.6, 2.6, wash)) * step(0.35, noise(p * 0.5 + 3.0));
					float lap = depth + (noise(p * 0.8 + time * 0.12) - 0.5) * 0.5 + sin(time * 0.8 + p.x * 0.05) * 0.08;
					float edge = smoothstep(0.15, 0.6, lap) * (1.0 - smoothstep(0.6, 1.3, lap));
					c = mix(c, vec3(1.0, 0.93, 0.82), clamp(edge * 0.8 + ring * 0.6, 0.0, 0.9) * inside);
					// The sea thins to nothing where it meets the sand, so no hard waterline is ever cut.
					alpha = mix(1.0, smoothstep(0.1, 0.75, lap), inside);
				}
				float haze = 1.0 - exp(-pow(far * 0.00125, 2.0));
				c = mix(c, skyGradient(normalize(vec3(-toEye.x, 0.004, -toEye.z))), haze);
				gl_FragColor = vec4(c, alpha);
				#include <colorspace_fragment>
			}`,
		transparent: !still,
	});
}

function createMirror(renderer, scene) {
	const target = new THREE.WebGLRenderTarget(768, 480, { type: THREE.HalfFloatType, samples: 0 });
	const camera = new THREE.PerspectiveCamera();
	const matrix = new THREE.Matrix4();
	const plane = new THREE.Plane();
	const clip = new THREE.Vector4();
	const q = new THREE.Vector4();
	const ahead = new THREE.Vector3();
	const level = new THREE.Vector3();
	function render(view, height, hidden) {
		view.updateMatrixWorld();
		view.getWorldDirection(ahead);
		camera.position.set(view.position.x, 2 * height - view.position.y, view.position.z);
		camera.up.set(0, 1, 0);
		camera.lookAt(camera.position.x + ahead.x, camera.position.y - ahead.y, camera.position.z + ahead.z);
		camera.updateMatrixWorld();
		camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
		camera.projectionMatrix.copy(view.projectionMatrix);
		matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
		plane.setFromNormalAndCoplanarPoint(level.set(0, 1, 0), ahead.set(0, height - 0.05, 0)).applyMatrix4(camera.matrixWorldInverse);
		clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
		const e = camera.projectionMatrix.elements;
		q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
		clip.multiplyScalar(2 / clip.dot(q));
		e[2] = clip.x;
		e[6] = clip.y;
		e[10] = clip.z + 1;
		e[14] = clip.w;
		camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
		for (const thing of hidden) thing.visible = false;
		const shadows = renderer.shadowMap.autoUpdate;
		renderer.shadowMap.autoUpdate = false;
		renderer.setRenderTarget(target);
		renderer.clear();
		renderer.render(scene, camera);
		renderer.setRenderTarget(null);
		renderer.shadowMap.autoUpdate = shadows;
		for (const thing of hidden) thing.visible = true;
	}
	return { texture: target.texture, matrix, render };
}

export function createEvening(renderer, scene, depthMap) {
	const sunDirection = new THREE.Vector3();
	const sky = skyUniforms(sunDirection);
	const dome = createSkyDome(sky);
	const ridges = createFarRidges();
	scene.fog = new THREE.FogExp2(HAZE, 0.0013);
	const sunlight = new THREE.DirectionalLight('#ffc48a', 3.7);
	sunlight.position.copy(LIGHT_FROM).multiplyScalar(500);
	sunlight.castShadow = true;
	sunlight.shadow.mapSize.set(4096, 4096);
	Object.assign(sunlight.shadow.camera, { left: -330, right: 330, top: 250, bottom: -250, near: 100, far: 1000 });
	sunlight.shadow.bias = -0.0006;
	sunlight.shadow.normalBias = 0.5;
	const skylight = new THREE.HemisphereLight('#a9bbe6', '#d98d6a', 1.9);
	const mirror = createMirror(renderer, scene);
	const shared = { mirror: { value: mirror.texture }, mirrorMatrix: { value: mirror.matrix }, depthMap: { value: depthMap }, time: { value: 0 } };
	const sea = new THREE.Mesh(new THREE.CircleGeometry(2600, 64).rotateX(-Math.PI / 2), waterMaterial(sky, shared, 0));
	sea.frustumCulled = false;
	sea.renderOrder = -1;
	const pans = new THREE.Mesh(new THREE.PlaneGeometry(SALT.halfX * 2, SALT.halfZ * 2).rotateX(-Math.PI / 2).translate(SALT.x, SALT.water, SALT.z), waterMaterial(sky, shared, 1));
	scene.add(dome, ridges, sunlight, sunlight.target, skylight, sea, pans);
	const fogWarm = new THREE.Color(HAZE);
	const fogLate = new THREE.Color('#8e5f77');

	function update(time, dusk, camera) {
		const height = mix(0.15, 0.012, dusk);
		sunDirection.set(Math.cos(SUN_BEARING), height, Math.sin(SUN_BEARING)).normalize();
		sky.dusk.value = dusk;
		shared.time.value = time;
		sunlight.intensity = mix(3.7, 2, dusk * dusk);
		skylight.intensity = mix(2.3, 1.8, dusk);
		scene.fog.color.lerpColors(fogWarm, fogLate, dusk * dusk * 0.8);
		dome.position.set(camera.position.x, 0, camera.position.z);
		ridges.position.set(camera.position.x * 0.6, 0, camera.position.z * 0.6);
	}
	function reflect(camera, hidden) {
		const nearPans = Math.hypot(camera.position.x - SALT.x, camera.position.z - SALT.z) < 95;
		mirror.render(camera, nearPans ? SALT.water : 0, [sea, pans, ...hidden]);
	}
	return { update, reflect, sunlight };
}
