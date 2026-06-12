import React, { useState } from "react";
import { 
  Wifi, 
  WifiOff, 
  CloudUpload, 
  CheckCircle2, 
  Camera, 
  AlertTriangle, 
  ChevronRight, 
  MapPin, 
  Calendar, 
  User, 
  Hash,
  ArrowRight,
  Plus
} from "lucide-react";

export function InspectionOverview() {
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<"synced" | "pending">("pending");
  const pendingCount = 3;

  return (
    <div className="flex justify-center items-center min-h-screen bg-black/90 p-4 font-sans">
      <div className="w-[390px] h-[844px] bg-[#0f1115] text-slate-300 rounded-[40px] shadow-2xl overflow-hidden flex flex-col border-4 border-slate-800 relative ring-1 ring-slate-900">
        
        {/* Status Bar Mock */}
        <div className="h-12 w-full flex justify-between items-center px-6 text-[13px] font-medium text-slate-400 bg-[#0f1115] z-10">
          <span>09:41</span>
          <div className="flex gap-2 items-center">
            <span className="flex gap-1">
              <div className="w-1 h-3 bg-slate-400 rounded-sm"></div>
              <div className="w-1 h-3 bg-slate-400 rounded-sm"></div>
              <div className="w-1 h-3 bg-slate-400 rounded-sm"></div>
              <div className="w-1 h-3 bg-slate-600 rounded-sm"></div>
            </span>
            <div className="w-6 h-3 border border-slate-400 rounded-sm p-[1px]">
              <div className="w-4 h-full bg-slate-400 rounded-sm"></div>
            </div>
          </div>
        </div>

        {/* Header */}
        <header className="px-5 pt-2 pb-5 border-b border-slate-800/80 bg-slate-900/40">
          <div className="flex justify-between items-start mb-4">
            <div>
              <div className="flex items-center gap-2 text-amber-500 mb-1">
                <Hash className="w-4 h-4" />
                <h1 className="text-xl font-bold tracking-tight text-white">NC-0145-A</h1>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <MapPin className="w-3.5 h-3.5" />
                <span className="font-medium">Route US-74</span>
              </div>
            </div>
            
            {/* Connection Status */}
            <button 
              onClick={() => setIsOnline(!isOnline)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                isOnline ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
              }`}
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? 'Online' : 'Offline'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs text-slate-400 bg-black/40 p-3 rounded-xl border border-slate-800">
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>Oct 24, 2023</span>
            </div>
            <div className="flex items-center gap-2">
              <User className="w-3.5 h-3.5 text-slate-500" />
              <span>J. Miller</span>
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto pb-8 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          
          {/* Mission Progress */}
          <section className="px-5 py-6 space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Mission Status</h2>
            
            <div className="bg-slate-800/40 border border-slate-800 rounded-2xl p-4 flex items-center gap-5">
              {/* Radial Progress */}
              <div className="relative w-16 h-16 flex-shrink-0">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-800"
                    strokeWidth="3"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-amber-500"
                    strokeDasharray="58, 100"
                    strokeWidth="3"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center flex-col">
                  <span className="text-sm font-bold text-white leading-none">7</span>
                  <span className="text-[9px] text-slate-400 font-medium">/12</span>
                </div>
              </div>
              
              <div className="flex-1">
                <h3 className="font-semibold text-white text-sm mb-1">Standard Shots</h3>
                <p className="text-xs text-slate-400">5 required angles remaining</p>
              </div>
            </div>

            <div className="bg-rose-950/20 border border-rose-900/30 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-500/10 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-rose-500" />
                </div>
                <div>
                  <h3 className="font-semibold text-rose-50 text-sm">Defects Logged</h3>
                  <p className="text-xs text-rose-400/70">Requires attention</p>
                </div>
              </div>
              <div className="text-xl font-black text-rose-400">4</div>
            </div>
          </section>

          {/* Action Grid */}
          <section className="px-5 py-2 space-y-3">
            <button className="w-full relative overflow-hidden group bg-gradient-to-r from-amber-600 to-amber-500 rounded-2xl p-5 flex items-center justify-between shadow-lg shadow-amber-900/20 active:scale-[0.98] transition-all">
              <div className="relative z-10 flex flex-col items-start">
                <span className="text-amber-950 font-black text-xs uppercase tracking-wide mb-1 flex items-center gap-2">
                  <Camera className="w-3.5 h-3.5" />
                  Capture
                </span>
                <span className="text-white font-semibold text-lg">Continue Standard</span>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white backdrop-blur-sm z-10">
                <ArrowRight className="w-5 h-5" />
              </div>
              {/* Decorative background element */}
              <div className="absolute -right-8 -top-8 w-32 h-32 bg-white/10 rounded-full blur-2xl group-hover:bg-white/20 transition-all"></div>
            </button>

            <button className="w-full bg-slate-800/60 border border-slate-700 hover:bg-slate-800 rounded-2xl p-5 flex items-center justify-between active:scale-[0.98] transition-all">
              <div className="flex flex-col items-start">
                <span className="text-rose-400 font-bold text-xs uppercase tracking-wide mb-1 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Issue Found?
                </span>
                <span className="text-white font-semibold text-base">Log a Defect</span>
              </div>
              <div className="w-10 h-10 rounded-full bg-slate-700/50 border border-slate-600 flex items-center justify-center text-slate-300">
                <Plus className="w-5 h-5" />
              </div>
            </button>
          </section>

          {/* Recent Activity */}
          <section className="px-5 py-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Recent Activity</h2>
              <button className="text-xs text-amber-500 font-medium hover:text-amber-400">View All</button>
            </div>
            
            <div className="space-y-3">
              {[
                { name: "Elevation Profile", time: "2 min ago", type: "Standard" },
                { name: "Deck Underside", time: "15 min ago", type: "Standard" },
                { name: "Spalling on Pier 3", time: "42 min ago", type: "Defect", isDefect: true },
              ].map((activity, i) => (
                <div key={i} className="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-800/40 transition-colors border border-transparent hover:border-slate-800 cursor-pointer">
                  <div className="w-12 h-12 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center flex-shrink-0 overflow-hidden relative">
                    <Camera className="w-4 h-4 text-slate-600" />
                    {activity.isDefect && (
                      <div className="absolute top-0 right-0 w-3 h-3 bg-rose-500 rounded-bl-lg"></div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-medium text-slate-200 truncate">{activity.name}</h4>
                    <div className="flex items-center gap-2 text-xs mt-0.5">
                      <span className={activity.isDefect ? "text-rose-400 font-medium" : "text-amber-500 font-medium"}>{activity.type}</span>
                      <span className="text-slate-600">•</span>
                      <span className="text-slate-500">{activity.time}</span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-600" />
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Sync Footer */}
        <div 
          onClick={() => setSyncStatus(syncStatus === "pending" ? "synced" : "pending")}
          className={`px-5 py-4 border-t cursor-pointer transition-colors ${
            syncStatus === "pending" 
              ? "bg-indigo-950/30 border-indigo-900/50" 
              : "bg-emerald-950/20 border-emerald-900/30"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                syncStatus === "pending" ? "bg-indigo-500/20 text-indigo-400" : "bg-emerald-500/20 text-emerald-400"
              }`}>
                {syncStatus === "pending" ? <CloudUpload className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">
                  {syncStatus === "pending" ? "Sync Pending" : "All Synced"}
                </h4>
                <p className={`text-xs ${syncStatus === "pending" ? "text-indigo-300" : "text-emerald-400/70"}`}>
                  {syncStatus === "pending" ? `${pendingCount} photos waiting for Wi-Fi` : "Up to date with cloud"}
                </p>
              </div>
            </div>
            {syncStatus === "pending" && (
              <button className="text-xs font-semibold bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1.5 rounded-lg transition-colors">
                Sync Now
              </button>
            )}
          </div>
        </div>
        
        {/* Home Indicator */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-1/3 h-1 bg-slate-600 rounded-full"></div>
      </div>
    </div>
  );
}
