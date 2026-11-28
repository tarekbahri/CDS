import React from 'react';
import { Camera } from 'lucide-react';
import { CAMERA_PRESETS, type CameraPresetId } from '../types/stage';

interface CameraBarProps {
  activePreset: CameraPresetId;
  onSelectPreset: (id: CameraPresetId) => void;
  showCinemaOrbit?: boolean;
  cinemaOrbit?: boolean;
  onToggleCinemaOrbit?: () => void;
}

const PRESET_ORDER: CameraPresetId[] = ['front', 'top', 'dj', 'rail', 'crowd'];

export const CameraBar: React.FC<CameraBarProps> = ({
  activePreset,
  onSelectPreset,
  showCinemaOrbit = false,
  cinemaOrbit = false,
  onToggleCinemaOrbit,
}) => {
  return (
    <div
      className="absolute top-3 right-3 z-20 flex items-center gap-1 p-1 rounded-lg bg-[#0b0f17]/90 border border-white/12 shadow-xl max-w-[calc(100vw-24px)] overflow-x-auto"
      role="group"
      aria-label="Camera Presets"
    >
      <span className="hidden sm:flex items-center px-2 text-slate-400 shrink-0">
        <Camera className="w-3.5 h-3.5" />
      </span>
      {PRESET_ORDER.map((id) => {
        const isActive = !cinemaOrbit && activePreset === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectPreset(id)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
              isActive
                ? 'bg-white/15 text-white border border-white/20'
                : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            {CAMERA_PRESETS[id].label}
          </button>
        );
      })}

      {showCinemaOrbit && onToggleCinemaOrbit && (
        <>
          <span className="w-px h-4 bg-white/12 mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={onToggleCinemaOrbit}
            aria-pressed={cinemaOrbit}
            title="Smoothly orbit and glide the 3D camera around the stage and DJ booth"
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] flex items-center gap-1 border ${
              cinemaOrbit
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                : 'bg-white/5 text-slate-300 hover:text-white hover:bg-white/10 border-white/10'
            }`}
          >
            <span aria-hidden="true">🎬</span>
            <span className="hidden sm:inline">Cinema Camera Orbit</span>
            <span className="sm:hidden">Cinema Orbit</span>
          </button>
        </>
      )}
    </div>
  );
};
