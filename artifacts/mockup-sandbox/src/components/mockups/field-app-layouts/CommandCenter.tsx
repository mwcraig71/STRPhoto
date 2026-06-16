import React from 'react';
import { Plus, LayoutList, RefreshCcw, Settings, WifiOff, CloudUpload, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LogItem {
  id: string;
  structureId: string;
  title: string;
  state: string;
  date: string;
  team: string;
  status: 'pending' | 'synced' | 'local';
}

const SAMPLE_LOGS: LogItem[] = [
  {
    id: 'BM-2024-0041',
    structureId: '#110-045',
    title: 'NC Bridge',
    state: 'NCDOT',
    date: 'Jun 14',
    team: 'Team Alpha',
    status: 'pending',
  },
  {
    id: 'BM-2024-0040',
    structureId: '#110-032',
    title: 'NC Bridge',
    state: 'NCDOT',
    date: 'Jun 12',
    team: 'Team Bravo',
    status: 'synced',
  },
  {
    id: 'BM-2024-0039',
    structureId: '#SH183-W',
    title: 'TX Bridge',
    state: 'TxDOT',
    date: 'Jun 10',
    team: 'Team Alpha',
    status: 'synced',
  },
  {
    id: 'BM-2024-0038',
    structureId: '#FY-0091',
    title: 'SC Bridge',
    state: 'SCDOT',
    date: 'Jun 8',
    team: 'Team Charlie',
    status: 'local',
  },
  {
    id: 'BM-2024-0037',
    structureId: '#220-192',
    title: 'NC Bridge',
    state: 'NCDOT',
    date: 'Jun 7',
    team: 'Team Bravo',
    status: 'synced',
  },
];

export function CommandCenter() {
  return (
    <div 
      className="w-[390px] h-[844px] overflow-hidden relative flex flex-col font-sans"
      style={{ backgroundColor: '#0a0a0a', color: '#e5e5e5' }}
    >
      {/* Header */}
      <header className="flex-none px-4 py-3 flex items-center justify-between border-b border-white/5 z-10" style={{ backgroundColor: '#0a0a0a' }}>
        <div className="flex items-center gap-2">
          <span className="text-xl leading-none">🐒</span>
          <h1 className="font-bold text-xs tracking-widest text-white">BRIDGE MONKEY</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-zinc-500 font-medium uppercase tracking-wider">OCT 24</span>
          <div className="flex items-center gap-1.5 bg-amber-500/10 text-amber-500 px-2 py-0.5 rounded-full text-[10px] font-bold border border-amber-500/20">
            <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            5 PENDING
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4 pb-32 flex flex-col gap-3">
        {SAMPLE_LOGS.map((log) => (
          <div 
            key={log.id} 
            className="relative rounded-lg overflow-hidden flex"
            style={{ backgroundColor: '#141414' }}
          >
            {/* Left Rail */}
            <div 
              className={cn("w-2 shrink-0", {
                'bg-[#f59e0b]': log.status === 'pending',
                'bg-[#22c55e]': log.status === 'synced',
                'bg-[#6b7280]': log.status === 'local',
              })} 
            />
            
            <div className="flex-1 p-3 flex justify-between items-start">
              <div className="flex flex-col gap-1">
                <span className="font-mono font-bold text-base text-white">{log.structureId}</span>
                <span className="text-sm text-zinc-400">{log.id}</span>
                <span className="text-xs font-medium text-zinc-500">{log.title}</span>
              </div>
              
              <div className="flex flex-col items-end gap-1.5">
                <div className="bg-zinc-800/50 text-zinc-300 text-[10px] font-bold px-2 py-0.5 rounded-sm border border-zinc-700/50">
                  {log.state}
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-sm font-medium text-zinc-300">{log.date}</span>
                  <span className="text-[10px] text-zinc-600 mt-0.5">{log.team}</span>
                </div>
                <div className="mt-1">
                  {log.status === 'pending' && <CloudUpload className="w-4 h-4 text-[#f59e0b]" />}
                  {log.status === 'synced' && <CheckCircle2 className="w-4 h-4 text-[#22c55e]" />}
                  {log.status === 'local' && <WifiOff className="w-4 h-4 text-[#6b7280]" />}
                </div>
              </div>
            </div>
          </div>
        ))}
      </main>

      {/* FAB */}
      <button 
        className="absolute bottom-20 right-4 w-14 h-14 rounded-full flex items-center justify-center shadow-lg shadow-orange-500/20 z-20 active:scale-95 transition-transform"
        style={{ backgroundColor: '#f97316' }}
      >
        <Plus className="w-6 h-6 text-white" />
      </button>

      {/* Tab Bar */}
      <nav 
        className="absolute bottom-0 inset-x-0 h-[68px] flex items-center justify-around border-t border-white/5 backdrop-blur-md z-20 pb-2"
        style={{ backgroundColor: 'rgba(10, 10, 10, 0.85)' }}
      >
        <button className="flex-1 h-full flex flex-col items-center justify-center gap-1 text-[#f97316]">
          <LayoutList className="w-6 h-6" />
        </button>
        <button className="flex-1 h-full flex flex-col items-center justify-center gap-1 text-zinc-500 hover:text-zinc-400">
          <RefreshCcw className="w-6 h-6" />
        </button>
        <button className="flex-1 h-full flex flex-col items-center justify-center gap-1 text-zinc-500 hover:text-zinc-400">
          <Settings className="w-6 h-6" />
        </button>
      </nav>
    </div>
  );
}
