import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { PhotoLog, PhotoEntry } from "@workspace/api-client-react";

export function exportPhotoLogToPDF(log: PhotoLog, entries: PhotoEntry[]) {
  const doc = new jsPDF("portrait", "pt", "letter");
  
  // Header
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("PHOTO LOG", 40, 40);
  
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  
  const drawField = (label: string, value: string, x: number, y: number, width: number) => {
    doc.setFont("helvetica", "bold");
    doc.text(`${label}:`, x, y);
    doc.setFont("helvetica", "normal");
    doc.text(value || "", x + doc.getTextWidth(`${label}: `), y);
  };

  let y = 60;
  drawField("Title", log.title || "", 40, y, 200);
  drawField("Structure ID", log.structureId || "", 300, y, 200);
  
  y += 20;
  drawField("Date", log.date || "", 40, y, 200);
  drawField("Team", log.team || "", 300, y, 200);
  
  y += 20;
  drawField("Camera", log.camera || "", 40, y, 200);
  drawField("Orientation", log.orientation || "", 300, y, 200);

  y += 20;
  drawField("Upstream", log.upstream || "", 40, y, 200);
  drawField("Rail Height", log.railHeight || "", 300, y, 200);

  y += 20;
  drawField("Overlay Thickness", log.overlayThickness || "", 40, y, 200);
  drawField("Fill Depth", log.fillDepth || "", 300, y, 200);

  y += 20;
  drawField("Latitude", log.latitude || "", 40, y, 200);
  drawField("Longitude", log.longitude || "", 300, y, 200);
  
  y += 20;
  const sheetStr = (log.sheet !== null && log.sheet !== undefined) ? String(log.sheet) : "";
  const sheetOfStr = (log.sheetOf !== null && log.sheetOf !== undefined) ? String(log.sheetOf) : "";
  drawField("Sheet", `${sheetStr} of ${sheetOfStr}`, 40, y, 200);

  y += 30;
  
  autoTable(doc, {
    startY: y,
    head: [["Photo #", "Location", "Looking", "Description", log.state === "TX - NSTM" ? "FPD" : "Req"]],
    body: entries.sort((a, b) => a.sortOrder - b.sortOrder).map(e => [
      e.photoNumber || "",
      e.location || "",
      e.looking || "",
      e.description || "",
      e.isRequired ? "Yes" : ""
    ]),
    theme: "grid",
    headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: "bold" },
    styles: { fontSize: 9, cellPadding: 4 },
    columnStyles: {
      0: { cellWidth: 60 },
      1: { cellWidth: 100 },
      2: { cellWidth: 100 },
      3: { cellWidth: "auto" },
      4: { cellWidth: 40, halign: "center" }
    }
  });

  doc.save(`PhotoLog_${log.structureId || "Untitled"}_${log.date || ""}.pdf`);
}
