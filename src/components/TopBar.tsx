import React, { useRef } from 'react';
import {
  Archive,
  Download,
  FolderOpen,
  Hammer,
  Headphones,
  Loader2,
  Music,
  Pause,
  Play,
  Power,
  Save,
  Sliders,
  Smartphone,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { AppMode, AudioStatus } from '../types/stage';
import type { DualConnectionStatus, DualScreenRole } from '../sync/DualScreenPeer';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  mode: AppMode;
  masterPower: boolean;
  onTogglePower: () => void;
  onChangeMode: (mode: AppMode) => void;
  dualRole: DualScreenRole;
  dualStatus: DualConnectionStatus;
  dualRoomCode: string;
  onOpenDualScreen: () => void;
  onOpenSaveProject: () => void;
  onOpenLoadProject: () => void;
  onDownloadSingleHtml: () => void;
  isPackagingZip: boolean;
  onDownloadSourceZip: () => void;
  audioStatus: AudioStatus;
  onUploadMusic: (file: File) => void;
  onToggleAudioPlayPause: () => void;
  onStopAudio: () => void;
  djBrandText: string;
  onChangeDjBrand: (text: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  mode,
  masterPower,
  onTogglePower,
  onChangeMode,
  dualRole,
  dualStatus,
  dualRoomCode,
  onOpenDualScreen,
  onOpenSaveProject,
  onOpenLoadProject,
  onDownloadSingleHtml,
  isPackagingZip,
  onDownloadSourceZip,
  audioStatus,
  onUploadMusic,
  onToggleAudioPlayPause,
  onStopAudio,
  djBrandText,
  onChangeDjBrand,
}) => {
  const isDualActive = dualRole !== 'none';
  const musicInputRef = useRef<HTMLInputElement | null>(null);

  const handleMusicFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadMusic(file);
    e.target.value = '';
  };

  const hasAudioTrack = audioStatus.source === 'file' && Boolean(audioStatus.trackName);

  return (
    <header className="relative z-30 min-h-13 py-1 bg-[#08090d] border-b border-white/10 flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 sm:gap-2.5 shrink-0 safe-area-header">
      {/* Brand Wordmark + Custom DJ Artist Branding */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-display text-sm sm:text-lg font-bold tracking-wider text-white whitespace-nowrap">
          BEYOND<span className="text-cyan-400">3D</span>
        </span>
        <div
          title="Custom DJ Name / Logo Text (renders on DJ Booth, LogoLas 24 & LED Video Wall)"
          className="flex items-center gap-1 px-1.5 h-7 rounded-md bg-[#11141c] border border-amber-400/30 focus-within:border-amber-400"
        >
          <Headphones className="w-3 h-3 text-amber-300 shrink-0" />
          <input
            type="text"
            maxLength={18}
            value={djBrandText}
            onChange={(e) => onChangeDjBrand(e.target.value)}
            placeholder="DJ Brand"
            aria-label="DJ Name or Logo Text"
            className="w-20 sm:w-28 bg-transparent text-[11px] font-display font-bold tracking-wider text-white placeholder:text-slate-500 outline-none"
          />
        </div>
      </div>

      {/* 3-Mode Workflow Bar + Master Power Button */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 max-w-full overflow-x-auto console-scroll">
        <nav
          aria-label="3-Mode Workflow Navigation"
          className="flex items-center p-1 bg-[#111319] border border-white/10 rounded-lg shrink-0 gap-0.5"
        >
          <button
            type="button"
            onClick={() => onChangeMode('builder')}
            title="Mode 1: 3D Stage & Rigging Construction"
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md text-[10.5px] sm:text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'builder'
                ? 'bg-cyan-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Hammer className="w-3.5 h-3.5 shrink-0" />
            <span>1. BUILDER</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('fx_setup')}
            title="Mode 2: Fixture Calibration, Safety Zones, Logo/IVL/LED Setup & Cues"
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md text-[10.5px] sm:text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'fx_setup'
                ? 'bg-violet-500 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">2. FX SETUP</span>
            <span className="hidden sm:inline">2. FX &amp; RIG SETUP</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('console')}
            title="Mode 3: Pro Manual Show Control & Dual-Screen"
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md text-[10.5px] sm:text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'console'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">3. LIVE</span>
            <span className="hidden sm:inline">3. LIVE CONSOLE</span>
          </button>
        </nav>

        {/* Master Power Switch (POWER ON / BLACKOUT) */}
        <button
          type="button"
          onClick={onTogglePower}
          title={
            masterPower
              ? 'Show Power ON — Click for instant BLACKOUT'
              : 'BLACKOUT — Click to turn Show Power ON'
          }
          className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-bold tracking-wider border transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
            masterPower
              ? 'bg-emerald-500 border-emerald-300 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.45)]'
              : 'bg-[#171115] border-rose-500/50 text-rose-300 hover:border-emerald-400/70 hover:text-emerald-300'
          }`}
        >
          {masterPower ? (
            <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
          ) : (
            <Power className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{masterPower ? 'POWER ON' : 'BLACKOUT'}</span>
        </button>
      </div>

      {/* Music Upload, Project Manager, Dual-Screen Link, PWA Install & Exports */}
      <div className="flex items-center gap-1.5 shrink-0 relative">
        <input
          ref={musicInputRef}
          type="file"
          accept=".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/wav,audio/*"
          onChange={handleMusicFileChange}
          className="hidden"
          aria-label="Upload Music MP3 File"
        />

        <div
          className={`flex items-center rounded-lg border transition-colors shrink-0 min-h-[34px] ${
            hasAudioTrack
              ? audioStatus.isPlaying
                ? 'bg-fuchsia-500/15 border-fuchsia-400/55 text-fuchsia-200'
                : 'bg-[#12141b] border-fuchsia-400/35 text-slate-200'
              : 'bg-[#12141b] border-fuchsia-500/30 text-slate-100 hover:border-fuchsia-400/70'
          }`}
        >
          <button
            type="button"
            onClick={() => musicInputRef.current?.click()}
            title={
              hasAudioTrack
                ? `Loaded: ${audioStatus.trackName} — Click to upload another MP3`
                : 'Upload Music (MP3 / Audio)'
            }
            aria-label="Upload Music MP3"
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap min-h-[32px]"
          >
            <Music
              className={`w-3.5 h-3.5 shrink-0 ${
                audioStatus.isPlaying ? 'text-fuchsia-300 animate-pulse' : 'text-fuchsia-300'
              }`}
            />
            {hasAudioTrack && (
              <span className="hidden xl:inline max-w-[110px] truncate text-[11px] font-medium">
                {audioStatus.trackName}
              </span>
            )}
          </button>

          {hasAudioTrack && (
            <>
              <button
                type="button"
                onClick={onToggleAudioPlayPause}
                title={audioStatus.isPlaying ? 'Pause Music' : 'Play Music'}
                aria-label={audioStatus.isPlaying ? 'Pause Music' : 'Play Music'}
                className="px-1.5 py-1.5 text-fuchsia-200 hover:text-white hover:bg-white/10 border-l border-white/10 cursor-pointer min-h-[32px] flex items-center"
              >
                {audioStatus.isPlaying ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={onStopAudio}
                title="Stop & Unload Music"
                aria-label="Stop Music"
                className="px-1.5 py-1.5 text-slate-400 hover:text-rose-300 hover:bg-white/10 border-l border-white/10 rounded-r-lg cursor-pointer min-h-[32px] flex items-center"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          )}
        </div>

        {/* Project Manager Save / Load Icons */}
        <div className="flex items-center rounded-lg bg-[#12141b] border border-white/15 shrink-0 min-h-[34px]">
          <button
            type="button"
            onClick={onOpenSaveProject}
            title="Save Project / Export JSON"
            aria-label="Save Project"
            className="flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-emerald-300 hover:text-white hover:bg-emerald-500/20 rounded-l-lg cursor-pointer min-h-[32px]"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Save</span>
          </button>
          <button
            type="button"
            onClick={onOpenLoadProject}
            title="Load Project / Import JSON"
            aria-label="Load Project"
            className="flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-amber-300 hover:text-white hover:bg-amber-500/20 border-l border-white/10 rounded-r-lg cursor-pointer min-h-[32px]"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Load</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenDualScreen}
          title="Dual-Screen Link (iPhone Stage Display + Remote Console)"
          className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
            isDualActive && dualStatus === 'connected'
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
              : isDualActive
              ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
              : 'bg-[#12141b] border-cyan-500/30 text-slate-100 hover:border-cyan-400/70'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
          <span className="hidden sm:inline">
            {isDualActive && dualRoomCode ? `Link: ${dualRoomCode}` : 'Dual-Screen Link'}
          </span>
        </button>

        <PWAInstallButton />

        <button
          type="button"
          onClick={onDownloadSingleHtml}
          title="Download standalone single-file HTML version"
          className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-[#111319] border border-white/10 text-slate-300 hover:text-white cursor-pointer min-h-[34px]"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">.HTML</span>
        </button>

        <button
          type="button"
          onClick={onDownloadSourceZip}
          disabled={isPackagingZip}
          title="Export entire BEYOND3D project source code as beyond3d-stage-app.zip"
          className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
            isPackagingZip
              ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200 cursor-wait'
              : 'bg-[#12141b] border-cyan-500/35 text-cyan-300 hover:bg-cyan-500/15 hover:border-cyan-400/70 cursor-pointer'
          }`}
        >
          {isPackagingZip ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Archive className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="hidden sm:inline">
            {isPackagingZip ? 'Packaging ZIP...' : 'Source ZIP'}
          </span>
          <span className="sm:hidden">{isPackagingZip ? 'ZIP...' : 'ZIP'}</span>
        </button>
      </div>
    </header>
  );
};
