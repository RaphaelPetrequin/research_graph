// The map: Research in the center, one colored zone per domain, tree branches outward.
// Relations (related / supports) are only drawn when a node is focused.
// Data comes from the generator as window.GRAPH_DATA: { nodes, edges, errors, sourceBase }.

const graph = window.GRAPH_DATA;
const $ = (id) => document.getElementById(id);
const svg = $("map");

// ---------- 1. Settings ----------
const COLORS = ["#6fb1fc", "#5fd3a6", "#f4a261", "#d59bf6", "#f28ca0", "#e6d35c", "#66d9e8"];
const NODE_W = 164, NODE_H = 44;
const STRETCH = 1.25;       // map is wider than tall, so spread horizontally a bit
const MIN_RING = 200;       // minimum distance between two levels
const LEAF_SPACE = 190;     // room reserved around the circle for each leaf

// ---------- 2. Data: nodes, tree, domains ----------
const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
const childrenOf = (id) => graph.nodes.filter((n) => n.up === id);
const domains = graph.nodes.filter((n) => n.type === "domain");

// Nodes with no parent and no supporter go into an "Unsorted" zone instead of floating.
const orphans = graph.nodes.filter((n) => n.type !== "domain" && !n.up);
if (orphans.length) {
  const unsorted = { id: "_unsorted", label: "Unsorted", type: "domain", path: "",
                     description: "Nodes without a parent or supporter." };
  nodeById.set(unsorted.id, unsorted);
  graph.nodes.push(unsorted);
  domains.push(unsorted);
  orphans.forEach((n) => (n.up = unsorted.id));
}

const leafCount = (n) => childrenOf(n.id).reduce((sum, c) => sum + leafCount(c), 0) || 1;
const treeDepth = (n) => 1 + Math.max(0, ...childrenOf(n.id).map(treeDepth));

// ---------- 3. Layout: each domain gets an angular sector sized by its leaves ----------
const totalLeaves = domains.reduce((sum, d) => sum + leafCount(d), 0);
const ring = Math.max(MIN_RING, (totalLeaves * LEAF_SPACE) / (2 * Math.PI));
const outerRadius = (Math.max(1, ...domains.map(treeDepth)) + 0.55) * ring;

function polar(angle, radius) {
  return [Math.cos(angle) * radius * STRETCH, Math.sin(angle) * radius];
}

// Place a node in the middle of its sector, then split the sector between its children.
function place(node, startAngle, span, level, color) {
  node.color = color;
  [node.x, node.y] = polar(startAngle + span / 2, level * ring);
  let angle = startAngle;
  for (const child of childrenOf(node.id)) {
    const childSpan = (span * leafCount(child)) / leafCount(node);
    place(child, angle, childSpan, level + 1, color);
    angle += childSpan;
  }
}

// ---------- 4. Drawing ----------
function svgEl(tag, attrs, parent = svg, text) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const key in attrs) e.setAttribute(key, attrs[key]);
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

// Layers, bottom to top
const zoneLayer = svgEl("g", { transform: `scale(${STRETCH} 1)` });
const branchLayer = svgEl("g", {});
const linkLayer = svgEl("g", {});   // filled on focus only
const nodeLayer = svgEl("g", {});

// A pie-slice ring section, used as the colored background of a domain.
function sectorPath(from, to, inner, outer) {
  const pt = (a, r) => `${Math.cos(a) * r} ${Math.sin(a) * r}`;
  const big = to - from > Math.PI ? 1 : 0;
  return `M${pt(from, inner)} L${pt(from, outer)} A${outer} ${outer} 0 ${big} 1 ${pt(to, outer)} ` +
         `L${pt(to, inner)} A${inner} ${inner} 0 ${big} 0 ${pt(from, inner)}`;
}

let angle = -Math.PI;
domains.forEach((domain, i) => {
  const span = Math.min((2 * Math.PI * leafCount(domain)) / totalLeaves, 6.282);
  const color = COLORS[i % COLORS.length];
  svgEl("path", { d: sectorPath(angle + 0.012, angle + span - 0.012, 80, outerRadius),
                  fill: color, "fill-opacity": 0.09, stroke: color, "stroke-opacity": 0.3 }, zoneLayer);
  place(domain, angle, span, 1, color);
  angle += span;
});

