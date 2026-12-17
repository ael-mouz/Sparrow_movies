import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALL, type SeatInfo } from './seats';

/*
 * A stadium-seated auditorium, seen from the viewer's own seat. Units are metres.
 *
 * Built to draw the same on every graphics card, Windows ones included:
 * - the room's light is baked into vertex colours once, so the scene has no point lights;
 *   the only live lights are one soft fill and one directional "screen light" tinted by the film;
 * - every seat part is one instanced mesh (a handful of draw calls for the whole hall);
 * - no two surfaces share a plane, so nothing flickers.
 */
const SCREEN_W = 13;
const SCREEN_H = SCREEN_W * (9 / 16);
const SCREEN_BOTTOM = 1.7;
const SCREEN_CENTER = new THREE.Vector3(0, SCREEN_BOTTOM + SCREEN_H / 2, 0);
const GAZE = new THREE.Vector3(0, SCREEN_BOTTOM + SCREEN_H * 0.4, 0);
const SEAT_GAP = 0.95;
const AISLE = 1.4;
const ROW_DEPTH = 1.2;
const ROW_RISE = 0.36;
const FIRST_ROW_Z = 8;
const EYE = 1.12;
const ROOM_W = HALL.cols * SEAT_GAP + AISLE + 6;
const ROOM_D = FIRST_ROW_Z + HALL.rows * ROW_DEPTH + 3.5;
const ROOM_H = 12;

const rowFront = (row: number) => FIRST_ROW_Z + row * ROW_DEPTH - 0.6;

export const seatPosition = (row: number, col: number): [number, number, number] => {
  const half = HALL.cols / 2;
  const x = (col - (HALL.cols - 1) / 2) * SEAT_GAP + (col >= half ? AISLE / 2 : -AISLE / 2);
  return [x, row * ROW_RISE, FIRST_ROW_Z + row * ROW_DEPTH];
};

const eyeOf = (seat: { row: number; col: number }) => {
  const [x, y, z] = seatPosition(seat.row, seat.col);
  return new THREE.Vector3(x, y + EYE, z + 0.05);
};

/* ---------- baked light ---------- */

const WARM = new THREE.Color('#ffb46a');
const SCREEN_GLOW = new THREE.Color('#b9c6d6');
const sconceSpots = (() => {
  const zs = [0.3, 0.55, 0.8].map((f) => FIRST_ROW_Z * 0.6 + f * (ROOM_D - FIRST_ROW_Z * 0.6));
  return [-1, 1].flatMap((side) => zs.map((z) => new THREE.Vector3(side * (ROOM_W / 2 - 0.2), 2.6 + (z - FIRST_ROW_Z) * (ROW_RISE / ROW_DEPTH), z)));
})();

