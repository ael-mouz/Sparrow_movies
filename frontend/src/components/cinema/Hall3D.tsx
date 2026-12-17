import { OrbitControls } from '@react-three/drei';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { HALL, type SeatInfo } from './seats';

const SCREEN_W = 16;
const SCREEN_H = 9;
const ROW_DEPTH = 1.6;
const ROW_RISE = 0.45;
const SEAT_GAP = 1.15;
const FIRST_ROW_Z = 6;

const seatPosition = (row: number, col: number): [number, number, number] => [
  (col - (HALL.cols - 1) / 2) * SEAT_GAP + (col >= HALL.cols / 2 ? 0.8 : -0.8), // centre aisle
  row * ROW_RISE,
  FIRST_ROW_Z + row * ROW_DEPTH,
];

const COLORS = { free: '#7a1230', taken: '#3b3b46', mine: '#2fb8b0' } as const;

function Seat({ seat, onSelect }: { seat: SeatInfo; onSelect?: (s: SeatInfo) => void }) {
  const [hover, setHover] = useState(false);
  const [x, y, z] = seatPosition(seat.row, seat.col);
  const color = hover && seat.state === 'free' && onSelect ? '#c2185b' : COLORS[seat.state];
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect?.(seat);
  };
  return (
    <group
      position={[x, y, z]}
      onClick={click}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
      }}
      onPointerOut={() => setHover(false)}
    >
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[0.9, 0.2, 0.8]} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.7, 0.38]} rotation={[-0.15, 0, 0]}>
        <boxGeometry args={[0.9, 0.9, 0.15]} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      {[-0.5, 0.5].map((dx) => (
        <mesh key={dx} position={[dx, 0.45, 0.05]}>
          <boxGeometry args={[0.1, 0.35, 0.8]} />
          <meshStandardMaterial color="#1b1b22" />
        </mesh>
      ))}
    </group>
  );
}

function Screen({ video }: { video: HTMLVideoElement | null }) {
  const texture = useMemo(() => {
    if (!video) return null;
    const t = new THREE.VideoTexture(video);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [video]);
  useEffect(() => () => texture?.dispose(), [texture]);
  return (
    <group position={[0, SCREEN_H / 2 + 0.8, 0]}>
      <mesh position={[0, 0, -0.05]}>
        <planeGeometry args={[SCREEN_W + 0.6, SCREEN_H + 0.6]} />
        <meshBasicMaterial color="#050507" />
      </mesh>
      <mesh>
        <planeGeometry args={[SCREEN_W, SCREEN_H]} />
        {texture ? <meshBasicMaterial map={texture} toneMapped={false} /> : <meshBasicMaterial color="#1d3b44" />}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (SCREEN_W / 2 + 1.4), 0, 0.3]}>
          <boxGeometry args={[2.4, SCREEN_H + 3, 0.3]} />
          <meshStandardMaterial color="#5c0b22" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Room() {
  const depth = FIRST_ROW_Z + HALL.rows * ROW_DEPTH + 6;
  const steps = useMemo(() => Array.from({ length: HALL.rows }, (_, r) => r), []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, depth / 2 - 2]}>
        <planeGeometry args={[30, depth + 4]} />
        <meshStandardMaterial color="#120d14" />
      </mesh>
      {steps.map((r) => {
        const [, y, z] = seatPosition(r, 0);
        return (
          <mesh key={r} position={[0, y - 0.01, z + 0.2]}>
            <boxGeometry args={[28, 0.02 + (r ? ROW_RISE : 0), ROW_DEPTH]} />
            <meshStandardMaterial color="#17121b" />
          </mesh>
        );
      })}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 14, 6, depth / 2 - 2]} rotation={[0, -side * (Math.PI / 2), 0]}>
          <planeGeometry args={[depth + 4, 14]} />
          <meshStandardMaterial color="#2a0d18" />
        </mesh>
      ))}
      {/* aisle lights */}
      {steps.map((r) => {
        const [, y, z] = seatPosition(r, 0);
        return (
          <mesh key={`l${r}`} position={[0, y + 0.02, z + 0.7]}>
            <boxGeometry args={[1.2, 0.03, 0.05]} />
            <meshBasicMaterial color="#2fb8b0" />
          </mesh>
        );
      })}
    </group>
  );
}

export interface Hall3DProps {
  video: HTMLVideoElement | null;
  seats: SeatInfo[];
  /** where the camera sits */
  viewer?: { row: number; col: number };
  onSelectSeat?: (s: SeatInfo) => void;
}

export default function Hall3D({ video, seats, viewer = { row: 4, col: 5 }, onSelectSeat }: Hall3DProps) {
  const [x, y, z] = seatPosition(viewer.row, viewer.col);
  const eye: [number, number, number] = [x, y + 1.6, z];
  const target: [number, number, number] = [0, SCREEN_H / 2 + 0.8, 0];
  return (
    <Canvas camera={{ position: eye, fov: 55, near: 0.1, far: 200 }} dpr={[1, 2]} gl={{ antialias: true }}>
      <color attach="background" args={['#07060a']} />
      <ambientLight intensity={0.35} />
      <pointLight position={[0, SCREEN_H / 2, 3]} intensity={60} color="#9fd8ff" distance={40} />
      <pointLight position={[0, 10, FIRST_ROW_Z + HALL.rows * ROW_DEPTH]} intensity={25} color="#ff6a8a" distance={30} />
      <Screen video={video} />
      <Room />
      {seats.map((s) => (
        <Seat key={`${s.row}-${s.col}`} seat={s} onSelect={onSelectSeat} />
      ))}
      <OrbitControls
        target={target}
        enablePan={false}
        minDistance={4}
        maxDistance={40}
        minPolarAngle={Math.PI / 3}
        maxPolarAngle={Math.PI / 1.9}
        minAzimuthAngle={-Math.PI / 4}
        maxAzimuthAngle={Math.PI / 4}
      />
    </Canvas>
  );
}