function drawNode(node) {
  const parent = nodeById.get(node.up) || { x: 0, y: 0 };   // domains hang from the center
  node.branch = svgEl("line", { x1: parent.x, y1: parent.y, x2: node.x, y2: node.y,
                                class: `branch ${node.via || ""}`, style: `--c:${node.color}` }, branchLayer);

  const g = node.el = svgEl("g", { class: `node ${node.type}`, style: `--c:${node.color}`,
                                   transform: `translate(${node.x} ${node.y})`,
                                   tabindex: 0, role: "button", "data-id": node.id }, nodeLayer);
  svgEl("rect", { x: -NODE_W / 2, y: -NODE_H / 2, width: NODE_W, height: NODE_H, rx: 8 }, g);
  const label = node.label.length > 24 ? node.label.slice(0, 23) + "…" : node.label;
  svgEl("text", { y: node.type === "domain" ? 5 : 0 }, g, label);
  if (node.type !== "domain") svgEl("text", { y: 15, class: "kind" }, g, node.type);
  svgEl("title", {}, g, node.label);   // full name on hover
}
graph.nodes.forEach(drawNode);

// The core, in the middle
svgEl("circle", { r: 58, fill: "#eef2f7" }, nodeLayer);
svgEl("text", { y: 6, "text-anchor": "middle", fill: "#111a28", "font-weight": 600, "font-size": 18 },
      nodeLayer, "Research");

// ---------- 5. Camera (pan and zoom through the SVG viewBox) ----------
let view;
const applyView = () => svg.setAttribute("viewBox", view.join(" "));
function fitAll() {
  view = [-outerRadius * STRETCH - 30, -outerRadius - 30, 2 * outerRadius * STRETCH + 60, 2 * outerRadius + 60];
  applyView();
}