/** Paints each vertex with the light it would get from the wall sconces, the aisle and the screen. */
function bake(geometry: THREE.BufferGeometry, base: THREE.ColorRepresentation, matrix?: THREE.Matrix4) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (matrix) g.applyMatrix4(matrix);
  g.computeVertexNormals();
  const pos = g.attributes.position!;
  const nor = g.attributes.normal!;
  const colors = new Float32Array(pos.count * 3);
  const albedo = new THREE.Color(base);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const d = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    c.setRGB(0.07, 0.055, 0.05); // what bounces round a dark room
    for (const s of sconceSpots) {
      d.subVectors(s, p);
      const dist = d.length();
      const facing = Math.max(0, n.dot(d.normalize())) * 0.8 + 0.2;
      c.add(WARM.clone().multiplyScalar((1.6 * facing) / (1 + dist * dist * 0.35)));
    }
    // the screen washes the front of the room
    d.subVectors(SCREEN_CENTER, p);
    const sd = d.length();
    const sf = Math.max(0, n.dot(d.normalize()));
    c.add(SCREEN_GLOW.clone().multiplyScalar((9 * sf) / (4 + sd * sd * 0.12)));
    // the floor near the aisle catches the step lights
    if (Math.abs(p.x) < AISLE && p.z > FIRST_ROW_Z - 1 && n.y > 0.5) c.add(WARM.clone().multiplyScalar(0.25 / (1 + p.x * p.x * 4)));
    colors.set([c.r * albedo.r, c.g * albedo.g, c.b * albedo.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/* the light is already in the colours; the film only tints the whole room a little */
const baked = new THREE.MeshBasicMaterial({ vertexColors: true });
const tint = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);

/** The whole room, walls to ceiling, as one mesh with its light already in it. */
function Room() {
  const geometry = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    const at = (x: number, y: number, z: number, ry = 0, rx = 0) =>
      m.clone().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1));
    const W = ROOM_W - 0.04; // stays inside the side walls, so nothing shares their plane

    // floor before the first row, then one solid step per row, each its own depth
    parts.push(bake(new THREE.BoxGeometry(W, 0.1, rowFront(0)), '#4a3226', at(0, -0.05, rowFront(0) / 2)));
    for (let r = 0; r < HALL.rows; r++) {
      const top = r * ROW_RISE;
      const depth = r === HALL.rows - 1 ? ROOM_D - rowFront(r) : ROW_DEPTH;
      parts.push(bake(new THREE.BoxGeometry(W, top + 0.1, depth), r % 2 ? '#4f3528' : '#553a2b', at(0, (top - 0.1) / 2, rowFront(r) + depth / 2)));
    }
    // stage under the screen
    parts.push(bake(new THREE.BoxGeometry(SCREEN_W + 4, 0.9, 2.4), '#2a1c16', at(0, 0.45, 1.25)));
    // side walls of slatted walnut, with the panels standing proud of them
    for (const side of [-1, 1]) {
      parts.push(bake(new THREE.PlaneGeometry(ROOM_D, ROOM_H), '#6b4a34', at(side * (ROOM_W / 2), ROOM_H / 2, ROOM_D / 2, -side * (Math.PI / 2))));
      for (let i = 0; i < 26; i++) {
        const z = 2.2 + i * ((ROOM_D - 3) / 26);
        parts.push(bake(new THREE.BoxGeometry(0.09, ROOM_H - 2, 0.16), i % 2 ? '#8a5e40' : '#7a5339', at(side * (ROOM_W / 2 - 0.06), ROOM_H / 2 + 0.6, z)));
      }
    }
    // ceiling, back wall, the wall behind the screen
    parts.push(bake(new THREE.PlaneGeometry(ROOM_W, ROOM_D), '#1f1611', at(0, ROOM_H, ROOM_D / 2, 0, Math.PI / 2)));
    parts.push(bake(new THREE.PlaneGeometry(ROOM_W, ROOM_H), '#3c2a20', at(0, ROOM_H / 2, ROOM_D, Math.PI)));
    parts.push(bake(new THREE.PlaneGeometry(ROOM_W, ROOM_H), '#120d0b', at(0, ROOM_H / 2, -0.3)));
    // the black masking round the picture, just behind it
    parts.push(bake(new THREE.PlaneGeometry(SCREEN_W + 0.8, SCREEN_H + 0.8), '#080606', at(0, SCREEN_CENTER.y, -0.05)));
    // velvet curtains, folded
    for (const side of [-1, 1]) {
      const c = new THREE.PlaneGeometry(3.2, ROOM_H - 0.6, 40, 1);
      const p = c.attributes.position!;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 7) * 0.12 + Math.sin(p.getX(i) * 2.3) * 0.08);
      parts.push(bake(c, '#8e2a2c', at(side * (SCREEN_W / 2 + 1.8), (ROOM_H - 0.6) / 2, 0.5)));
    }
    return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <mesh geometry={geometry} material={baked} />
      {/* things that give light, drawn unlit */}
      {sconceSpots.map((s) => (
        <mesh key={`${s.x}${s.z}`} position={[s.x + Math.sign(-s.x) * 0.06, s.y, s.z]}>
          <boxGeometry args={[0.08, 0.42, 0.18]} />
          <meshBasicMaterial color="#ffd9a3" toneMapped={false} />
        </mesh>
      ))}
      {Array.from({ length: HALL.rows }, (_, r) => (
        <mesh key={r} position={[0, r * ROW_RISE + 0.012, rowFront(r) + 0.04]}>
          <boxGeometry args={[AISLE * 0.7, 0.02, 0.04]} />
          <meshBasicMaterial color="#d9a95b" toneMapped={false} />
        </mesh>
      ))}
      {([-1, 1] as const).map((side) => (
        <mesh key={side} position={[side * (ROOM_W / 2 - 1.6), HALL.rows * ROW_RISE + 2.5, ROOM_D - 0.02]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.7, 0.24]} />
          <meshBasicMaterial color="#3fd98a" toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, HALL.rows * ROW_RISE + 3.6, ROOM_D - 0.02]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.7, 0.45]} />
        <meshBasicMaterial color="#fff3dc" toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ---------- seats ---------- */

