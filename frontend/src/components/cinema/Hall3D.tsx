import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { HALL, type SeatInfo } from './seats';

/*
 * A stadium-seated auditorium, seen from the viewer's own seat. Units are metres.
 * The camera never leaves the seat: dragging turns the head, like looking around a real room.
 */
const SCREEN_W = 13;
const SCREEN_H = SCREEN_W * (9 / 16);
const SCREEN_BOTTOM = 1.7;
const SCREEN_CENTER = new THREE.Vector3(0, SCREEN_BOTTOM + SCREEN_H / 2, 0);
/* where eyes rest: a little under the middle of the picture, so the rows ahead show too */
const GAZE = new THREE.Vector3(0, SCREEN_BOTTOM + SCREEN_H * 0.38, 0);
const SEAT_GAP = 0.95;
const AISLE = 1.4;
const ROW_DEPTH = 1.2;
const ROW_RISE = 0.36;
const FIRST_ROW_Z = 8;
const EYE = 1.12; // seated eye height above the row's floor
const ROOM_W = HALL.cols * SEAT_GAP + AISLE + 6;
const ROOM_D = FIRST_ROW_Z + HALL.rows * ROW_DEPTH + 3.5;
const ROOM_H = 12;

const seatPosition = (row: number, col: number): [number, number, number] => {
  const half = HALL.cols / 2;
  const x = (col - (HALL.cols - 1) / 2) * SEAT_GAP + (col >= half ? AISLE / 2 : -AISLE / 2);
  // rows bend gently towards the screen
  const z = FIRST_ROW_Z + row * ROW_DEPTH + Math.pow(x / (ROOM_W / 2), 2) * -0.9;
  return [x, row * ROW_RISE, z];
};

const eyeOf = (seat: { row: number; col: number }) => {
  const [x, y, z] = seatPosition(seat.row, seat.col);
  return new THREE.Vector3(x, y + EYE, z + 0.05);
};

/* geometry and materials are shared by every seat */
const geo = {
  cushion: new RoundedBoxGeometry(0.74, 0.16, 0.56, 3, 0.06),
  back: new RoundedBoxGeometry(0.74, 0.82, 0.14, 3, 0.06),
  arm: new RoundedBoxGeometry(0.12, 0.08, 0.6, 2, 0.03),
  armPost: new THREE.BoxGeometry(0.08, 0.5, 0.5),
  body: new THREE.CapsuleGeometry(0.21, 0.42, 4, 10),
  head: new THREE.SphereGeometry(0.13, 16, 12),
};
const mat = {
  free: new THREE.MeshStandardMaterial({ color: '#9a2f50', roughness: 0.8 }),
  hover: new THREE.MeshStandardMaterial({ color: '#ffb547', roughness: 0.6, emissive: '#7a4a10', emissiveIntensity: 0.4 }),
  taken: new THREE.MeshStandardMaterial({ color: '#5e2a3e', roughness: 0.9 }),
  mine: new THREE.MeshStandardMaterial({ color: '#a8743a', roughness: 0.7 }),
  arm: new THREE.MeshStandardMaterial({ color: '#2a2230', roughness: 0.45, metalness: 0.3 }),
  person: new THREE.MeshStandardMaterial({ color: '#0d0a10', roughness: 1 }),
};

