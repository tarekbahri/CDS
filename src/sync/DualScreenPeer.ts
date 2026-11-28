import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type {
  AudioMetrics,
  AudioSourceType,
  CameraPresetId,
  ConsoleState,
  LaserGroupOverride,
  LedWallConfig,
  ProLaserModelId,
  VoxelBlock,
} from '../types/stage';

const PEER_PREFIX = 'beyond3d-stage-v1-';

export type DualScreenRole = 'none' | 'display' | 'controller';

export type DualConnectionStatus =
  | 'idle'
  | 'initializing'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'error';

export type DualSyncMessage =
  | {
      type: 'SYNC_STATE';
      blocks?: VoxelBlock[];
      consoleState: ConsoleState;
      ledConfig: LedWallConfig;
    }
  | { type: 'BLOCKS_SYNC'; blocks: VoxelBlock[] }
  | { type: 'REQUEST_STATE' }
  | { type: 'CONSOLE_PATCH'; patch: Partial<ConsoleState> }
  | { type: 'CAMERA_PRESET'; preset: CameraPresetId; seq: number }
  | {
      type: 'LASER_GROUP_PATCH';
      modelId: ProLaserModelId;
      patch: Partial<LaserGroupOverride>;
    }
  | { type: 'LED_CONFIG_PATCH'; patch: Partial<LedWallConfig> }
  | {
      type: 'AUDIO_METRICS';
      metrics: AudioMetrics;
      source: AudioSourceType;
      isPlaying: boolean;
      trackName: string;
    }
  | {
      type: 'BEAT';
      hit: 'KICK' | 'SNARE';
    }
  | {
      type: 'LED_MEDIA_FILE';
      name: string;
      mimeType: string;
      data: ArrayBuffer;
    };

export interface DualScreenCallbacks {
  onStatusChange: (status: DualConnectionStatus, roomCode: string, error: string | null) => void;
  onMessage: (msg: DualSyncMessage) => void;
  onPeerConnected: () => void;
  onPeerDisconnected: () => void;
  onRemoteAudioStream?: (stream: MediaStream | null) => void;
}

function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function optimizeOpusLowLatencySdp(sdp: string): string {
  try {
    const lines = sdp.split('\r\n');
    let opusPt: string | null = null;
    for (const line of lines) {
      const m = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/2)?/i.exec(line);
      if (m) {
        opusPt = m[1];
        break;
      }
    }
    if (!opusPt) return sdp;

    const desiredParams: Record<string, string> = {
      minptime: '10',
      maxptime: '20',
      stereo: '1',
      'sprop-stereo': '1',
      maxaveragebitrate: '256000',
      cbr: '1',
      useinbandfec: '0',
      usedtx: '0',
    };

    const fmtpPrefix = `a=fmtp:${opusPt} `;
    let foundFmtp = false;
    const out: string[] = [];

    for (const line of lines) {
      if (line.startsWith(fmtpPrefix)) {
        foundFmtp = true;
        const existingRaw = line.slice(fmtpPrefix.length).trim();
        const paramMap = new Map<string, string>();
        if (existingRaw) {
          for (const part of existingRaw.split(';')) {
            const trimmed = part.trim();
            if (!trimmed) continue;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx > 0) {
              paramMap.set(trimmed.slice(0, eqIdx).trim(), trimmed.slice(eqIdx + 1).trim());
            }
          }
        }
        for (const [k, v] of Object.entries(desiredParams)) {
          paramMap.set(k, v);
        }
        const merged = Array.from(paramMap.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join(';');
        out.push(`${fmtpPrefix}${merged}`);
      } else {
        out.push(line);
        if (!foundFmtp && line.startsWith(`a=rtpmap:${opusPt} `)) {
          const merged = Object.entries(desiredParams)
            .map(([k, v]) => `${k}=${v}`)
            .join(';');
          out.push(`${fmtpPrefix}${merged}`);
          foundFmtp = true;
        }
      }
    }

    return out.join('\r\n');
  } catch {
    return sdp;
  }
}

