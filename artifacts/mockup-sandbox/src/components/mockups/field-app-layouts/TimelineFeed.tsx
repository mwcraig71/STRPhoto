import React from "react";
import { Filter, Plus, FileText, RefreshCw, Settings, RefreshCcw, CloudOff, Cloud, CheckCircle2 } from "lucide-react";

export function TimelineFeed() {
  return (
    <div className="w-[390px] h-[844px] overflow-hidden relative flex flex-col bg-[#0f172a] text-slate-200 font-sans">
      {/* Header */}
      <div className="flex-none px-5 py-6 pb-4 flex justify-between items-start z-10 bg-[#0f172a]/95 backdrop-blur">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            Bridge Monkey <span className="text-xl">🐒</span>
          </h1>
          <p className="text-sm text-teal-500/80 font-medium tracking-wide uppercase mt-1">
            Field Journal
          </p>
        </div>
        <button className="p-2 rounded-full bg-slate-800/50 text-slate-300 hover:text-white transition-colors">
          <Filter size={20} strokeWidth={2.5} />
        </button>
      </div>

      {/* Main Content (Scrollable) */}
      <div className="flex-1 overflow-y-auto pb-32 no-scrollbar relative">
        <div className="px-5">
          {/* Timeline continuous line */}
          <div className="absolute left-[39px] top-4 bottom-0 w-[2px] bg-slate-800 z-0"></div>

          {/* Group: Today */}
          <div className="relative z-10 mb-8 pt-4">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-[8px] h-[8px] rounded-full bg-slate-800 ml-[-4px] ring-4 ring-[#0f172a]"></div>
              <h2 className="text-xs font-bold text-teal-400 uppercase tracking-widest bg-[#0f172a] pr-3">
                Today — Jun 16
              </h2>
              <div className="h-[1px] flex-1 bg-gradient-to-r from-slate-800 to-transparent"></div>
            </div>
            <div className="pl-8 text-sm text-slate-500 italic">No entries yet today.</div>
          </div>

          {/* Group: Jun 14 */}
          <div className="relative z-10 mb-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-[8px] h-[8px] rounded-full bg-slate-800 ml-[-4px] ring-4 ring-[#0f172a]"></div>
              <h2 className="text-xs font-bold text-teal-400 uppercase tracking-widest bg-[#0f172a] pr-3">
                Jun 14
              </h2>
              <div className="h-[1px] flex-1 bg-gradient-to-r from-slate-800 to-transparent"></div>
            </div>

            <div className="pl-8 relative">
              {/* Log Item: Pending */}
              <div className="absolute left-[-5px] top-2 w-[12px] h-[12px] rounded-full border-2 border-amber-500 bg-[#0f172a]"></div>
              <div className="mb-8">
                <div className="flex justify-between items-start mb-1">
                  <h3 className="text-base font-semibold text-white">BM-2024-0041</h3>
                  <div className="text-xs text-amber-500 font-medium bg-amber-500/10 px-2 py-0.5 rounded-full flex items-center gap-1 border border-amber-500/20">
                    <RefreshCw size={10} className="animate-spin-slow" /> Pending
                  </div>
                </div>
                <div className="text-sm font-mono text-teal-500/90 mb-2">NC Bridge #110-045</div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[10px] uppercase font-bold text-slate-300 bg-slate-800 px-2 py-1 rounded">NCDOT</span>
                  <span className="text-xs text-slate-400">Team Alpha</span>
                </div>
              </div>
            </div>
          </div>

          {/* Group: Jun 12 */}
          <div className="relative z-10 mb-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-[8px] h-[8px] rounded-full bg-slate-800 ml-[-4px] ring-4 ring-[#0f172a]"></div>
              <h2 className="text-xs font-bold text-teal-400 uppercase tracking-widest bg-[#0f172a] pr-3">
                Jun 12
              </h2>
              <div className="h-[1px] flex-1 bg-gradient-to-r from-slate-800 to-transparent"></div>
            </div>

            <div className="pl-8 relative">
              {/* Log Item: Synced */}
              <div className="absolute left-[-5px] top-2 w-[12px] h-[12px] rounded-full bg-teal-500 ring-2 ring-[#0f172a]"></div>
              <div className="mb-8">
                <div className="flex justify-between items-start mb-1">
                  <h3 className="text-base font-semibold text-white">BM-2024-0040</h3>
                  <div className="text-xs text-teal-400 font-medium flex items-center gap-1">
                    <CheckCircle2 size={12} /> Synced
                  </div>
                </div>
                <div className="text-sm font-mono text-teal-500/90 mb-2">NC Bridge #110-032</div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[10px] uppercase font-bold text-slate-300 bg-slate-800 px-2 py-1 rounded">NCDOT</span>
                  <span className="text-xs text-slate-400">Team Alpha</span>
                </div>
              </div>
            </div>
          </div>

          {/* Group: Jun 10 */}
          <div className="relative z-10 mb-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-[8px] h-[8px] rounded-full bg-slate-800 ml-[-4px] ring-4 ring-[#0f172a]"></div>
              <h2 className="text-xs font-bold text-teal-400 uppercase tracking-widest bg-[#0f172a] pr-3">
                Jun 10
              </h2>
              <div className="h-[1px] flex-1 bg-gradient-to-r from-slate-800 to-transparent"></div>
            </div>

            <div className="pl-8 relative">
              {/* Log Item: Synced */}
              <div className="absolute left-[-5px] top-2 w-[12px] h-[12px] rounded-full bg-teal-500 ring-2 ring-[#0f172a]"></div>
              <div className="mb-8">
                <div className="flex justify-between items-start mb-1">
                  <h3 className="text-base font-semibold text-white">BM-2024-0039</h3>
                  <div className="text-xs text-teal-400 font-medium flex items-center gap-1">
                    <CheckCircle2 size={12} /> Synced
                  </div>
                </div>
                <div className="text-sm font-mono text-teal-500/90 mb-2">TX Bridge #SH183-W</div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[10px] uppercase font-bold text-slate-300 bg-slate-800 px-2 py-1 rounded">TxDOT</span>
                  <span className="text-xs text-slate-400">Team Bravo</span>
                </div>
              </div>
            </div>
          </div>

          {/* Group: Jun 8 */}
          <div className="relative z-10 mb-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-[8px] h-[8px] rounded-full bg-slate-800 ml-[-4px] ring-4 ring-[#0f172a]"></div>
              <h2 className="text-xs font-bold text-teal-400 uppercase tracking-widest bg-[#0f172a] pr-3">
                Jun 8
              </h2>
              <div className="h-[1px] flex-1 bg-gradient-to-r from-slate-800 to-transparent"></div>
            </div>

            <div className="pl-8 relative">
              {/* Log Item: Local Only */}
              <div className="absolute left-[-5px] top-2 w-[12px] h-[12px] rounded-full border-2 border-slate-500 bg-[#0f172a]"></div>
              <div className="mb-8">
                <div className="flex justify-between items-start mb-1">
                  <h3 className="text-base font-semibold text-white">BM-2024-0038</h3>
                  <div className="text-xs text-slate-400 font-medium bg-slate-800/80 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CloudOff size={10} /> Local
                  </div>
                </div>
                <div className="text-sm font-mono text-teal-500/90 mb-2">SC Bridge #FY-0091</div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[10px] uppercase font-bold text-slate-300 bg-slate-800 px-2 py-1 rounded">SCDOT</span>
                  <span className="text-xs text-slate-400">Team Delta</span>
                </div>
              </div>
            </div>
          </div>
          
        </div>
      </div>

      {/* Floating Action Button */}
      <div className="absolute bottom-24 right-5 z-40">
        <button className="flex items-center gap-2 bg-teal-500 hover:bg-teal-400 text-[#0f172a] px-5 py-3.5 rounded-full shadow-lg shadow-teal-500/20 font-bold tracking-wide transition-transform active:scale-95">
          <Plus size={20} strokeWidth={3} />
          New Log
        </button>
      </div>

      {/* Tab Bar */}
      <div className="absolute bottom-0 left-0 right-0 h-[84px] bg-[#0f172a]/95 backdrop-blur border-t border-slate-800/80 flex items-center justify-around px-2 pb-5 z-50">
        <button className="flex flex-col items-center justify-center w-20 gap-1 text-teal-400">
          <FileText size={24} strokeWidth={2.5} />
          <span className="text-[10px] font-bold tracking-wider uppercase">Logs</span>
        </button>
        <button className="flex flex-col items-center justify-center w-20 gap-1 text-slate-500 hover:text-slate-300 transition-colors">
          <RefreshCcw size={24} strokeWidth={2} />
          <span className="text-[10px] font-bold tracking-wider uppercase">Sync</span>
        </button>
        <button className="flex flex-col items-center justify-center w-20 gap-1 text-slate-500 hover:text-slate-300 transition-colors">
          <Settings size={24} strokeWidth={2} />
          <span className="text-[10px] font-bold tracking-wider uppercase">Settings</span>
        </button>
      </div>
    </div>
  );
}