function Seat({ seat, onSelect }: { seat: SeatInfo; onSelect?: (s: SeatInfo) => void }) {
  const [hover, setHover] = useState(false);
  const [x, y, z] = seatPosition(seat.row, seat.col);
  const selectable = !!onSelect && seat.state === 'free';
  const material = hover && selectable ? mat.hover : mat[seat.state];
  // seats turn a little to face the middle of the screen
  const turn = Math.atan2(x, z) * 0.6;
  return (
    <group
      position={[x, y, z]}
      rotation={[0, turn, 0]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        // a drag to look around is not a click on a seat
        if (e.delta > 6 || !selectable) return;
        e.stopPropagation();
        onSelect(seat);
      }}
      onPointerOver={(e) => {
        if (!selectable) return;
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (!hover) return;
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh geometry={geo.cushion} material={material} position={[0, 0.42, -0.02]} />
      <mesh geometry={geo.back} material={material} position={[0, 0.86, 0.3]} rotation={[0.16, 0, 0]} />
      {[-0.43, 0.43].map((dx) => (
        <group key={dx} position={[dx, 0, 0.02]}>
          <mesh geometry={geo.armPost} material={mat.arm} position={[0, 0.3, 0]} />
          <mesh geometry={geo.arm} material={mat.arm} position={[0, 0.6, 0]} />
        </group>
      ))}
      {seat.state === 'taken' && (
        <group position={[0, 0.5, 0.12]}>
          <mesh geometry={geo.body} material={mat.person} position={[0, 0.42, 0]} />
          <mesh geometry={geo.head} material={mat.person} position={[0, 0.98, -0.03]} />
        </group>
      )}
    </group>
  );
}

/** The film itself, plus a light in front of it that takes the colour of what is playing. */
function Screen({ video }: { video: HTMLVideoElement | null }) {
  const texture = useMemo(() => {
    if (!video) return null;
    const t = new THREE.VideoTexture(video);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return t;
  }, [video]);
  useEffect(() => () => texture?.dispose(), [texture]);

  const light = useRef<THREE.PointLight>(null);
  const spill = useRef<THREE.PointLight>(null);
  const sampler = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    return c.getContext('2d', { willReadFrequently: true });
  }, []);
  const next = useRef(0);
  const color = useMemo(() => new THREE.Color('#9fb4c8'), []);
  const goal = useMemo(() => new THREE.Color('#9fb4c8'), []);

  useFrame((state, dt) => {
    if (video && sampler && state.clock.elapsedTime > next.current && video.readyState >= 2) {
      next.current = state.clock.elapsedTime + 0.25;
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
    const level = 0.35 + (color.r + color.g + color.b) / 3;
    if (light.current) {
      light.current.color.copy(color);
      light.current.intensity = 160 * level;
    }
    if (spill.current) {
      spill.current.color.copy(color);
      spill.current.intensity = 60 * level;
    }
  });

  return (
    <group>
      <mesh position={[SCREEN_CENTER.x, SCREEN_CENTER.y, 0]}>
        <planeGeometry args={[SCREEN_W, SCREEN_H]} />
        {texture ? <meshBasicMaterial map={texture} toneMapped={false} /> : <meshBasicMaterial color="#1a1720" />}
      </mesh>
      {/* black masking around the picture */}
      <mesh position={[0, SCREEN_CENTER.y, -0.02]}>
        <planeGeometry args={[SCREEN_W + 0.7, SCREEN_H + 0.7]} />
        <meshStandardMaterial color="#050407" roughness={1} />
      </mesh>
      <pointLight ref={light} position={[0, SCREEN_CENTER.y, 3]} distance={40} decay={1.5} />
      <pointLight ref={spill} position={[0, SCREEN_CENTER.y - 1, 12]} distance={26} decay={1.6} />
    </group>
  );
}

