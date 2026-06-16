import React from "react";
import { Search, Plus, CloudUpload, Smartphone, FileText, RefreshCw, Settings, CheckCircle2 } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

const logs = [
  {
    id: "BM-2024-0041",
    structureId: "NC Bridge #110-045",
    dot: "NCDOT",
    date: "Jun 14",
    status: "pending",
  },
  {
    id: "BM-2024-0040",
    structureId: "NC Bridge #110-032",
    dot: "NCDOT",
    date: "Jun 12",
    status: "synced",
  },
  {
    id: "BM-2024-0039",
    structureId: "TX Bridge #SH183-W",
    dot: "TxDOT",
    date: "Jun 10",
    status: "synced",
  },
  {
    id: "BM-2024-0038",
    structureId: "SC Bridge #FY-0091",
    dot: "SCDOT",
    date: "Jun 8",
    status: "local",
  },
];

const dotColors: Record<string, { bg: string; text: string; accent: string }> = {
  NCDOT: { bg: "bg-blue-50", text: "text-blue-700", accent: "bg-blue-500" },
  TxDOT: { bg: "bg-red-50", text: "text-red-700", accent: "bg-red-500" },
  SCDOT: { bg: "bg-emerald-50", text: "text-emerald-700", accent: "bg-emerald-500" },
};

export function InspectionCards() {
  return (
    <div className="w-[390px] h-[844px] overflow-hidden relative flex flex-col bg-[#f8fafc] font-sans">
      {/* Header */}
      <header className="flex-none h-16 bg-white px-5 flex items-center justify-between border-b border-slate-200 z-10 shadow-sm">
        <h1 className="text-[22px] font-bold text-slate-800 tracking-tight">Inspection Logs</h1>
        <div className="flex items-center gap-4">
          <button className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors">
            <Search size={22} strokeWidth={2.5} />
          </button>
          <Avatar className="w-9 h-9 border border-slate-200 shadow-sm">
            <AvatarFallback className="bg-slate-100 text-slate-600 text-sm font-bold">JM</AvatarFallback>
          </Avatar>
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4 pb-32">
        {logs.map((log) => {
          const color = dotColors[log.dot] || dotColors.NCDOT;
          return (
            <div key={log.id} className="bg-white rounded-2xl shadow-md shadow-slate-200/50 border border-slate-100 overflow-hidden relative transition-transform active:scale-[0.98]">
              {/* Accent top border */}
              <div className={`absolute top-0 left-0 right-0 h-1 ${color.accent}`} />
              
              <div className="p-5 pt-6">
                <div className="font-mono text-[22px] leading-tight font-bold text-slate-900 tracking-tight mb-1.5">
                  {log.structureId}
                </div>
                <div className="text-[15px] font-medium text-slate-500 mb-5">
                  {log.id}
                </div>
                
                <div className="flex items-center justify-between mt-auto">
                  <div className="flex items-center gap-2.5">
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-md uppercase tracking-wider ${color.bg} ${color.text}`}>
                      {log.dot}
                    </span>
                    <span className="text-[14px] text-slate-500 font-semibold">{log.date}</span>
                  </div>
                  <div className="flex items-center">
                    {log.status === "pending" && (
                      <div className="flex items-center gap-1.5 text-amber-500 bg-amber-50 px-2 py-1 rounded-full">
                        <CloudUpload size={16} strokeWidth={2.5} />
                        <span className="text-[11px] font-bold uppercase tracking-wider">Pending</span>
                      </div>
                    )}
                    {log.status === "synced" && (
                      <div className="flex items-center gap-1 text-emerald-500">
                        <CheckCircle2 size={20} strokeWidth={2.5} />
                      </div>
                    )}
                    {log.status === "local" && (
                      <div className="flex items-center gap-1.5 text-slate-400 bg-slate-100 px-2 py-1 rounded-full">
                        <Smartphone size={14} strokeWidth={2.5} />
                        <span className="text-[11px] font-bold uppercase tracking-wider">Local</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating Action Button */}
      <div className="absolute bottom-24 left-0 right-0 flex justify-center pointer-events-none z-20">
        <button className="pointer-events-auto bg-blue-600 hover:bg-blue-700 text-white shadow-xl shadow-blue-600/30 rounded-full h-[56px] px-7 flex items-center gap-2.5 font-bold text-[17px] transition-transform active:scale-95">
          <Plus size={24} strokeWidth={2.5} />
          New Log
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex-none h-[84px] bg-white border-t border-slate-200 flex items-center justify-around pb-6 pt-2 px-2 z-10 shadow-[0_-4px_20px_rgba(0,0,0,0.02)]">
        <button className="flex flex-col items-center justify-center gap-1 w-20 text-blue-600">
          <FileText size={24} strokeWidth={2.5} className="fill-blue-50" />
          <span className="text-[11px] font-bold">Logs</span>
        </button>
        <button className="flex flex-col items-center justify-center gap-1 w-20 text-slate-400 hover:text-slate-600 transition-colors">
          <RefreshCw size={24} strokeWidth={2} />
          <span className="text-[11px] font-semibold">Sync</span>
        </button>
        <button className="flex flex-col items-center justify-center gap-1 w-20 text-slate-400 hover:text-slate-600 transition-colors">
          <Settings size={24} strokeWidth={2} />
          <span className="text-[11px] font-semibold">Settings</span>
        </button>
      </div>
    </div>
  );
}
