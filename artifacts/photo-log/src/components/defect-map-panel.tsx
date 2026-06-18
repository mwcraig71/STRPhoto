import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapEntry {
  id: number;
  gpsLat: number;
  gpsLon: number;
  gpsAccuracyFt?: number | null;
  description?: string | null;
  category?: string | null;
  photoNumber?: string | null;
  entryType?: string | null;
}

function createPinIcon(label: string, highlighted: boolean, isDefect: boolean) {
  const bg = highlighted ? "#ef4444" : isDefect ? "#f97316" : "#3b82f6";
  const border = highlighted ? "#dc2626" : isDefect ? "#ea580c" : "#2563eb";
  return L.divIcon({
    className: "",
    html: `<div style="background:${bg};color:white;border-radius:50%;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;border:2.5px solid ${border};box-shadow:0 2px 6px rgba(0,0,0,0.35);line-height:1;cursor:pointer">${label}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -16],
  });
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 17);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 19 });
    }
  }, [map, points]);
  return null;
}

export default function DefectMapPanel({
  entries,
  highlightedEntryId,
  onPinClick,
}: {
  entries: MapEntry[];
  highlightedEntryId: number | null;
  onPinClick: (id: number) => void;
}) {
  const gpsEntries = useMemo(
    () => entries.filter((e) => e.gpsLat != null && e.gpsLon != null),
    [entries]
  );

  const points = useMemo<[number, number][]>(
    () => gpsEntries.map((e) => [e.gpsLat, e.gpsLon]),
    [gpsEntries]
  );

  if (gpsEntries.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-muted-foreground italic">
        No GPS data recorded for entries in this log yet.
      </div>
    );
  }

  return (
    <MapContainer
      center={points[0]}
      zoom={17}
      style={{ height: "100%", width: "100%", borderRadius: "0.375rem" }}
      scrollWheelZoom
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds points={points} />
      {gpsEntries.map((entry, idx) => {
        const isHighlighted = entry.id === highlightedEntryId;
        const isDefect = (entry.entryType ?? "inventory") === "defect";
        const label = String(idx + 1);
        return (
          <Marker
            key={entry.id}
            position={[entry.gpsLat, entry.gpsLon]}
            icon={createPinIcon(label, isHighlighted, isDefect)}
            zIndexOffset={isHighlighted ? 1000 : 0}
            eventHandlers={{ click: () => onPinClick(entry.id) }}
          >
            <Popup>
              <div className="text-xs space-y-0.5 min-w-[140px]">
                {entry.photoNumber && (
                  <p className="font-mono font-semibold">#{entry.photoNumber}</p>
                )}
                {entry.category && (
                  <p className="font-semibold">{entry.category}</p>
                )}
                {entry.description && (
                  <p className="text-muted-foreground">{entry.description}</p>
                )}
                <p className="text-[10px] text-muted-foreground/70 font-mono mt-1">
                  {entry.gpsLat.toFixed(5)}, {entry.gpsLon.toFixed(5)}
                  {entry.gpsAccuracyFt != null && ` ±${Math.round(entry.gpsAccuracyFt)}ft`}
                </p>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
