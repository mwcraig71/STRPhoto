import React, { useState } from "react";
import { Mic, Navigation2, MapPin, Clock, ArrowUpFromLine, Activity } from "lucide-react";

const severityColors = {
  1: "bg-emerald-500/20 text-emerald-400 border-emerald-500/50",
  2: "bg-lime-500/20 text-lime-400 border-lime-500/50",
  3: "bg-amber-500/20 text-amber-400 border-amber-500/50",
  4: "bg-orange-500/20 text-orange-400 border-orange-500/50",
  5: "bg-red-500/20 text-red-400 border-red-500/50",
};

const components = [
  "Deck",
  "Girder",
  "Pier",
  "Abutment",
  "Bearing",
  "Railing",
  "Joint",
  "Drainage",
];

export function DefectQuickLog() {
  const [selectedComponent, setSelectedComponent] = useState("Girder");
  const [severity, setSeverity] = useState<number | null>(3);
  const [description, setDescription] = useState("");

  return (
    <div className="flex justify-center items-center min-h-screen bg-black font-sans text-slate-200">
      <div className="relative w-[390px] h-[844px] bg-[#1a1a1c] overflow-hidden flex flex-col ring-1 ring-white/10 shadow-2xl">
        {/* Background Photo Preview */}
        <div className="absolute inset-0 z-0 h-[45%]">
          <img
            src="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=2000&auto=format&fit=crop"
            alt="Defect"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1a1a1c] via-[#1a1a1c]/80 to-transparent" />
        </div>

        {/* Telemetry Bar - Monospace, utilitarian */}
        <div className="relative z-10 flex flex-wrap gap-2 p-3 mt-12 mb-auto font-mono text-[10px] tracking-wider uppercase text-amber-500/80">
          <div className="flex items-center gap-1.5 bg-black/60 px-2 py-1 rounded backdrop-blur-md border border-amber-500/20">
            <Navigation2 className="w-3 h-3" />
            N 42° E
          </div>
          <div className="flex items-center gap-1.5 bg-black/60 px-2 py-1 rounded backdrop-blur-md border border-amber-500/20">
            <MapPin className="w-3 h-3" />
            35.2271°N 80.8431°W
          </div>
          <div className="flex items-center gap-1.5 bg-black/60 px-2 py-1 rounded backdrop-blur-md border border-amber-500/20">
            <ArrowUpFromLine className="w-3 h-3" />
            682 FT
          </div>
          <div className="flex items-center gap-1.5 bg-black/60 px-2 py-1 rounded backdrop-blur-md border border-amber-500/20">
            <Clock className="w-3 h-3" />
            14:32:09 EST
          </div>
        </div>

        {/* Form Sheet */}
        <div className="relative z-10 flex flex-col flex-1 bg-[#121214] border-t border-white/10 rounded-t-3xl p-5 gap-6 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
          <div className="w-12 h-1.5 bg-white/10 rounded-full mx-auto -mt-2 mb-2" />

          {/* Component Selection */}
          <div className="flex flex-col gap-3">
            <h3 className="text-xs font-bold tracking-widest text-slate-400 uppercase flex items-center gap-2">
              <Activity className="w-3.5 h-3.5" />
              Element
            </h3>
            <div className="flex flex-wrap gap-2">
              {components.map((comp) => (
                <button
                  key={comp}
                  onClick={() => setSelectedComponent(comp)}
                  className={`px-4 py-3 rounded-lg font-medium text-sm transition-colors border ${
                    selectedComponent === comp
                      ? "bg-amber-500 text-black border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.2)]"
                      : "bg-[#1a1a1c] text-slate-300 border-white/5 hover:bg-white/5"
                  }`}
                >
                  {comp}
                </button>
              ))}
            </div>
          </div>

          {/* Severity */}
          <div className="flex flex-col gap-3 mt-2">
            <h3 className="text-xs font-bold tracking-widest text-slate-400 uppercase">
              Severity Rating
            </h3>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((level) => {
                const isSelected = severity === level;
                return (
                  <button
                    key={level}
                    onClick={() => setSeverity(level)}
                    className={`flex-1 aspect-square rounded-xl flex items-center justify-center text-xl font-bold border transition-all ${
                      isSelected
                        ? severityColors[level as keyof typeof severityColors]
                        : "bg-[#1a1a1c] text-slate-500 border-white/5 hover:bg-white/5"
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Description */}
          <div className="flex flex-col gap-3 mt-2">
            <h3 className="text-xs font-bold tracking-widest text-slate-400 uppercase">
              Notes
            </h3>
            <div className="relative">
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add defect details..."
                className="w-full bg-[#1a1a1c] border border-white/5 rounded-xl px-4 py-4 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50 transition-colors pr-12"
              />
              <button className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-amber-500 transition-colors bg-white/5 rounded-lg">
                <Mic className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 mt-auto pt-4 pb-6">
            <button className="flex-1 py-4 rounded-xl font-bold text-sm bg-amber-500 text-black hover:bg-amber-400 transition-colors active:scale-[0.98]">
              SAVE & NEXT
            </button>
            <button className="px-6 py-4 rounded-xl font-bold text-sm bg-[#1a1a1c] text-slate-300 border border-white/10 hover:bg-white/5 transition-colors active:scale-[0.98]">
              DISCARD
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