// ---------- 6. Side panel ----------
const panel = $("panel");
function add(tag, text, parent = panel) {
  const e = document.createElement(tag);
  e.textContent = text;
  parent.appendChild(e);
  return e;
}
const sourceUrl = (node) => (graph.sourceBase || "../") + encodeURI(node.path);
function addSourceLink(node, text, parent) {
  const a = add("a", text, parent);
  a.href = sourceUrl(node);
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

function showIntro() {
  panel.textContent = "";
  add("h2", "Research map");
  add("p", "Click a node to show its relations. Press Escape to go back to the tree.");
  add("p", "Solid branch: parent. Long dashes: supports. On focus, dotted white is related and yellow is supports.").className = "muted";
  add("p", graph.errors.length ? graph.errors.join(" | ") : "No validation errors.").className = "muted";
}

function showNode(node, relations) {
  panel.textContent = "";
  add("h2", node.label);
  add("p", node.type).className = "muted";
  add("p", node.description || "No description.");
  if (node.path) addSourceLink(node, "Open on GitHub");

  add("h3", "Relations");
  if (!relations.size) add("p", "None declared.").className = "muted";
  relations.forEach((words, otherId) => {
    const other = nodeById.get(otherId);
    const row = add("div", "");
    row.className = "rel";
    add("button", `${other.label} (${[...words].join(", ")})`, row).onclick = () => focusNode(otherId);
    if (other.path) addSourceLink(other, "↗", row).title = "Open on GitHub";
  });
}

// ---------- 7. Focus: show the relations of one node ----------
let focusedId = null;

// Every non-tree relation touching this node, grouped by the node on the other side.
// Result: Map(otherId -> Set(["related", "supports", "supported by"]))
function relationsOf(id) {
  const result = new Map();
  for (const e of graph.edges) {
    if (e.relation === "parent" || (e.source !== id && e.target !== id)) continue;
    const other = e.source === id ? e.target : e.source;
    const word = e.relation === "related" ? "related" : e.source === id ? "supports" : "supported by";
    if (!result.has(other)) result.set(other, new Set());
    result.get(other).add(word);
  }
  return result;
}

// A curved line between two nodes, with its label; arrow if it is a "supports" relation.
function drawRelation(a, b, words) {
  const supports = words.has("supports") || words.has("supported by");
  const [from, to] = words.has("supported by") ? [b, a] : [a, b];
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
  const cx = (from.x + to.x) / 2 - (dy / len) * 60;      // control point, pushed sideways
  const cy = (from.y + to.y) / 2 + (dx / len) * 60;
  const gap = Math.min(0.3, 45 / len);                   // stop short of the node boxes
  const start = [from.x + (cx - from.x) * gap, from.y + (cy - from.y) * gap];
  const end = [to.x + (cx - to.x) * gap, to.y + (cy - to.y) * gap];
  const attrs = { d: `M${start} Q${cx} ${cy} ${end}`, class: "link" + (supports ? " supports" : "") };
  if (supports) attrs["marker-end"] = "url(#arrow)";
  svgEl("path", attrs, linkLayer);
  svgEl("text", { x: (from.x + 2 * cx + to.x) / 4, y: (from.y + 2 * cy + to.y) / 4, class: "tag" },
        linkLayer, [...words].join(", "));
}

function focusNode(id) {
  resetView();
  focusedId = id;
  const node = nodeById.get(id);
  const relations = relationsOf(id);

  // Nodes to keep visible: the node, its ancestors up to the core, its children, its relations
  const visible = new Set([id, ...relations.keys()]);
  for (let n = node; n; n = nodeById.get(n.up)) visible.add(n.id);
  childrenOf(id).forEach((c) => visible.add(c.id));

  relations.forEach((words, otherId) => drawRelation(node, nodeById.get(otherId), words));
  graph.nodes.forEach((n) => {
    n.el.classList.toggle("off", !visible.has(n.id));
    n.branch.classList.toggle("off", !visible.has(n.id) || !visible.has(n.up || n.id));
  });
  node.el.classList.add("chosen");
  showNode(node, relations);
}

// ---------- 8. Search and filter ----------
function applySearch() {
  const text = $("q").value.toLowerCase();
  const type = $("filter").value;
  graph.nodes.forEach((n) => {
    const matchesText = `${n.label} ${n.id}`.toLowerCase().includes(text);
    const matchesType = type === "all" || n.type === type;
    n.el.classList.toggle("off", !(matchesText && matchesType));
    n.branch.classList.remove("off");
  });
}

// Back to the plain tree (keeps the current search and filter)
function resetView() {
  focusedId = null;
  linkLayer.textContent = "";
  graph.nodes.forEach((n) => n.el.classList.remove("chosen"));
  applySearch();
  showIntro();
}

// ---------- 9. Mouse, touch and keyboard ----------
let drag = null;   // { x, y, moved, node } while the pointer is down

svg.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, moved: 0, node: e.target.closest(".node") };
});
addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  const scale = 1 / svg.getScreenCTM().a;               // screen pixels -> map units
  view[0] -= dx * scale;
  view[1] -= dy * scale;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = e.clientX;
  drag.y = e.clientY;
  applyView();
});
addEventListener("pointerup", () => {
  if (drag && drag.moved < 6) {                         // a click, not a drag
    drag.node ? focusNode(drag.node.dataset.id) : resetView();
  }
  drag = null;
});
addEventListener("pointercancel", () => (drag = null));

svg.addEventListener("wheel", (e) => {                  // zoom around the cursor
  e.preventDefault();
  const factor = e.deltaY > 0 ? 1.12 : 0.89;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  view = [p.x + (view[0] - p.x) * factor, p.y + (view[1] - p.y) * factor, view[2] * factor, view[3] * factor];
  applyView();
}, { passive: false });

addEventListener("keydown", (e) => {
  if (e.key === "Escape") resetView();
  if (e.key === "Enter" && e.target.dataset && e.target.dataset.id) focusNode(e.target.dataset.id);
});

$("q").oninput = $("filter").onchange = resetView;
$("reset").onclick = () => { $("q").value = ""; $("filter").value = "all"; resetView(); fitAll(); };

// ---------- Start ----------
fitAll();
showIntro();