const seatParts = (() => {
  const cushion = new RoundedBoxGeometry(0.74, 0.16, 0.56, 2, 0.05).translate(0, 0.42, -0.02);
  const back = new RoundedBoxGeometry(0.74, 0.82, 0.14, 2, 0.05).rotateX(0.16).translate(0, 0.86, 0.3);
  const arms = mergeGeometries(
    [-0.43, 0.43].flatMap((dx) => [
      new THREE.BoxGeometry(0.08, 0.5, 0.5).translate(dx, 0.3, 0.02),
      new RoundedBoxGeometry(0.12, 0.08, 0.6, 2, 0.03).translate(dx, 0.6, 0.02).toNonIndexed(),
    ].map((g) => (g.index ? g.toNonIndexed() : g))),
  );
  const person = mergeGeometries([
    new THREE.CapsuleGeometry(0.21, 0.42, 4, 10).translate(0, 0.92, 0.12).toNonIndexed(),
    new THREE.SphereGeometry(0.13, 16, 12).translate(0, 1.48, 0.09).toNonIndexed(),
  ]);
  return { upholstery: mergeGeometries([cushion.toNonIndexed(), back.toNonIndexed()]), arms, person };
})();

const SEAT_COLORS = { free: '#9b2f31', taken: '#5b2224', mine: '#d9a95b', hover: '#e8c17f' } as const;

function Seats({ seats, onSelect, names }: { seats: SeatInfo[]; onSelect?: (s: SeatInfo) => void; names?: Map<string, string> }) {
  const upholstery = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const people = useRef<THREE.InstancedMesh>(null);
  const [hover, setHover] = useState<number | null>(null);
  // your own seat is under you, not in front of your eyes
  const shown = useMemo(() => seats.filter((s) => s.state !== 'mine'), [seats]);
  const taken = useMemo(() => shown.filter((s) => s.state === 'taken'), [shown]);
  const material = useMemo(() => new THREE.MeshLambertMaterial(), []);
  const dark = useMemo(() => new THREE.MeshLambertMaterial({ color: '#2a1d17' }), []);
  const silhouette = useMemo(() => new THREE.MeshLambertMaterial({ color: '#120d0b' }), []);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const place = (s: SeatInfo) => {
      const [x, y, z] = seatPosition(s.row, s.col);
      q.setFromEuler(new THREE.Euler(0, Math.atan2(x, z) * 0.6, 0));
      return m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    };
    shown.forEach((s, i) => {
      const mat = place(s);
      upholstery.current?.setMatrixAt(i, mat);
      arms.current?.setMatrixAt(i, mat);
      const key = i === hover && s.state === 'free' && onSelect ? 'hover' : s.state;
      upholstery.current?.setColorAt(i, new THREE.Color(SEAT_COLORS[key as keyof typeof SEAT_COLORS]));
    });
    taken.forEach((s, i) => people.current?.setMatrixAt(i, place(s)));
    for (const mesh of [upholstery.current, arms.current, people.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [shown, taken, hover, onSelect]);

  const pick = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? undefined : shown[e.instanceId]);

  return (
    <group>
      <instancedMesh
        ref={upholstery}
        args={[seatParts.upholstery, material, shown.length]}
        onPointerMove={(e) => {
          const s = pick(e);
          const next = s && s.state === 'free' && onSelect ? e.instanceId! : null;
          if (next !== hover) {
            setHover(next);
            document.body.style.cursor = next === null ? '' : 'pointer';
          }
        }}
        onPointerOut={() => {
          setHover(null);
          document.body.style.cursor = '';
        }}
        onClick={(e) => {
          // a drag to look around is not a click on a seat
          const s = pick(e);
          if (e.delta > 6 || !s || s.state !== 'free' || !onSelect) return;
          e.stopPropagation();
          onSelect(s);
        }}
      />
      <instancedMesh ref={arms} args={[seatParts.arms, dark, shown.length]} raycast={() => null} />
      <instancedMesh ref={people} args={[seatParts.person, silhouette, Math.max(1, taken.length)]} count={taken.length} raycast={() => null} />
      {names && taken.map((s) => names.get(`${s.row}-${s.col}`) && <NameTag key={`${s.row}-${s.col}`} seat={s} name={names.get(`${s.row}-${s.col}`)!} />)}
    </group>
  );
}