/** Velvet drapes with real folds, either side of the screen. */
function Curtain({ side }: { side: -1 | 1 }) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(3.2, ROOM_H - 0.5, 48, 1);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 7) * 0.12 + Math.sin(p.getX(i) * 2.3) * 0.08);
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} position={[side * (SCREEN_W / 2 + 1.7), (ROOM_H - 0.5) / 2, 0.4]}>
      <meshStandardMaterial color="#7a1c38" roughness={0.85} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Room() {
  const rows = useMemo(() => Array.from({ length: HALL.rows }, (_, r) => r), []);
  const sconces = useMemo(() => [0.3, 0.55, 0.8].map((f) => FIRST_ROW_Z * 0.6 + f * (ROOM_D - FIRST_ROW_Z * 0.6)), []);
  const beam = useMemo(() => {
    // from the projector port at the back to the four corners of the picture
    const from = new THREE.Vector3(0, HALL.rows * ROW_RISE + 3.6, ROOM_D - 0.2);
    const len = from.distanceTo(SCREEN_CENTER);
    const g = new THREE.CylinderGeometry(SCREEN_W * 0.52, 0.12, len, 4, 1, true);
    g.rotateY(Math.PI / 4);
    g.scale(1, 1, SCREEN_H / SCREEN_W);
    g.translate(0, -len / 2, 0);
    g.rotateX(-Math.PI / 2);
    const lookAt = new THREE.Matrix4().lookAt(from, SCREEN_CENTER, new THREE.Vector3(0, 1, 0));
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI));
    return { geometry: g, from, quaternion: new THREE.Quaternion().setFromRotationMatrix(lookAt) };
  }, []);
  useEffect(() => () => beam.geometry.dispose(), [beam]);

  return (
    <group>
      {/* floor in front of the stage, then one riser per row */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, ROOM_D / 2]}>
        <planeGeometry args={[ROOM_W, ROOM_D]} />
        <meshStandardMaterial color="#2c1c26" roughness={1} />
      </mesh>
      {rows.map((r) => (
        <mesh key={r} position={[0, r * ROW_RISE - 0.001 + (r ? 0 : 0.0005), FIRST_ROW_Z + r * ROW_DEPTH + ROW_DEPTH / 2 - 0.55]}>
          <boxGeometry args={[ROOM_W, 0.002 + 2 * r * ROW_RISE, ROW_DEPTH]} />
          <meshStandardMaterial color="#33212b" roughness={1} />
        </mesh>
      ))}
      {/* the step lights of the centre aisle */}
      {rows.map((r) => (
        <mesh key={`a${r}`} position={[0, r * ROW_RISE + 0.03, FIRST_ROW_Z + r * ROW_DEPTH - 0.5]}>
          <boxGeometry args={[AISLE * 0.7, 0.025, 0.04]} />
          <meshBasicMaterial color="#ffb547" toneMapped={false} />
        </mesh>
      ))}
      {/* stage under the screen */}
      <mesh position={[0, 0.45, 1.2]}>
        <boxGeometry args={[SCREEN_W + 4, 0.9, 2.4]} />
        <meshStandardMaterial color="#120c11" roughness={1} />
      </mesh>
      {/* walls with fabric panels, ceiling, back wall */}
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <mesh position={[side * (ROOM_W / 2), ROOM_H / 2, ROOM_D / 2]} rotation={[0, -side * (Math.PI / 2), 0]}>
            <planeGeometry args={[ROOM_D, ROOM_H]} />
            <meshStandardMaterial color="#2e1c26" roughness={1} />
          </mesh>
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={i} position={[side * (ROOM_W / 2 - 0.08), 4.2, 3 + i * ((ROOM_D - 4) / 6)]} rotation={[0, -side * (Math.PI / 2), 0]}>
              <boxGeometry args={[(ROOM_D - 4) / 6 - 0.25, 5, 0.12]} />
              <meshStandardMaterial color="#46283a" roughness={0.95} />
            </mesh>
          ))}
          {sconces.map((z) => (
            <group key={z} position={[side * (ROOM_W / 2 - 0.15), 2.6 + (z - FIRST_ROW_Z) * (ROW_RISE / ROW_DEPTH), z]}>
              <mesh>
                <boxGeometry args={[0.1, 0.36, 0.16]} />
                <meshBasicMaterial color="#ffcf8a" toneMapped={false} />
              </mesh>
              <pointLight color="#ff9f4a" intensity={7} distance={8} decay={1.8} />
            </group>
          ))}
          <Curtain side={side} />
        </group>
      ))}
      <mesh position={[0, ROOM_H, ROOM_D / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ROOM_W, ROOM_D]} />
        <meshStandardMaterial color="#0c080c" roughness={1} />
      </mesh>
      <mesh position={[0, ROOM_H / 2, ROOM_D]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial color="#261820" roughness={1} />
      </mesh>
      <mesh position={[0, ROOM_H / 2, -0.06]}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial color="#0d090d" roughness={1} />
      </mesh>
      {/* exit doors in the back corners, their signs glowing green */}
      {([-1, 1] as const).map((side) => (
        <group key={`exit${side}`} position={[side * (ROOM_W / 2 - 1.6), HALL.rows * ROW_RISE, ROOM_D - 0.03]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 1.1, 0]}>
            <planeGeometry args={[1.3, 2.2]} />
            <meshStandardMaterial color="#3a2632" roughness={0.6} />
          </mesh>
          <mesh position={[0, 2.55, 0.01]}>
            <planeGeometry args={[0.7, 0.24]} />
            <meshBasicMaterial color="#38e08a" toneMapped={false} />
          </mesh>
          <pointLight position={[0, 2.5, -0.4]} color="#38e08a" intensity={1.5} distance={3} decay={2} />
        </group>
      ))}
      {/* projector port and its beam, the thing you notice when you turn around */}
      <mesh position={[beam.from.x, beam.from.y, ROOM_D - 0.01]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.7, 0.45]} />
        <meshBasicMaterial color="#fff3dc" toneMapped={false} />
      </mesh>
      <mesh geometry={beam.geometry} position={beam.from} quaternion={beam.quaternion}>
        <meshBasicMaterial color="#fff1d6" transparent opacity={0.018} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/**
 * Head movement from the seat: drag (or swipe) to look, scroll to zoom the eyes a little,
 * double-click to face the screen again. Moving to another seat glides there.
 */
