"use client";

import { coloringSections } from "./humanoid-rig";
import { drawingHeight, maxImageSide } from "./events";

export function ColoringSheet() {
  return (
    <main className="coloring-sheet">
      <div className="sheet-actions"><button type="button" className="button primary" onClick={() => window.print()}>Print sheet</button></div>
      <h1>Colour your character</h1>
      <p>Colour your character and draw any extras inside the four corner marks.</p>
      <p>Open DoodleVerse on your phone, choose Scan paper, and photograph this sheet.</p>
      <svg viewBox={`-24 -24 ${maxImageSide + 48} ${drawingHeight + 48}`} role="img" aria-label="Colouring character surrounded by four alignment marks">
        {coloringSections.map((section) => (
          <g key={section[0]}>
            {section.map((outline) => <path key={outline} d={outline} fill="none" stroke="black" strokeWidth="5" strokeLinejoin="round" />)}
            {section.map((outline) => <path key={outline} d={outline} fill="white" />)}
          </g>
        ))}
        <path d="M309 94 Q320 106 331 94" fill="none" stroke="black" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="306" cy="78" r="3" /><circle cx="334" cy="78" r="3" />
        {[[0, 0], [maxImageSide, 0], [maxImageSide, drawingHeight], [0, drawingHeight]].map(([x, y]) => (
          <path key={x + ":" + y} d={`M${x - 10} ${y}h20 M${x} ${y - 10}v20`} stroke="black" strokeWidth="3" />
        ))}
      </svg>
    </main>
  );
}