/** A small round tag over a friend's head with their initial. */
function NameTag({ seat, name }: { seat: SeatInfo; name: string }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
    g.fillStyle = `hsl(${18 + (h % 40)} 55% 68%)`;
    g.beginPath();
    g.arc(64, 64, 60, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#15100c';
    g.font = '600 64px Epilogue Variable, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name.slice(0, 1).toUpperCase(), 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [name]);
  useEffect(() => () => texture.dispose(), [texture]);
  const [x, y, z] = seatPosition(seat.row, seat.col);
  return (
    <sprite position={[x, y + 1.25, z]} scale={[0.26, 0.26, 1]}>
      <spriteMaterial map={texture} toneMapped={false} depthWrite={false} />
    </sprite>
  );
}

/* ---------- the screen and its light ---------- */

function Screen({ video, poster, dim }: { video: HTMLVideoElement | null; poster?: string | null; dim?: boolean }) {
  const [still, setStill] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!poster || video) return;
    let alive = true;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(poster, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      if (alive) setStill(t);
      else t.dispose();
    });
    return () => {
      alive = false;
    };
  }, [poster, video]);
  useEffect(() => () => still?.dispose(), [still]);

  const texture = useMemo(() => {
    if (!video) return null;
    const t = new THREE.VideoTexture(video);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return t;
  }, [video]);
  useEffect(() => () => texture?.dispose(), [texture]);

  const light = useRef<THREE.DirectionalLight>(null);
  const sampler = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    return c.getContext('2d', { willReadFrequently: true });
  }, []);
  // everything the frame loop changes lives in one ref, never in render values
  const live = useRef({ next: 0, color: SCREEN_GLOW.clone(), goal: SCREEN_GLOW.clone(), texture: null as THREE.VideoTexture | null, house: 1 });
  const fill = useRef<THREE.HemisphereLight>(null);
  useEffect(() => {
    live.current.texture = texture;
  }, [texture]);

  useFrame((state, dt) => {
    const { color, goal, texture: tex } = live.current;
    // some browsers stop announcing frames of a video nobody "sees": ask for the frame ourselves
    if (tex && video && video.readyState >= 2) tex.needsUpdate = true;
    if (video && sampler && state.clock.elapsedTime > live.current.next && video.readyState >= 2) {
      live.current.next = state.clock.elapsedTime + 0.25;
      try {
        sampler.drawImage(video, 0, 0, 4, 4);
        const d = sampler.getImageData(0, 0, 4, 4).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i]!;
          g += d[i + 1]!;
          b += d[i + 2]!;
        }
        goal.setRGB(r / 4080, g / 4080, b / 4080, THREE.SRGBColorSpace);
      } catch {
        // a frame that can't be read keeps the last colour
      }
    }
    color.lerp(goal, Math.min(1, dt * 4));
    // the house lights fade over about three seconds when the film starts, and come back when it stops
    live.current.house += ((dim ? 0 : 1) - live.current.house) * Math.min(1, dt * 0.9);
    const house = live.current.house;
    const level = (color.r + color.g + color.b) / 3;
    if (light.current) {
      light.current.color.copy(color);
      // with the lights down the screen is the only light, so it throws further
      light.current.intensity = (0.5 + 1.4 * level) * (1 + (1 - house) * 0.6);
    }
    if (fill.current) fill.current.intensity = 0.06 + 0.49 * house;
    tint.copy(WHITE).lerp(color.clone().multiplyScalar(1 / Math.max(0.2, Math.max(color.r, color.g, color.b))), 0.3 + (1 - house) * 0.5);
    // lights up: the baked room; lights down: only what bounces off the screen
    baked.color.copy(tint).multiplyScalar(house * (0.85 + level * 0.5) + (1 - house) * (0.07 + level * 0.55));
  });

  const map = texture ?? still;
  return (
    <group>
      <mesh position={[SCREEN_CENTER.x, SCREEN_CENTER.y, 0]}>
        <planeGeometry args={[SCREEN_W, SCREEN_H]} />
        {map ? <meshBasicMaterial key={map.uuid} map={map} toneMapped={false} /> : <meshBasicMaterial key="blank" color="#2a2622" toneMapped={false} />}
      </mesh>
      <directionalLight ref={light} position={[0, SCREEN_CENTER.y, 0.5]} target-position={[0, 1, ROOM_D]} />
      <hemisphereLight ref={fill} args={['#6a5040', '#1a120e', 0.55]} />
    </group>
  );
}

