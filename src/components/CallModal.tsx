import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { CallKind, IncomingCallPayload } from '../types';

export interface ActiveCallSession {
  callId: string;
  roomId: string;
  roomTitle: string;
  isGroupCall: boolean;
  kind: CallKind;
  isCaller: boolean;
  targetUserId?: string;
  peerName: string;
}

interface CallModalProps {
  activeCall: ActiveCallSession | null;
  incomingCall: IncomingCallPayload | null;
  wsRef: React.RefObject<WebSocket | null>;
  incomingSignal: Record<string, unknown> | null;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onCloseCall: () => void;
}

export function CallModal({
  activeCall,
  incomingCall,
  wsRef,
  incomingSignal,
  onAcceptIncoming,
  onRejectIncoming,
  onCloseCall,
}: CallModalProps) {
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [mediaStatus, setMediaStatus] = useState('Inaunganisha...');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!activeCall) {
      setSeconds(0);
      return;
    }
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [activeCall]);

  useEffect(() => {
    if (!activeCall) return;
    let cancelled = false;

    const setupPeer = async () => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;

      pc.onicecandidate = (event) => {
        if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              event: 'call:signal',
              payload: {
                callId: activeCall.callId,
                roomId: activeCall.roomId,
                isGroupCall: activeCall.isGroupCall,
                targetUserId: activeCall.targetUserId,
                candidate: event.candidate,
              },
            })
          );
        }
      };

      pc.ontrack = (event) => {
        if (remoteVideoRef.current && event.streams[0]) {
          remoteVideoRef.current.srcObject = event.streams[0];
          setMediaStatus('Imeunganishwa');
        }
      };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: activeCall.kind === 'video',
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        setMediaStatus(activeCall.isCaller ? 'Inaita...' : 'Imeunganishwa');
      } catch {
        setMediaStatus('Simu inaendelea (Maikrofoni/Kamera haipatikani)');
      }

      if (activeCall.isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              event: 'call:signal',
              payload: {
                callId: activeCall.callId,
                roomId: activeCall.roomId,
                isGroupCall: activeCall.isGroupCall,
                targetUserId: activeCall.targetUserId,
                offer,
              },
            })
          );
        }
      }
    };

    setupPeer();

    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      pcRef.current?.close();
      pcRef.current = null;
    };
  }, [activeCall, wsRef]);

  useEffect(() => {
    if (!incomingSignal || !pcRef.current || !activeCall) return;
    if (incomingSignal.callId !== activeCall.callId) return;

    const handleSignal = async () => {
      const pc = pcRef.current!;
      if (incomingSignal.offer) {
        await pc.setRemoteDescription(
          new RTCSessionDescription(incomingSignal.offer as RTCSessionDescriptionInit)
        );
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        wsRef.current?.send(
          JSON.stringify({
            event: 'call:signal',
            payload: {
              callId: activeCall.callId,
              roomId: activeCall.roomId,
              isGroupCall: activeCall.isGroupCall,
              targetUserId: String(incomingSignal.fromUserId || activeCall.targetUserId || ''),
              answer,
            },
          })
        );
        setMediaStatus('Imeunganishwa');
      } else if (incomingSignal.answer) {
        await pc.setRemoteDescription(
          new RTCSessionDescription(incomingSignal.answer as RTCSessionDescriptionInit)
        );
        setMediaStatus('Imeunganishwa');
      } else if (incomingSignal.candidate) {
        try {
          await pc.addIceCandidate(
            new RTCIceCandidate(incomingSignal.candidate as RTCIceCandidateInit)
          );
        } catch {
          // Ignore late ICE candidates
        }
      }
    };

    handleSignal();
  }, [incomingSignal, activeCall, wsRef]);

  const toggleMute = () => {
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = muted;
    });
    setMuted(!muted);
  };

  const toggleCam = () => {
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = camOff;
    });
    setCamOff(!camOff);
  };

  const endCall = () => {
    if (activeCall && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          event: 'call:end',
          payload: {
            callId: activeCall.callId,
            targetUserId: activeCall.targetUserId,
          },
        })
      );
    }
    onCloseCall();
  };

  if (!activeCall && !incomingCall) return null;

  if (incomingCall && !activeCall) {
    return (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-[#0A2540] text-white w-full max-w-sm rounded-3xl p-6 text-center space-y-5 border border-sky-400/30">
          <div className="w-16 h-16 rounded-full bg-[#0070F3] mx-auto flex items-center justify-center">
            {incomingCall.kind === 'video' ? <Video className="w-7 h-7" /> : <Phone className="w-7 h-7" />}
          </div>
          <div>
            <div className="text-xs text-sky-300 font-semibold">
              {incomingCall.isGroupCall
                ? `Simu ya Kundi (${incomingCall.roomTitle})`
                : incomingCall.kind === 'video'
                  ? 'Video Call Inayoingia'
                  : 'Simu ya Sauti Inayoingia'}
            </div>
            <h3 className="text-xl font-bold mt-1">{incomingCall.callerName}</h3>
          </div>
          <div className="flex items-center justify-center gap-4 pt-2">
            <button
              type="button"
              onClick={onRejectIncoming}
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={onAcceptIncoming}
              className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center"
            >
              <Phone className="w-6 h-6" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeCall) return null;

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const duration = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 text-white flex flex-col justify-between p-4 sm:p-8">
      <div className="text-center space-y-1">
        <div className="text-xs text-sky-300 font-semibold">
          {activeCall.isGroupCall ? activeCall.roomTitle : 'Mazungumzo ya Moja kwa Moja'}
        </div>
        <h3 className="text-xl font-bold">{activeCall.peerName}</h3>
        <div className="text-xs font-mono text-slate-300 tabular-nums">
          {mediaStatus} · {duration}
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center my-4 relative max-w-4xl w-full mx-auto">
        {activeCall.kind === 'video' ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full max-h-[65vh] rounded-3xl bg-slate-900 object-cover border border-slate-800"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-28 sm:w-40 aspect-[3/4] rounded-2xl bg-slate-800 object-cover border border-white/20 absolute bottom-4 right-4"
            />
          </>
        ) : (
          <div className="w-32 h-32 rounded-full bg-[#0A2540] border-2 border-[#0070F3] flex items-center justify-center">
            <Phone className="w-12 h-12 text-sky-300" />
            <video ref={remoteVideoRef} autoPlay playsInline className="hidden" />
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-4 pb-safe">
        <button
          type="button"
          onClick={toggleMute}
          className={`w-13 h-13 rounded-full flex items-center justify-center ${
            muted ? 'bg-red-600' : 'bg-slate-800 hover:bg-slate-700'
          }`}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {activeCall.kind === 'video' && (
          <button
            type="button"
            onClick={toggleCam}
            className={`w-13 h-13 rounded-full flex items-center justify-center ${
              camOff ? 'bg-red-600' : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
          </button>
        )}

        <button
          type="button"
          onClick={endCall}
          className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
}
