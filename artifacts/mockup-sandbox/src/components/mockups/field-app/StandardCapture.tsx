import React, { useState } from "react";
import { 
  Camera, 
  CheckCircle, 
  Circle, 
  Battery, 
  Signal, 
  Wifi, 
  MapPin, 
  ChevronLeft,
  Info
} from "lucide-react";
import { cn } from "@/lib/utils";

type Status = "completed" | "active" | "pending";

interface StandardItem {
  id: string;
  name: string;
  description: string;
  status: Status;
}

const INITIAL_ITEMS: StandardItem[] = [
  { id: "1", name: "Approach Roadway", description: "Looking ahead on station", status: "completed" },
  { id: "2", name: "Deck Surface", description: "Top of deck showing overall condition", status: "completed" },
  { id: "3", name: "Expansion Joints", description: "Typical joint condition", status: "completed" },
  { id: "4", name: "Girders / Beams", description: "Elevation view of typical beam", status: "active" },
  { id: "5", name: "Bearings", description: "Typical bearing condition at abutment", status: "pending" },
  { id: "6", name: "Pier Caps", description: "Full view of typical pier cap", status: "pending" },
  { id: "7", name: "Pier Columns", description: "Typical column full height", status: "pending" },
  { id: "8", name: "Abutments", description: "Full face of abutment backwall", status: "pending" },
  { id: "9", name: "Underclearance", description: "Looking through bridge opening", status: "pending" },
  { id: "10", name: "Channel / Waterway", description: "Looking upstream & downstream", status: "pending" },
];

export function StandardCapture() {
  const [items, setItems] = useState<StandardItem[]>(INITIAL_ITEMS);
  const [isCapturing, setIsCapturing] = useState(false);

  const completedCount = items.filter(i => i.status === "completed").length;
  const totalCount = items.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);

  const activeItem = items.find(i => i.status === "active") || items.find(i => i.status === "pending");

  const handleSelect = (id: string) => {
    setItems(prev => prev.map(item => ({
      ...item,
      status: item.id === id ? "active" : (item.status === "active" ? "pending" : item.status)
    })));
  };

  const handleCapture = () => {
    setIsCapturing(true);
    // Simulate camera delay
    setTimeout(() => {
      setItems(prev => {
        let foundActive = false;
        return prev.map(item => {
          if (item.status === "active") {
            foundActive = true;
            return { ...item, status: "completed" };
          }
          // Make the next pending item active
          if (foundActive && item.status === "pending") {
            foundActive = false;
            return { ...item, status: "active" };
          }
          return item;
        });
      });
      setIsCapturing(false);
    }, 600);
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-black/80 p-4 font-sans">
      <div 
        className="relative overflow-hidden shadow-2xl flex flex-col"
        style={{ 
          width: 390, 
          height: 844, 
          backgroundColor: "#11141D", 
          borderRadius: 40,
          border: "8px solid #000"
        }}
      >
        {/* Status Bar */}
        <div className="flex items-center justify-between px-6 py-3 text-slate-400 text-xs font-medium z-10 bg-[#11141D]">
          <span>09:41</span>
          <div className="flex items-center gap-2">
            <MapPin size={12} className="text-amber-500" />
            <Signal size={14} />
            <Wifi size={14} />
            <Battery size={14} />
          </div>
        </div>

        {/* App Header */}
        <header className="px-4 py-3 bg-[#1A1F2E] border-b border-slate-800 flex items-center justify-between">
          <button className="p-2 -ml-2 text-slate-300 active:bg-slate-800 rounded-full">
            <ChevronLeft size={24} />
          </button>
          <div className="text-center">
            <h1 className="text-white font-bold text-lg tracking-tight">Struct: 45-0982</h1>
            <p className="text-slate-400 text-xs">US-64 over Mud Creek</p>
          </div>
          <button className="p-2 -mr-2 text-slate-400 active:bg-slate-800 rounded-full">
            <Info size={20} />
          </button>
        </header>

        {/* Progress Section */}
        <div className="px-5 py-4 bg-[#11141D]">
          <div className="flex justify-between items-end mb-2">
            <h2 className="text-slate-100 font-bold uppercase tracking-wider text-sm">Standard Shots</h2>
            <span className="text-amber-500 font-bold text-sm">{completedCount} / {totalCount}</span>
          </div>
          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div 
              className="h-full bg-amber-500 transition-all duration-500 ease-out"
              style={{ width: `\${progressPercent}%` }}
            />
          </div>
        </div>

        {/* List Content */}
        <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-3 scrollbar-hide">
          {items.map((item) => {
            const isActive = item.status === "active";
            const isCompleted = item.status === "completed";

            return (
              <div
                key={item.id}
                onClick={() => !isCompleted && handleSelect(item.id)}
                className={cn(
                  "p-4 rounded-xl border-2 transition-all cursor-pointer flex items-center gap-4",
                  isActive 
                    ? "bg-[#1A1F2E] border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.15)]" 
                    : isCompleted
                      ? "bg-[#11141D] border-slate-800 opacity-60"
                      : "bg-[#1A1F2E] border-transparent active:scale-[0.98]"
                )}
              >
                <div className="shrink-0">
                  {isCompleted ? (
                    <CheckCircle size={28} className="text-emerald-500" />
                  ) : isActive ? (
                    <div className="w-7 h-7 rounded-full border-2 border-amber-500 flex items-center justify-center">
                      <div className="w-3 h-3 bg-amber-500 rounded-full animate-pulse" />
                    </div>
                  ) : (
                    <Circle size={28} className="text-slate-600" />
                  )}
                </div>
                
                <div className="flex-1 min-w-0">
                  <h3 className={cn(
                    "font-bold text-lg truncate",
                    isActive ? "text-amber-500" : isCompleted ? "text-slate-400 line-through" : "text-slate-200"
                  )}>
                    {item.name}
                  </h3>
                  <p className="text-slate-500 text-xs mt-1 truncate">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Fixed Bottom Action */}
        {activeItem && (
          <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#11141D] via-[#11141D] to-transparent pt-12 pb-8">
            <button
              onClick={handleCapture}
              disabled={isCapturing}
              className={cn(
                "w-full h-16 rounded-2xl font-bold text-lg flex items-center justify-center gap-3 shadow-lg active:scale-95 transition-all",
                isCapturing 
                  ? "bg-slate-700 text-slate-400"
                  : "bg-amber-500 text-[#11141D] hover:bg-amber-400"
              )}
            >
              <Camera size={24} className={isCapturing ? "animate-bounce" : ""} />
              {isCapturing ? "SAVING..." : `SHOOT ${activeItem.name.toUpperCase()}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