/* ---------- looking around from the seat ---------- */

function Look({ eye, idle }: { eye: THREE.Vector3; idle?: boolean }) {
  const dom = useThree((s) => s.gl.domElement);
  const yaw = useRef(0);
  const pitch = useRef(0);
  const goal = useRef({ yaw: 0, pitch: 0, fov: 58 });
  const pos = useRef(eye.clone());

  useEffect(() => {
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      dom.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const k = 0.0042 * (goal.current.fov / 58);
      // a neck turns about 80 degrees each way
      goal.current.yaw = THREE.MathUtils.clamp(goal.current.yaw + (e.clientX - drag.x) * k, -1.4, 1.4);
      goal.current.pitch = THREE.MathUtils.clamp(goal.current.pitch + (e.clientY - drag.y) * k, -0.6, 0.55);
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = () => {
      drag = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      goal.current.fov = THREE.MathUtils.clamp(goal.current.fov + e.deltaY * 0.03, 34, 70);
    };
    const reset = () => {
      goal.current = { yaw: 0, pitch: 0, fov: 58 };
    };
    dom.addEventListener('pointerdown', down);
    dom.addEventListener('pointermove', move);
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', wheel, { passive: false });
    dom.addEventListener('dblclick', reset);
    return () => {
      dom.removeEventListener('pointerdown', down);
      dom.removeEventListener('pointermove', move);
      dom.removeEventListener('pointerup', up);
      dom.removeEventListener('pointercancel', up);
      dom.removeEventListener('wheel', wheel);
      dom.removeEventListener('dblclick', reset);
    };
  }, [dom]);

  const base = useMemo(() => new THREE.PerspectiveCamera(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame((state, dt) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    const k = 1 - Math.exp(-dt * 9);
    pos.current.lerp(eye, 1 - Math.exp(-dt * 3));
    // with nobody touching it, the idle view drifts slowly like someone glancing round
    const drift = idle ? Math.sin(state.clock.elapsedTime * 0.18) * 0.1 : 0;
    yaw.current += (goal.current.yaw + drift - yaw.current) * k;
    pitch.current += (goal.current.pitch - pitch.current) * k;
    // a narrow frame keeps the same side-to-side view as a wide one, so the screen stays whole
    const aspect = camera.aspect || 16 / 9;
    const fit = aspect < 1.7 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(goal.current.fov / 2)) * (1.7 / aspect))) : goal.current.fov;
    const fov = Math.min(fit, 88);
    camera.fov += (fov - camera.fov) * k;
    camera.updateProjectionMatrix();
    camera.position.copy(pos.current);
    base.position.copy(pos.current);
    base.lookAt(GAZE);
    camera.quaternion.copy(base.quaternion);
    camera.rotateOnWorldAxis(up, yaw.current);
    camera.rotateX(pitch.current);
  });
  return null;
}

export interface Hall3DProps {
  video: HTMLVideoElement | null;
  seats: SeatInfo[];
  /** where the viewer sits */
  viewer?: { row: number; col: number };
  onSelectSeat?: (s: SeatInfo) => void;
  /** who sits where, "row-col" to a name, for the tags over friends' heads */
  names?: Map<string, string>;
  /** a still for the screen when no film plays */
  poster?: string | null;
  idle?: boolean;
  /** the film is playing: the house lights go down */
  dim?: boolean;
}

export default function Hall3D({ video, seats, viewer = { row: 4, col: 5 }, onSelectSeat, names, poster, idle, dim }: Hall3DProps) {
  const eye = useMemo(() => eyeOf(viewer), [viewer]);
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  return (
    <Canvas
      camera={{ position: eye.toArray(), fov: 58, near: 0.1, far: 80 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, powerPreference: 'default', alpha: false }}
      flat
      className="touch-none"
      aria-hidden="true"
    >
      <color attach="background" args={['#070504']} />
      <fog attach="fog" args={['#070504', 34, 64]} />
      <Screen video={video} poster={poster} dim={dim} />
      <Room />
      <Seats seats={seats} onSelect={onSelectSeat} names={names} />
      <Look eye={eye} idle={idle} />
    </Canvas>
  );
}