function Look({ eye }: { eye: THREE.Vector3 }) {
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
      goal.current.yaw = THREE.MathUtils.clamp(goal.current.yaw + (e.clientX - drag.x) * k, -2.2, 2.2);
      goal.current.pitch = THREE.MathUtils.clamp(goal.current.pitch + (e.clientY - drag.y) * k, -0.75, 0.6);
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = () => {
      drag = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      goal.current.fov = THREE.MathUtils.clamp(goal.current.fov + e.deltaY * 0.03, 32, 72);
    };
    const reset = () => {
      goal.current.yaw = 0;
      goal.current.pitch = 0;
      goal.current.fov = 58;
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

  // a camera, not a plain object: lookAt then points its -Z (the view direction) at the target
  const base = useMemo(() => new THREE.PerspectiveCamera(), []);
  useFrame((state, dt) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    const k = 1 - Math.exp(-dt * 9);
    pos.current.lerp(eye, 1 - Math.exp(-dt * 3));
    yaw.current += (goal.current.yaw - yaw.current) * k;
    pitch.current += (goal.current.pitch - pitch.current) * k;
    camera.fov += (goal.current.fov - camera.fov) * k;
    camera.updateProjectionMatrix();
    camera.position.copy(pos.current);
    // start facing the screen, then turn the head by the drag amount
    base.position.copy(pos.current);
    base.lookAt(GAZE);
    camera.quaternion.copy(base.quaternion);
    camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), yaw.current);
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
}

export default function Hall3D({ video, seats, viewer = { row: 4, col: 5 }, onSelectSeat }: Hall3DProps) {
  const eye = useMemo(() => eyeOf(viewer), [viewer]);
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  return (
    <Canvas
      camera={{ position: eye.toArray(), fov: 58, near: 0.05, far: 120 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      className="touch-none"
    >
      <color attach="background" args={['#050307']} />
      <fog attach="fog" args={['#050307', 30, 60]} />
      <hemisphereLight args={['#5a4250', '#140c10', 1.1]} />
      <ambientLight color="#ffd9b0" intensity={0.18} />
      <Screen video={video} />
      <Room />
      {seats.map((s) =>
        // your own seat is under you, not in front of your eyes
        s.state === 'mine' ? null : <Seat key={`${s.row}-${s.col}`} seat={s} onSelect={onSelectSeat} />,
      )}
      <Look eye={eye} />
    </Canvas>
  );
}