function tuneLowLatencyReceiver(call: MediaConnection) {
  try {
    const pc = call.peerConnection;
    if (!pc || typeof pc.getReceivers !== 'function') return;
    for (const receiver of pc.getReceivers()) {
      const r = receiver as RTCRtpReceiver & {
        playoutDelayHint?: number;
        jitterBufferTarget?: number;
      };
      if ('playoutDelayHint' in r) {
        r.playoutDelayHint = 0.01;
      }
      if ('jitterBufferTarget' in r) {
        r.jitterBufferTarget = 10;
      }
    }
  } catch {
    // ignore unsupported receiver hints
  }
}

export class DualScreenPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private mediaCall: MediaConnection | null = null;
  private activeOutboundStream: MediaStream | null = null;
  private role: DualScreenRole = 'none';
  private roomCode = '';
  private connectTimeoutId: number | null = null;
  private callbacks: DualScreenCallbacks;

  constructor(callbacks: DualScreenCallbacks) {
    this.callbacks = callbacks;
  }

  public updateCallbacks(callbacks: DualScreenCallbacks) {
    this.callbacks = callbacks;
  }

  public getRole(): DualScreenRole {
    return this.role;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  public startDisplayHost(attempt = 0) {
    this.disconnect();
    this.role = 'display';
    const code = generateFourDigitCode();
    this.roomCode = code;
    this.callbacks.onStatusChange('initializing', code, null);

    const peer = new Peer(`${PEER_PREFIX}${code}`, {
      debug: 0,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.callbacks.onStatusChange('waiting', code, null);
    });

    peer.on('connection', (incoming) => {
      if (this.peer !== peer) return;
      if (this.conn && this.conn !== incoming) {
        try {
          this.conn.close();
        } catch {
          // ignore
        }
      }
      this.attachConnection(incoming, code);
    });

    peer.on('call', (incomingCall) => {
      if (this.peer !== peer) return;
      if (this.mediaCall && this.mediaCall !== incomingCall) {
        try {
          this.mediaCall.close();
        } catch {
          // ignore
        }
      }
      this.mediaCall = incomingCall;
      incomingCall.answer(undefined, {
        sdpTransform: optimizeOpusLowLatencySdp,
      });
      tuneLowLatencyReceiver(incomingCall);

      incomingCall.on('stream', (remoteStream) => {
        if (this.mediaCall !== incomingCall) return;
        tuneLowLatencyReceiver(incomingCall);
        this.callbacks.onRemoteAudioStream?.(remoteStream);
      });

      incomingCall.on('close', () => {
        if (this.mediaCall === incomingCall) {
          this.mediaCall = null;
          this.callbacks.onRemoteAudioStream?.(null);
        }
      });

      incomingCall.on('error', () => {
        if (this.mediaCall === incomingCall) {
          this.mediaCall = null;
          this.callbacks.onRemoteAudioStream?.(null);
        }
      });
    });

    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const errType = (err as { type?: string }).type;
      if (errType === 'unavailable-id' && attempt < 6) {
        try {
          peer.destroy();
        } catch {
          // ignore
        }
        this.peer = null;
        this.startDisplayHost(attempt + 1);
        return;
      }
      this.callbacks.onStatusChange(
        'error',
        code,
        err.message || 'PeerJS signaling error.'
      );
    });
  }

  public connectToDisplay(rawCode: string) {
    const code = rawCode.replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) {
      this.callbacks.onStatusChange('error', code, 'Enter a valid 4-digit Room Code.');
      return;
    }

    this.disconnect();
    this.role = 'controller';
    this.roomCode = code;
    this.callbacks.onStatusChange('connecting', code, null);

    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    this.connectTimeoutId = window.setTimeout(() => {
      if (this.peer !== peer) return;
      if (!this.conn || !this.conn.open) {
        this.callbacks.onStatusChange(
          'error',
          code,
          `Could not reach Display ${code}. Confirm Stage Display is open on the iPhone.`
        );
        this.cleanupPeerOnly();
      }
    }, 12000);

    peer.on('open', () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(`${PEER_PREFIX}${code}`, {
        reliable: true,
      });
      this.attachConnection(conn, code);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      this.clearConnectTimeout();
      const errType = (err as { type?: string }).type;
      const msg =
        errType === 'peer-unavailable'
          ? `Room ${code} not found. Make sure Stage Display is open.`
          : err.message || 'Connection failed.';
      this.callbacks.onStatusChange('error', code, msg);
    });
  }

  private attachConnection(conn: DataConnection, code: string) {
    this.conn = conn;

    conn.on('open', () => {
      if (this.conn !== conn) return;
      this.clearConnectTimeout();
      this.callbacks.onStatusChange('connected', code, null);
      this.callbacks.onPeerConnected();
    });

    conn.on('data', (payload) => {
      if (this.conn !== conn) return;
      if (payload && typeof payload === 'object' && 'type' in (payload as Record<string, unknown>)) {
        this.callbacks.onMessage(payload as DualSyncMessage);
      }
    });

    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.conn = null;
      this.callbacks.onPeerDisconnected();
      if (this.role === 'display' && this.peer && !this.peer.destroyed) {
        this.callbacks.onStatusChange('waiting', this.roomCode, null);
      } else if (this.role === 'controller') {
        this.callbacks.onStatusChange('error', this.roomCode, 'Disconnected from Stage Display.');
      }
    });

    conn.on('error', () => {
      if (this.conn !== conn) return;
      this.clearConnectTimeout();
      if (this.role === 'display') {
        this.callbacks.onStatusChange('waiting', this.roomCode, null);
      } else {
        this.callbacks.onStatusChange('error', this.roomCode, 'Data channel error.');
      }
    });
  }

  public send(msg: DualSyncMessage): boolean {
    if (!this.conn || !this.conn.open) return false;
    try {
      this.conn.send(msg);
      return true;
    } catch {
      return false;
    }
  }

  public startAudioCall(stream: MediaStream): boolean {
    if (this.role !== 'controller' || !this.peer || this.peer.destroyed || !this.roomCode) {
      return false;
    }
    if (this.mediaCall && this.mediaCall.open && this.activeOutboundStream === stream) {
      return true;
    }
    this.endAudioCall();
    try {
      const call = this.peer.call(`${PEER_PREFIX}${this.roomCode}`, stream, {
        sdpTransform: optimizeOpusLowLatencySdp,
      });
      this.mediaCall = call;
      this.activeOutboundStream = stream;

      call.on('close', () => {
        if (this.mediaCall === call) {
          this.mediaCall = null;
          this.activeOutboundStream = null;
        }
      });

      call.on('error', () => {
        if (this.mediaCall === call) {
          this.mediaCall = null;
          this.activeOutboundStream = null;
        }
      });
      return true;
    } catch {
      return false;
    }
  }

  public hasActiveAudioCall(): boolean {
    return Boolean(this.mediaCall && this.mediaCall.open);
  }

  public endAudioCall() {
    if (this.mediaCall) {
      try {
        this.mediaCall.close();
      } catch {
        // ignore
      }
      this.mediaCall = null;
    }
    this.activeOutboundStream = null;
  }

  private clearConnectTimeout() {
    if (this.connectTimeoutId !== null) {
      window.clearTimeout(this.connectTimeoutId);
      this.connectTimeoutId = null;
    }
  }

  private cleanupPeerOnly() {
    this.clearConnectTimeout();
    this.endAudioCall();
    if (this.role === 'display') {
      this.callbacks.onRemoteAudioStream?.(null);
    }
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  public disconnect() {
    this.cleanupPeerOnly();
    this.role = 'none';
    this.roomCode = '';
    this.callbacks.onStatusChange('idle', '', null);
  }
}
