import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { emit } from '../../lib/socket';
import type { CallPeer } from '../../lib/types';

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

export interface RemotePeer extends CallPeer {
  stream: MediaStream | null;
}

type Signal = { type: 'offer' | 'answer'; sdp: string } | { type: 'candidate'; candidate: RTCIceCandidateInit };

/**
 * Voice and video calls inside a room: a small mesh of WebRTC connections. The server only relays
 * offers, answers and ICE candidates; audio and video go directly between browsers.
 * Whoever joins the call sends an offer to everyone already in it, so two peers never offer at once.
 */
export function useCall(socket: Socket | null, roomId: string) {
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<RemotePeer[]>([]);
  const [error, setError] = useState<'mediaDenied' | 'callFull' | null>(null);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const conns = useRef(new Map<string, RTCPeerConnection>());
  const localRef = useRef<MediaStream | null>(null);

  const send = useCallback((to: string, data: Signal) => {
    if (socket) void emit(socket, 'call:signal', { roomId, to, data });
  }, [socket, roomId]);

  const connection = useCallback(
    (peer: CallPeer) => {
      const existing = conns.current.get(peer.socketId);
      if (existing) return existing;
      const pc = new RTCPeerConnection(ICE);
      conns.current.set(peer.socketId, pc);
      localRef.current?.getTracks().forEach((track) => pc.addTrack(track, localRef.current!));
      pc.onicecandidate = (e) => {
        if (e.candidate) send(peer.socketId, { type: 'candidate', candidate: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        const stream = e.streams[0] ?? new MediaStream([e.track]);
        setPeers((list) => list.map((p) => (p.socketId === peer.socketId ? { ...p, stream } : p)));
      };
      setPeers((list) => (list.some((p) => p.socketId === peer.socketId) ? list : [...list, { ...peer, stream: null }]));
      return pc;
    },
    [send],
  );

  const drop = useCallback((socketId: string) => {
    conns.current.get(socketId)?.close();
    conns.current.delete(socketId);
    setPeers((list) => list.filter((p) => p.socketId !== socketId));
  }, []);

  const leave = useCallback(() => {
    for (const id of [...conns.current.keys()]) drop(id);
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocal(null);
    if (socket?.connected) void emit(socket, 'call:leave', { roomId });
  }, [drop, socket, roomId]);

  const join = useCallback(
    async (video: boolean) => {
      if (!socket || localRef.current) return;
      setError(null);
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
      } catch {
        setError('mediaDenied');
        return;
      }
      localRef.current = stream;
      setLocal(stream);
      setMic(true);
      setCam(video);
      const res = await emit<{ peers: CallPeer[] }>(socket, 'call:join', { roomId });
      if (!res.ok) {
        stream.getTracks().forEach((t) => t.stop());
        localRef.current = null;
        setLocal(null);
        setError('callFull');
        return;
      }
      for (const peer of res.peers) {
        const pc = connection(peer);
        // still receive the other side's camera when we joined with the mic only
        if (!video) pc.addTransceiver('video', { direction: 'recvonly' });
        try {
          await pc.setLocalDescription(await pc.createOffer());
          send(peer.socketId, { type: 'offer', sdp: pc.localDescription!.sdp });
        } catch {
          drop(peer.socketId);
        }
      }
    },
    [socket, roomId, connection, send, drop],
  );

  useEffect(() => {
    if (!socket) return;
    const onJoined = (peer: CallPeer) => {
      if (localRef.current) connection(peer);
    };
    const onLeft = ({ socketId }: { socketId: string }) => drop(socketId);
    const onSignal = async ({ from, data }: { from: string; data: Signal }) => {
      if (!localRef.current) return;
      const pc = conns.current.get(from) ?? connection({ socketId: from, userId: '', username: '' });
      try {
        if (data.type === 'offer') {
          await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
          await pc.setLocalDescription(await pc.createAnswer());
          send(from, { type: 'answer', sdp: pc.localDescription!.sdp });
        } else if (data.type === 'answer') {
          await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        } else if (data.type === 'candidate') {
          await pc.addIceCandidate(data.candidate);
        }
      } catch {
        // a broken negotiation only loses that one peer
        drop(from);
      }
    };
    socket.on('call:joined', onJoined);
    socket.on('call:left', onLeft);
    socket.on('call:signal', onSignal);
    return () => {
      socket.off('call:joined', onJoined);
      socket.off('call:left', onLeft);
      socket.off('call:signal', onSignal);
    };
  }, [socket, connection, drop, send]);

  // the call ends with the page
  useEffect(() => () => leave(), [leave]);

  const toggleMic = () => {
    localRef.current?.getAudioTracks().forEach((t) => (t.enabled = !mic));
    setMic(!mic);
  };
  const toggleCam = () => {
    localRef.current?.getVideoTracks().forEach((t) => (t.enabled = !cam));
    setCam(!cam);
  };

  return { local, peers, error, mic, cam, join, leave, toggleMic, toggleCam, hasVideo: Boolean(local?.getVideoTracks().length) };
}
