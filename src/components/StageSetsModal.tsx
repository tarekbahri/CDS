import React from 'react';
import {
  Flame,
  Landmark,
  Layers,
  Radio,
  Sparkles,
  SquareDashedBottom,
  X,
  Zap,
} from 'lucide-react';
import { STAGE_TEMPLATES, type StageTemplateId, type StageTemplateMeta } from '../stage/stageTemplates';

interface StageSetsModalProps {
  open: boolean;
  currentBlockCount: number;
  onClose: () => void;
  onSelectTemplate: (templateId: StageTemplateId) => void;
}

function getTemplateIcon(id: StageTemplateId) {
  switch (id) {
    case 'boiler_room_cage':
      return <Radio className="w-5 h-5 text-rose-400" />;
    case 'festival_mega_rig':
      return <Sparkles className="w-5 h-5 text-cyan-400" />;
    case 'techno_laser_tunnel':
      return <Zap className="w-5 h-5 text-emerald-400" />;
    case 'sky_laser_monument':
      return <Flame className="w-5 h-5 text-amber-400" />;
    case 'empty_arena':
      return <SquareDashedBottom className="w-5 h-5 text-slate-300" />;
  }
}

function getAccentCardClasses(accent: StageTemplateMeta['accent']) {
  switch (accent) {
    case 'rose':
      return 'border-rose-500/35 hover:border-rose-400/75 bg-gradient-to-br from-rose-950/25 via-[#090c12] to-[#07090e]';
    case 'cyan':
      return 'border-cyan-500/35 hover:border-cyan-400/75 bg-gradient-to-br from-cyan-950/25 via-[#090c12] to-[#07090e]';
    case 'emerald':
      return 'border-emerald-500/35 hover:border-emerald-400/75 bg-gradient-to-br from-emerald-950/25 via-[#090c12] to-[#07090e]';
    case 'amber':
      return 'border-amber-500/35 hover:border-amber-400/75 bg-gradient-to-br from-amber-950/25 via-[#090c12] to-[#07090e]';
    default:
      return 'border-white/15 hover:border-white/35 bg-[#080a0f]';
  }
}

export const StageSetsModal: React.FC<StageSetsModalProps> = ({
  open,
  currentBlockCount,
  onClose,
  onSelectTemplate,
}) => {
  if (!open) return null;

  const proTemplates = STAGE_TEMPLATES.filter((t) => t.id !== 'empty_arena');
  const emptyTemplate = STAGE_TEMPLATES.find((t) => t.id === 'empty_arena');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Stage Sets Templates"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3"
    >
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-2xl bg-[#0b0e14] border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-[#090b0f] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Landmark className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold tracking-wider text-white uppercase truncate">
              Stage Sets — Pro Concert Templates
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Stage Sets"
            className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto console-scroll p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-0.5">
            <span>
              One-tap load a pre-rigged arena. Every object stays 100% editable, movable, and savable.
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-300">
              All rigs spawn OFF until POWER ON · Current stage: {currentBlockCount} items
            </span>
          </div>

          {/* 4 Pro Stage Templates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {proTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onSelectTemplate(tpl.id)}
                className={`group text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${getAccentCardClasses(
                  tpl.accent
                )}`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="p-2 rounded-lg bg-black/55 border border-white/10 shrink-0">
                      {getTemplateIcon(tpl.id)}
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {tpl.vibe} · {tpl.itemCount} items
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-sm font-bold text-white group-hover:text-cyan-200 transition-colors">
                      {tpl.name}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{tpl.subtitle}</p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate">{tpl.highlights}</span>
                  <span className="text-xs font-display font-bold text-cyan-300 group-hover:text-white whitespace-nowrap shrink-0 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" />
                    Load Set
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Empty Arena Option */}
          {emptyTemplate && (
            <button
              type="button"
              onClick={() => onSelectTemplate('empty_arena')}
              className="group w-full text-left p-3.5 rounded-xl border border-dashed border-white/20 hover:border-cyan-400/60 bg-[#080a0f] hover:bg-[#0d1119] transition-colors cursor-pointer flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-black/60 border border-white/10 shrink-0">
                  {getTemplateIcon('empty_arena')}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-slate-100 group-hover:text-white">
                    {emptyTemplate.name}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{emptyTemplate.subtitle}</div>
                </div>
              </div>
              <span className="text-xs font-display font-bold text-slate-300 group-hover:text-cyan-300 whitespace-nowrap shrink-0">
                Clear &amp; Start Fresh
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
