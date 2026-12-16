// Draws the arrows between cards once the layout is known. Each wire:
//   { from: "#id", to: "#id", fromSide: "right", toSide: "left", label, blue, both, bend }
// Sides: left | right | top | bottom. `bend` shifts the label along the wire (0..1, default 0.5);
// `level` ("from" | "to") draws a straight line at one end's height.
// Sets window.wiresDone when finished, so the capture script knows the picture is complete.
function drawWires(wires) {
  const frame = document.querySelector(".frame");
  const box = frame.getBoundingClientRect();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "wires");
  svg.innerHTML = `<defs>
    <marker id="a" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" fill="#0d0d10"/></marker>
    <marker id="b" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" fill="#1868db"/></marker></defs>`;
  const point = (el, side) => {
    const r = document.querySelector(el).getBoundingClientRect();
    const x = r.left - box.left;
    const y = r.top - box.top;
    return {
      left: [x, y + r.height / 2],
      right: [x + r.width, y + r.height / 2],
      top: [x + r.width / 2, y],
      bottom: [x + r.width / 2, y + r.height],
    }[side];
  };
  for (const w of wires) {
    let [x1, y1] = point(w.from, w.fromSide ?? "right");
    let [x2, y2] = point(w.to, w.toSide ?? "left");
    // level: "from" keeps the wire at the source's height, "to" at the target's (a straight line).
    if (w.level === "from") y2 = y1;
    if (w.level === "to") y1 = y2;
    const horizontal = (w.fromSide ?? "right") === "right" || (w.fromSide ?? "right") === "left";
    const mid = horizontal ? (x1 + x2) / 2 : (y1 + y2) / 2;
    const d = horizontal
      ? `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`
      : `M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", w.blue ? "#1868db" : "#0d0d10");
    path.setAttribute("stroke-width", "1.8");
    if (w.dashed) path.setAttribute("stroke-dasharray", "6 6");
    path.setAttribute("marker-end", `url(#${w.blue ? "b" : "a"})`);
    if (w.both) path.setAttribute("marker-start", `url(#${w.blue ? "b" : "a"})`);
    svg.appendChild(path);
    if (w.label) {
      const t = w.bend ?? 0.5;
      const pill = document.createElement("div");
      pill.className = "pill" + (w.blue ? " blue" : "");
      pill.textContent = w.label;
      frame.appendChild(pill);
      requestAnimationFrame(() => {
        const len = path.getTotalLength();
        const at = path.getPointAtLength(len * t);
        pill.style.left = `${at.x + (w.dx ?? 0)}px`;
        pill.style.top = `${at.y + (w.dy ?? 0)}px`;
      });
    }
  }
  frame.appendChild(svg);
  requestAnimationFrame(() => requestAnimationFrame(() => (window.wiresDone = true)));
}
