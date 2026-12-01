/* Project Undercurrent: Full Map page (v3.58 stage 3; v3.59 stage 4: filters, landmarks, airports; v3.65 stage 5: live trains from fullmap-live.js). A pannable, zoomable map of Greater London on pre-rendered tiles (geo/tiles).
   Loaded before engine.js; the engine calls UndercurrentFullMap.mount(LINE, scope, ctx) when the page data has kind "fullmap" (index.html?map=full).
   The map is static for now: the live layer (stage 5) and the filters (stage 4) come later. Everything this file starts goes through `scope`, so unmount undoes it all.
   Projection: British National Grid (EPSG:27700), metres. The view is a centre (x, y in metres) and a scale (CSS pixels per metre).
   Tiles: 512 px WebP, four zoom levels (geo/tiles/meta.json), light and dark, no stations or labels in them; stations and names are drawn here on top.
   v4.11: Cosy Village (Artistic, always light): pastel lines on cream casings, stations as tiny houses, rounded trains with windows, Fredoka names, a season and day title card.
   v3.73: style categories, Geographical | Artistic, with each category's styles listed underneath in the Layers pop-up.
   v3.71: map styles (Geographic, Fantasy Parchment; more can be added to STYLES) and a separate road tile layer per style, so "Cut roads at lines" can
   erase the roads along every drawn line. Tile sets: geo/tiles/{set}/{base|roads}/{z}/{i}/{j}.webp (set = light, dark or parchment). */
(function () {
  "use strict";
  const TILE_URL = (set, layer, z, i, j) => `geo/tiles/${set}/${layer}/${z}/${i}/${j}.webp`;
  // map styles: the tile set for light and dark pages (Parchment has one look), listed in the Layers pop-up in this order
  // v3.73: two categories. Geographical keeps the master map's detail (and follows light and dark); Artistic styles share simplified green space and water
  // (tools/geo/artistic_geom.py), keep every transport feature exactly, and have one look each.
  const CATS = [{ id: "geographical", name: "Geographical" }, { id: "artistic", name: "Artistic" }];
  const STYLES = [{ id: "geographic", cat: "geographical", name: "Geographic", light: "light", dark: "dark" }, { id: "parchment", cat: "artistic", name: "Fantasy Parchment", light: "parchment", dark: "parchment" }, { id: "poster", cat: "artistic", name: "1930s Poster", light: "poster", dark: "poster" }, { id: "night", cat: "artistic", name: "Night City", light: "night", dark: "night" }, { id: "openworld", cat: "artistic", name: "Open-world", light: "openworld", dark: "openworld" }, { id: "village", cat: "artistic", name: "Cosy Village", light: "village", dark: "village" }];
  const LS_STYLE = "uc-fm-style", LS_CUT = "uc-fm-roadcut";
  const CUT_GAP = 3;                     // "Cut roads at lines": roads stop this many screen px short of each side of a drawn line
  const PAPER = "#EAD8AD", INK = "#3B2A1A";
  // each line's official colour (the page draws the lines; Artistic styles adjust them in LOOKS below)
  const LINE_COL = { bakerloo: "#B36305", central: "#E32017", circle: "#FFD300", district: "#00782A", "hammersmith-city": "#F3A9BB", jubilee: "#8D9296", metropolitan: "#9B0056", northern: "#000000", piccadilly: "#003688",
      victoria: "#20A4E0", "waterloo-city": "#95CDBA", elizabeth: "#6950A1", liberty: "#676767", lioness: "#F1B41C", mildmay: "#437EC1", suffragette: "#39B97A", weaver: "#972861", windrush: "#EF4D5E", dlr: "#00AFAD", tram: "#84B817", "london-cable-car": "#E21836", rb1: "#0019A8", rb4: "#0019A8", rb6: "#0019A8", thameslink: "#C27AA0", "national-rail": "#D4202A" };   // Thameslink (v4.23): the Tube map's dusty rose, a white dash down the middle (drawLines)
  const mixHex = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), A = p(a), B = p(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
  // v3.74: how each Artistic style draws what the page draws over its tiles (lines, stations, labels, zones, trains). One entry per style; Geographic has none.
  const POSTER = { paper: "#EFE3C4", ink: "#2A2624", red: "#B5442F" };
  const POSTER_LINE = { central: "#D0352B", victoria: "#1F8FC6", jubilee: "#8D9399", district: "#2F7D45", northern: "#2A2624" };   // flat poster tones; the others are deepened a little
  const lum = h => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
  const posterLine = id => { const b = LINE_COL[id] || "#888888"; return POSTER_LINE[id] || mixHex(b, POSTER.ink, lum(b) > 170 ? 0.3 : 0.12); };
  // best-known parks: named first when the map is zoomed out (with the biggest)
  const FAMOUS = new Set(["hyde park", "kensington gardens", "the regent's park", "regent's park", "the green park", "green park", "st james's park", "greenwich park", "richmond park", "bushy park",
    "hampstead heath", "victoria park", "battersea park", "clapham common", "wimbledon common", "epping forest", "queen elizabeth olympic park", "royal botanic gardens, kew", "kew gardens",
    "primrose hill", "holland park", "crystal palace park", "alexandra park", "finsbury park", "hackney marshes", "wanstead flats", "blackheath", "dulwich park", "brockwell park", "osterley park"]);
  // v3.80: Night City. Always dark, nothing bright: dim labels with no halos, soft grey landmarks, dark pills, lines at 85% opacity and no casing; the trains are the brightest thing on screen.
  const NIGHT = { bg: "#0D1014", ink: "#CFD5DB", amber: "#E0A04A" };
  const nightLine = id => id === "northern" ? "#9A9A9A" : (LINE_COL[id] || "#888888");           // the official black would vanish on near-black; the mock-up's grey
  // v4.10: Open-world, inspired by open-world game radar maps but original (no names, logos, fonts or icons from any game). Always dark: bright saturated lines with a glow, white-ringed stations,
  // blips (trains) with a pulsing ring, Teko capitals with dark halos, a compass and a title plate.
  const OW = { bg: "#2A2F35", yellow: "#FFCF3F" };
  const OW_LINE = { central: "#FF3B30", victoria: "#2FB8FF", jubilee: "#C3C9CF", northern: "#F2F2F2", district: "#2FD36B" };
  const owLine = id => {                                  // bright, saturated versions for a dark background; greys and whites stay clearly brighter than the roads
    if (OW_LINE[id]) return OW_LINE[id];
    const b = LINE_COL[id] || "#888888", n = parseInt(b.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255, L = lum(b);
    if (Math.max(r, g, bl) - Math.min(r, g, bl) < 40) return "#B9BFC6";
    return mixHex(b, "#FFFFFF", L < 80 ? 0.5 : L < 125 ? 0.33 : 0.1);
  };
  // v4.11: Cosy Village, inspired by cosy farming and village games but original (no names, characters, logos, fonts or icons from any game). Always light: grass, soft paths,
  // pastel lines on a cream casing, stations as tiny houses (cream dots zoomed out), rounded trains with a brown outline, Fredoka names with soft halos, a title card with the season and day.
  const VILLAGE = { grass: "#C4E29A", cream: "#FFFAF0", brown: "#6B4A2F", text: "#5C4632" };
  const VILLAGE_LINE = { central: "#EF6359", victoria: "#45B2E6", jubilee: "#9EA7B0", northern: "#5B4A3E", district: "#47A865" };
  const villLine = id => {                                // the official colours softened into pastel tones; near-black becomes a warm brown
    if (VILLAGE_LINE[id]) return VILLAGE_LINE[id];
    const b = LINE_COL[id] || "#888888";
    return lum(b) < 50 ? mixHex(b, "#8A6A45", 0.6) : mixHex(b, VILLAGE.cream, 0.25);
  };
  const LOOKS = {
    village: {
      cols: { bg: VILLAGE.grass, ink: VILLAGE.brown, muted: "#8A6A45", fill: "#FFF6E0", lmFill: "#FFF6E0", lmStroke: VILLAGE.brown, lmMark: VILLAGE.brown, lbl: VILLAGE.text, haloC: "#FFFBE8", pillFill: VILLAGE.text, pillText: VILLAGE.cream,
        stW: 1.3, stW2: 1.1, sans: '"Fredoka", "Outfit", sans-serif', wt: 600, fs: 0.5, sw: "600 ", ls: 0, upper: false },
      // A + B: soft paths in shades of the grass (the mock-up colours mixed 62% towards #C4E29A) with a thin edge; no dashed centre line
      roads: { col: { 1: "#D9E7AF", 2: "#D7E4A9", 3: "#D6E2A5", 4: "#D6E2A5" }, casing: { 1: "#C6CA88", 2: "#CAD191", 3: "#CAD191", 4: "#CAD191" }, casingR: 0.7 },
      lineColour: villLine, casing: VILLAGE.cream, casingW: lw => lw + Math.max(2.4, lw * 0.67),
      fonts: ['500 14px "Fredoka"', '600 14px "Fredoka"', '700 14px "Fredoka"'],
      fare: ["rgba(255,250,240,.32)", "rgba(92,70,50,.06)"], fareLine: "rgba(107,74,47,.42)", fareText: VILLAGE.brown, ulez: "#3E8E5A", cc: "#D9725A",
      boroughs: ["255,159,182", "120,190,230", "255,214,90", "190,160,230"], boroughA: 0.2, boroughLine: "rgba(92,70,50,.4)", boroughText: "rgba(92,70,50,.78)",
      trainOutline: "#4A3A2A", trainFont: '"Fredoka", "Outfit", sans-serif', glow: null,
      train: { fill: villLine, outlineW: 3, capsule: true, windows: VILLAGE.cream },          // outline stroked under the fill: about 1.5 px shows
      house: true, card: true,
      area: { family: '"Fredoka", sans-serif', italic: false, wt: "600 ", ls: 0, upper: false, riverS: 0.035, fit: 0,
        park: { fill: "#3F6E2B", halo: "#E8F7D4" }, water: { fill: "#2C7AA0", halo: "#E6F7FD" } }
    },
    openworld: {
      cols: { bg: OW.bg, ink: "#FFFFFF", muted: "#97A0AA", fill: "#0F1114", lmFill: "#1B1F24", lmStroke: "rgba(255,255,255,.35)", lmMark: "rgba(255,255,255,.8)", lbl: "#97A0AA", haloC: "rgba(20,23,27,.85)", pillFill: "#0A0C0F", pillText: "#FFFFFF",
        stW: 1.5, stW2: 1.2, sans: '"Teko", "Outfit", sans-serif', wt: 600, fs: 2.5, sw: "600 ", ls: 3, upper: true },
      roads: { col: { 1: "#5E636A", 2: "#464C53", 3: "#353B42", 4: "#353B42" } },
      lineColour: owLine, lineGlow: true, casing: null, casingW: lw => lw,
      fonts: ['500 14px "Teko"', '600 14px "Teko"', '700 14px "Teko"'],
      fare: ["rgba(255,255,255,.035)", "rgba(0,0,0,0)"], fareLine: "rgba(120,200,255,.55)", fareText: "#9FD4FF", ulez: "#3DDC84", cc: "#FF5A4D",
      boroughs: ["255,107,107", "94,200,255", "124,222,148", "255,207,63"], boroughA: 0.07, boroughLine: "rgba(151,160,170,.4)", boroughText: "rgba(151,160,170,.85)",
      trainOutline: "#FFFFFF", trainFont: "Outfit, sans-serif", glow: null,
      train: { fill: owLine, ring: true, outlineW: 2 },
      compass: true,
      area: { family: '"Teko", sans-serif', italic: false, wt: "600 ", ls: 3, upper: true, riverS: 0.035, fit: 0,
        park: { fill: "#86C294", halo: "rgba(20,23,27,.85)" }, water: { fill: "#6CC0EC", halo: "rgba(20,23,27,.85)" } }
    },
    parchment: {
      cols: { bg: PAPER, ink: INK, muted: "#6B5A44", fill: "#F1E4C1", lmFill: "#F1E4C1", stW: 1.4, sans: '"IM Fell English SC", Georgia, serif', wt: 400, fs: 1.5, sw: "", ls: 0, upper: false },
      roads: { col: { 1: "#E4DCCB", 2: "#E4DCCB", 3: "#DDD5C4", 4: "#D6CFC0" }, casing: INK, hair: ["rgba(59,42,26,.5)", "rgba(59,42,26,.32)"] },
      lineColour: id => mixHex(LINE_COL[id] || "#888888", PAPER, 0.15), casing: INK, casingW: lw => lw + Math.max(1.8, lw * 0.6),
      fonts: ['14px "IM Fell English SC"', 'italic 14px "IM Fell English"'],
      fare: ["rgba(255,248,225,.4)", "rgba(120,90,50,.13)"], fareLine: "rgba(59,42,26,.45)", fareText: "#5B4630", ulez: "#4E6B2C", cc: "#9B2D20",
      boroughs: ["196,120,90", "100,150,140", "150,170,90", "210,165,85"], boroughA: 0.24, boroughLine: "rgba(59,42,26,.5)", boroughText: "rgba(59,42,26,.72)",
      trainOutline: INK, trainFont: "Outfit, sans-serif", glow: "rgba(255,190,80,.5)",
      area: { family: '"IM Fell English", Georgia, serif', italic: true, wt: "", ls: 0, upper: false, riverS: 0.035, fit: 0,
        park: { fill: "#2F3C18", halo: "rgba(200,215,160,.8)" }, water: { fill: "#24433F", halo: "rgba(190,222,215,.75)" } }
    },
    night: {
      cols: { bg: NIGHT.bg, ink: NIGHT.ink, muted: "#5F6A75", fill: NIGHT.bg, lmFill: "#12181E", lmStroke: "#3A444D", lmMark: "#7D8791", lbl: "#5F6A75", noHalo: true, pillFill: "#1A2128", pillText: "#8A95A0",
        stW: 1, stW2: 1, sans: '"Barlow Condensed", "Outfit", sans-serif', wt: 500, fs: 1.5, sw: "500 ", ls: 4, upper: true },
      roads: { col: { 1: "#5D4729", 2: "#543E22", 3: "#1B1917", 4: "#1B1917" }, glow: { 1: "rgba(93,71,41,.20)", 2: "rgba(84,62,34,.15)" } },
      lineColour: nightLine, lineAlpha: 0.85, casing: null, casingW: lw => lw,
      fonts: ['500 14px "Barlow Condensed"', '600 14px "Barlow Condensed"'],
      fare: ["rgba(207,213,219,.025)", "rgba(0,0,0,0)"], fareLine: "rgba(120,140,160,.28)", fareText: "#5F6A75", ulez: "#2F6B4A", cc: "#7A3B35",
      boroughs: ["110,70,70", "70,90,110", "70,100,80", "110,95,55"], boroughA: 0.1, boroughLine: "rgba(120,140,160,.22)", boroughText: "rgba(95,106,117,.85)",
      trainOutline: NIGHT.bg, trainFont: "Outfit, sans-serif", glow: null,
      train: { fill: id => mixHex(nightLine(id), "#FFFFFF", 0.28), core: true, glowLine: true },
      clock: true,
      area: { family: '"Barlow Condensed", sans-serif', italic: false, wt: "500 ", ls: 3, upper: true, riverS: 0.035, fit: 0,
        park: { fill: "#466250", halo: null }, water: { fill: "#41657F", halo: null } }
    },
    poster: {
      cols: { bg: POSTER.paper, ink: POSTER.ink, muted: POSTER.ink, fill: "#FFFFFF", lmFill: POSTER.paper, stW: 2, stW2: 1.6, sans: '"Josefin Sans", "Outfit", sans-serif', wt: 700, fs: 0, sw: "700 ", ls: 3.5, upper: true },
      roads: { col: { 1: "#A49B87", 2: "#ACA18D", 3: "#E5D6B2", 4: "#E5D6B2" } },
      lineColour: posterLine, casing: POSTER.paper, casingW: lw => lw + Math.max(2.6, lw * 0.75),
      fonts: ['700 14px "Josefin Sans"'],
      fare: ["rgba(255,255,255,.35)", "rgba(42,38,36,.08)"], fareLine: "rgba(42,38,36,.45)", fareText: POSTER.ink, ulez: "#2F7D45", cc: POSTER.red,
      boroughs: ["181,68,47", "47,108,120", "93,139,110", "200,160,70"], boroughA: 0.2, boroughLine: "rgba(42,38,36,.5)", boroughText: "rgba(42,38,36,.75)",
      trainOutline: POSTER.paper, trainFont: "Outfit, sans-serif", glow: null,
      frame: true,                                       // v3.76: the sunburst rays are gone (Ryan: distracting); the paper is one flat cream
      area: { family: '"Josefin Sans", sans-serif', italic: false, wt: "700 ", ls: 2.5, upper: true, riverS: 0.07, fit: 1.5,
        park: { fill: POSTER.paper, halo: null }, water: { fill: POSTER.paper, halo: null } }
    }
  };
  const MAX_SCALE = 1.1;                 // CSS px per metre at the closest zoom (the finest tiles are 1.1 px per metre)
  const CACHE_MAX = 640, MAX_INFLIGHT = 8;              // v3.71: two layers per view (base and roads)
  const BOUNDS = { x0: 503000, y0: 155000, x1: 562000, y1: 201000 };   // Greater London (boroughs), from geo/boroughs.json
  const PAD = 4000;                      // the centre may drift this far past the edge
  const LS_CTL = "uc-fm-controls";
  const LINE_NAMES = { "national-rail": "National Rail", bakerloo: "Bakerloo", central: "Central", circle: "Circle", district: "District", "hammersmith-city": "Hammersmith & City", jubilee: "Jubilee", metropolitan: "Metropolitan", northern: "Northern", piccadilly: "Piccadilly", victoria: "Victoria", "waterloo-city": "Waterloo & City", elizabeth: "Elizabeth", liberty: "Liberty", lioness: "Lioness", mildmay: "Mildmay", suffragette: "Suffragette", weaver: "Weaver", windrush: "Windrush", dlr: "DLR", tram: "Tram" };

  function mount(MAP, scope, ctx) {
    const { svg, panelsApi } = ctx;
    const $ = id => document.getElementById(id);
    const root = document.documentElement, wrapEl = $("map-wrap");
    const reduceMotion = ctx.reduceMotion;

    /* ---------- Page set-up (everything is put back on unmount) ---------- */
    const dts = document.querySelectorAll(".stats dt"), dtOld = Array.from(dts, d => d.textContent);
    const popTitle = $("pop-title"), popTitleOld = popTitle.textContent, factsEl = $("facts");
    document.title = "Full Map Live";
    document.querySelector(".eyebrow").textContent = `Live prototype · v${ctx.VERSION}`;
    $("line-name").textContent = "Full Map";
    const sw = document.querySelector(".line-title .swatch"); sw.style.background = "var(--ink)";
    ["Mode", "Trains", "Width", "Zoom"].forEach((t, i) => { dts[i].textContent = t; });
    $("dir-n").textContent = "Width"; $("dir-s").textContent = "Zoom";
    const statMode = $("stat-trains"), statStations = $("stat-stations"), statW = $("stat-nb"), statZ = $("stat-sb");
    statMode.textContent = "Static";
    const pill = $("status-pill"), reasonEl = $("status-reason"), upEl = $("updated");
    pill.textContent = "Static map"; pill.dataset.level = "unknown"; reasonEl.hidden = true;
    upEl.textContent = "Live trains arrive in a later version"; delete upEl.dataset.error;
    popTitle.textContent = "Live trains"; $("pop-note").hidden = false; $("pop-note").textContent = "Live trains, the cable car and boats will appear here when you zoom in.";
    factsEl.hidden = true;
    svg.style.display = "none";
    svg.setAttribute("aria-label", "");
    root.classList.add("fm-page");
    ctx.lineStyle.textContent = ":root { --line: #23272B; } @media (prefers-color-scheme: dark) { :root:not([data-theme=\"light\"]) { --line: #E6EAED; } } :root[data-theme=\"dark\"] { --line: #E6EAED; }";
    ctx.tickPicker(null);
    scope.later(() => {
      sw.style.background = ""; dts.forEach((d, i) => { d.textContent = dtOld[i]; });
      popTitle.textContent = popTitleOld; $("pop-note").hidden = true; $("pop-note").textContent = ""; factsEl.hidden = false;
      svg.style.display = ""; root.classList.remove("fm-page"); for (const k in LOOKS) root.classList.remove("fm-style-" + k); statMode.textContent = "–"; if (window.__fm) delete window.__fm; delete window.UndercurrentFullMapRegion;
    });

    /* ---------- Scene: one canvas for tiles and overlay, controls, attribution ---------- */
    const box = document.createElement("div");
    box.className = "fm"; box.tabIndex = 0; box.setAttribute("role", "application");
    box.setAttribute("aria-label", "Map of Greater London. Drag to move, scroll or pinch to zoom; or use the arrow keys and the plus and minus keys.");
    const canvas = document.createElement("canvas"); canvas.className = "fm-canvas";
    const liveCanvas = document.createElement("canvas"); liveCanvas.className = "fm-canvas fm-live"; liveCanvas.setAttribute("aria-hidden", "true");

    const tipEl = document.createElement("div"); tipEl.className = "fm-tip"; tipEl.hidden = true;
    const attr = document.createElement("p"); attr.className = "fm-attr";
    attr.textContent = "© OpenStreetMap contributors · Contains OS data © Crown copyright and database right 2026 · Powered by TfL Open Data";
    const pad = document.createElement("div"); pad.className = "fm-pad"; pad.setAttribute("role", "group"); pad.setAttribute("aria-label", "Move the map");
    const arrow = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    pad.innerHTML = `<button type="button" data-d="up" aria-label="Move up">${arrow("M6 15l6-6 6 6")}</button><button type="button" data-d="left" aria-label="Move left">${arrow("M15 6l-6 6 6 6")}</button><button type="button" data-d="right" aria-label="Move right">${arrow("M9 6l6 6-6 6")}</button><button type="button" data-d="down" aria-label="Move down">${arrow("M6 9l6 6 6-6")}</button>`;
    const ctl = document.createElement("div"); ctl.className = "fm-ctl"; ctl.setAttribute("role", "group"); ctl.setAttribute("aria-label", "How to move the map");
    ctl.innerHTML = `<button type="button" data-m="drag" title="Drag the map">${arrow("M12 3v18M3 12h18M8 7l4-4 4 4M8 17l4 4 4-4M7 8l-4 4 4 4M17 8l4 4-4 4")}<span>Drag</span></button><button type="button" data-m="buttons" title="Move with buttons">${arrow("M5 5h14v14H5zM9 12h6M12 9v6")}<span>Buttons</span></button>`;
    // the Poster's title plate and tag (CSS shows them only in that style; they never take clicks)
    const plate = document.createElement("div"); plate.className = "fm-plate"; plate.setAttribute("aria-hidden", "true"); plate.innerHTML = "<b>LONDON</b><span>EVERY TRAIN · LIVE</span>";
    const tag = document.createElement("div"); tag.className = "fm-tag"; tag.setAttribute("aria-hidden", "true"); tag.textContent = "UNDERCURRENT";
    // Night City's live clock: LONDON and the time in amber, bottom left; only its text changes, once a second (no map redraw)
    const nclock = document.createElement("div"); nclock.className = "fm-nclock"; nclock.setAttribute("aria-hidden", "true"); nclock.innerHTML = "<b>LONDON</b><span></span>";
    const nclockT = nclock.querySelector("span"), clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    function clockTick() { if (!art() || !look().clock) return; const t = clockFmt.format(new Date()); if (nclockT.textContent !== t) nclockT.textContent = t; }
    // Open-world's compass (top right) and title plate (bottom left): CSS shows them only in that style; they never take clicks
    const compass = document.createElement("div"); compass.className = "fm-compass"; compass.setAttribute("aria-hidden", "true");
    compass.innerHTML = '<svg viewBox="0 0 56 56" width="100%" height="100%"><path d="M28 5 L21 22 L35 22 Z" fill="#FFCF3F"/></svg><b>N</b>';
    const owPlate = document.createElement("div"); owPlate.className = "fm-owplate"; owPlate.setAttribute("aria-hidden", "true"); owPlate.innerHTML = "<b>LONDON</b><span>GREATER LONDON &nbsp;·&nbsp; LIVE TRAINS</span>";
    // Cosy Village's title card (top right): the real season and day of the month, a sun from 06:00 to 18:00 London time and a crescent moon otherwise; updated at most once a minute
    const vcard = document.createElement("div"); vcard.className = "fm-vcard"; vcard.setAttribute("aria-hidden", "true");
    const SUN = '<svg viewBox="-24 -24 48 48"><g stroke="#F2B84B" stroke-width="3" stroke-linecap="round">' + [0, 1, 2, 3, 4, 5, 6, 7].map(k => { const a = k * Math.PI / 4, c = Math.cos(a), d = Math.sin(a); return `<line x1="${(c * 15).toFixed(1)}" y1="${(d * 15).toFixed(1)}" x2="${(c * 20).toFixed(1)}" y2="${(d * 20).toFixed(1)}"/>`; }).join("") + '</g><circle r="11" fill="#FFD25E" stroke="#F2B84B" stroke-width="2"/></svg>';
    const MOON = '<svg viewBox="-24 -24 48 48"><path d="M10.69 5.45A12 12 0 1 1-2.24-11.79A11 11 0 0 0 10.69 5.45Z" fill="#FFF1C4" stroke="#C9A46A" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    vcard.innerHTML = "<div><b>London Village</b><span></span></div><i></i>";
    const vcardT = vcard.querySelector("span"), vcardI = vcard.querySelector("i"), cardFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" });
    let cardKey = "";
    function cardTick() {
      if (!art() || !look().card) return;
      const p = Object.fromEntries(cardFmt.formatToParts(new Date()).map(q => [q.type, q.value])), mo = +p.month, hr = +p.hour, day = !(hr < 6 || hr >= 18);
      const season = mo >= 3 && mo <= 5 ? "Spring" : mo >= 6 && mo <= 8 ? "Summer" : mo >= 9 && mo <= 11 ? "Autumn" : "Winter", text = `${season} · Day ${+p.day}`;
      if (text + day === cardKey) return; cardKey = text + day;
      vcardT.textContent = text; vcardI.innerHTML = day ? SUN : MOON; vcard.dataset.sky = day ? "sun" : "moon";
    }
    box.append(canvas, liveCanvas, plate, tag, nclock, compass, owPlate, vcard, attr, tipEl);
    wrapEl.append(box, ctl, pad);
    scope.later(() => { box.remove(); ctl.remove(); pad.remove(); });
    const ctx2 = canvas.getContext("2d", { alpha: false }), ctxL = liveCanvas.getContext("2d");
    // data comes in by script tag (not fetch) so the page also works opened straight from a file
    const loadJS = (url, v, cb, fail) => {
      const tag = document.createElement("script"); tag.src = url + "?v=" + ctx.VERSION;
      tag.onload = () => { tag.remove(); if (!scope.dead && window[v]) cb(window[v]); }; tag.onerror = () => { tag.remove(); if (fail) fail(); };
      document.head.appendChild(tag);
    };

    const TRACK = !/[?&]legacy(=|&|$)/.test(location.search);    // v5.01: the lines are drawn from geo/track_graph.js (connector rebuild); ?legacy draws them the old way, for one version
    const CONS = TRACK && /[?&](track|review)(=|&|$)/.test(location.search);      // v5.01: the red connectors (a build aid) show only with ?track or ?review
    /* ---------- What is shown (v3.59 filters; v3.60: Layers pop-up with icon, line and label switches) ---------- */
    const on = { fare: false, cc: false, ulez: false, boroughs: false };      // zones and boundaries: off to start with
    const TYPES = [["bridge", "Bridges"], ["worship", "Places of worship"], ["palace", "Palaces and castles"], ["monument", "Monuments"], ["tower", "Towers"], ["museum", "Museums"], ["theatre", "Theatres and halls"], ["civic", "Civic buildings"], ["stadium", "Stadiums"], ["attraction", "Attractions"], ["airport", "Airports"]];
    const show = { tube: true, overground: true, hybrid: true, national: true, boats: true, cable: true, labels: true, icons: true, cut: false, train: "dest", types: Object.fromEntries(TYPES.map(([k]) => [k, true])) };
    let style = "geographic";
    try { const v = localStorage.getItem(LS_STYLE); if (STYLES.some(t => t.id === v)) style = v; show.cut = localStorage.getItem(LS_CUT) === "1"; } catch (e) {}
    const T = t => cols && cols.upper ? t.toUpperCase() : t;
    const fz = n => n + cols.fs;          // names in capitals where the style asks (the Poster)
    const look = () => LOOKS[style] || null;          // null for Geographic
    const art = () => !!look();                       // an Artistic style: one look, shared simplified geometry
    let LB = null, lbLoading = false;          // park and water names (Parchment only), from geo/labels.js
    const typeOn = k => show.icons && show.types[k];
    // v4.27: the line switches in Layers. Underground; Overground (with the DLR and Trams); Hybrid Rail (Elizabeth line and Thameslink); river boats; the cable car.
    // The choice is remembered on the device. A line that is off is not drawn, its trains are hidden, and a station that none of its lines serve any more is drawn small, like a National Rail station.
    const GROUPS = ["tube", "overground", "hybrid", "national", "boats", "cable"], LS_RAIL = "uc-fm-rail";
    try { const v = JSON.parse(localStorage.getItem(LS_RAIL) || "null"); if (v) for (const k of GROUPS) if (typeof v[k] === "boolean") show[k] = v[k]; } catch (e) {}
    const groupOf = lid => lid === "national-rail" ? "national" : /^rb|ferry/.test(lid) ? "boats" : /cable/.test(lid) ? "cable" : lid === "elizabeth" || lid === "thameslink" ? "hybrid" : /^(dlr|tram|liberty|lioness|mildmay|suffragette|weaver|windrush)$/.test(lid) ? "overground" : "tube";
    const lineOn = lid => show[groupOf(lid)];
    const anyLines = () => GROUPS.some(k => show[k]);
    let F = null, fLoading = false, LM = null, OUT = null, stationsAll = null, RG = null, edgeHits = [], tapHits = [], LIVE = null, liveRunning = false, liveLast = 0;
    // v4.05: the airport arrow pills fade out after PILL_IDLE ms with no touch, key or mouse activity, and come straight back on the next one
    const PILL_IDLE = 10000, PILL_OUT = 900, PILL_IN = 250;
    let lastAct = performance.now(), pillFrom = 1, pillTo = 1, pillT0 = 0, pillMs = 0;
    const pillAlpha = now => pillMs ? pillFrom + (pillTo - pillFrom) * Math.min(1, Math.max(0, (now - pillT0) / pillMs)) : pillTo;
    const pillMoving = now => pillMs > 0 && now - pillT0 < pillMs;
    function pillGo(to, ms) { const now = performance.now(); if (to === pillTo) return false; pillFrom = pillAlpha(now); pillTo = to; pillT0 = now; pillMs = ms; return true; }

    /* ---------- State ---------- */
    let W = 800, H = 500, dpr = 1;
    const view = { cx: (BOUNDS.x0 + BOUNDS.x1) / 2, cy: (BOUNDS.y0 + BOUNDS.y1) / 2, s: 0.02 };
    let user = false;                       // the view has been moved by the user (enables the fit button)
    let meta = null, stations = [], have = null, emptyRoads = {}, emptyTiers = {}, theme = "light", set = "light", cols = null;
    const roadCanvas = document.createElement("canvas"), ctxR = roadCanvas.getContext("2d");   // the road layer, cut along the lines when "Cut roads at lines" is on
    let mode = "drag";
    try { const m = localStorage.getItem(LS_CTL); if (m === "drag" || m === "buttons") mode = m; else if (lowPower()) mode = "buttons"; } catch (e) { if (lowPower()) mode = "buttons"; }
    function lowPower() { return (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2); }
    const isDark = () => root.dataset.theme === "dark" || (root.dataset.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);

    const fitScale = () => Math.min(W / (BOUNDS.x1 - BOUNDS.x0 + 4000), H / (BOUNDS.y1 - BOUNDS.y0 + 4000));
    const minScale = () => fitScale() * 0.9;
    const clampView = () => {
      view.s = Math.max(minScale(), Math.min(MAX_SCALE, view.s));
      view.cx = Math.max(BOUNDS.x0 - PAD, Math.min(BOUNDS.x1 + PAD, view.cx)); view.cy = Math.max(BOUNDS.y0 - PAD, Math.min(BOUNDS.y1 + PAD, view.cy));
    };
    const toScreenX = x => (x - view.cx) * view.s + W / 2, toScreenY = y => (view.cy - y) * view.s + H / 2;

    /* ---------- Tiles: load only what is on screen, keep a small cache ---------- */
    const cache = new Map();                // key -> { img, state: "loading" | "ok" | "missing", used }
    let inflight = 0, frameNo = 0, wanted = [];
    const TIERS = ["t1", "t2", "t3", "t4"], isTier = layer => layer.charCodeAt(0) === 116;       // v3.81: the Artistic styles' roads are four shared white tiers (set "art"), tinted per style by the page
    const setOf = layer => isTier(layer) ? "art" : set;
    const roadLayers = () => look() ? TIERS : ["roads"];
    const keyOf = (layer, z, i, j) => `${setOf(layer)}/${layer}/${z}/${i}/${j}`;
    function exists(layer, z, i, j) {
      const k = i * 100000 + j; if (have && !have[z].has(k)) return false;
      if (isTier(layer)) return !(emptyTiers[layer] && emptyTiers[layer][z].has(k));
      return !(layer === "roads" && emptyRoads[set] && emptyRoads[set][z].has(k));
    }
    function request(layer, z, i, j) {
      const k = keyOf(layer, z, i, j); let e = cache.get(k);
      if (e) { e.used = frameNo; return e; }
      e = { img: null, state: "queued", used: frameNo, set: setOf(layer), layer, z, i, j }; cache.set(k, e); return e;
    }
    function pump() {
      while (inflight < MAX_INFLIGHT && wanted.length) {
        const e = wanted.shift();
        if (e.state !== "queued" || e.used !== frameNo) continue;      // no longer on screen: drop it
        e.state = "loading"; inflight++;
        const img = new Image(); e.img = img; img.decoding = "async";
        img.onload = () => { inflight--; e.state = "ok"; dirty(); pump(); };
        img.onerror = () => { inflight--; e.state = "missing"; pump(); };
        img.src = TILE_URL(e.set, e.layer, e.z, e.i, e.j);
      }
    }
    function evict() {
      if (cache.size <= CACHE_MAX) return;
      const old = [...cache.entries()].filter(([, e]) => e.state !== "loading" && e.used < frameNo - 2).sort((a, b) => a[1].used - b[1].used);
      for (const [k, e] of old.slice(0, cache.size - CACHE_MAX + 60)) { if (e.img) { e.img.onload = e.img.onerror = null; e.img.src = ""; } cache.delete(k); }
    }

    /* ---------- Overlay shapes: zones, boroughs, landmarks, airports (v3.59) ---------- */
    const ringsBox = polys => { let a = 1e12, b = 1e12, c = -1e12, d = -1e12; for (const p of polys) for (const q of p[0]) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };
    function anchors(polys) {            // top of the largest outline (zone labels) and the middle of it (borough names)
      let best = null, area = -1; for (const p of polys) { const r = p[0]; let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; if (Math.abs(a) > area) { area = Math.abs(a); best = r; } }
      let top = best[0], sx = 0, sy = 0; for (const q of best) { if (q[1] > top[1]) top = q; sx += q[0]; sy += q[1]; }
      return { top, mid: [sx / best.length, sy / best.length] };
    }
    function prepFilters(d) {
      const o = { fare: Object.keys(d.fare).sort().map(k => ({ n: k, g: d.fare[k] })), cc: [{ g: d.zones.congestion_charge }], ulez: [{ g: d.zones.ulez }], boroughs: d.boroughs };
      for (const k in o) o[k] = o[k].filter(f => f.g && f.g.length);
      for (const k in o) for (const f of o[k]) { f.box = ringsBox(f.g); f.an = anchors(f.g); }
      return o;
    }
    function tracePolys(c, polys) {
      c.beginPath();
      for (const poly of polys) for (const r of poly) { r.forEach((p, i) => i ? c.lineTo(toScreenX(p[0]), toScreenY(p[1])) : c.moveTo(toScreenX(p[0]), toScreenY(p[1]))); c.closePath(); }
    }
    const onScreen = f => { const a = toScreenX(f.box[0]), b = toScreenY(f.box[3]), e = toScreenX(f.box[2]), d = toScreenY(f.box[1]); return !(e < -10 || a > W + 10 || d < -10 || b > H + 10); };
    function drawFilters() {
      if (!F) return;
      const c = ctx2, LK = look(), pa = !!LK, dark = theme === "dark" && !pa, labels = [];
      c.lineJoin = "round";
      if (on.fare) F.fare.forEach((f, i) => {            // rings: white, grey, white, grey ... (Parchment: cream and a brown wash)
        if (!onScreen(f)) return;
        tracePolys(c, f.g); c.fillStyle = pa ? LK.fare[i % 2] : i % 2 === 0 ? (dark ? "rgba(255,255,255,.11)" : "rgba(255,255,255,.75)") : (dark ? "rgba(0,0,0,.26)" : "rgba(95,108,120,.17)"); c.fill("evenodd");
        c.strokeStyle = pa ? LK.fareLine : dark ? "rgba(185,199,210,.5)" : "rgba(78,101,118,.45)"; c.lineWidth = 1.1; c.stroke();
        labels.push(["Zone " + f.n + (f.n === "7" ? " +" : ""), f.an.top, pa ? LK.fareText : dark ? "#B9C7D2" : "#4E6576"]);
      });
      if (on.boroughs) {                                    // a light tint per borough, four colours so that neighbours differ
        const T4 = pa ? LK.boroughs : ["244,160,160", "150,196,240", "160,214,150", "246,214,120"];
        for (const f of F.boroughs) if (onScreen(f)) { tracePolys(c, f.g); c.fillStyle = `rgba(${T4[f.ci % 4]},${pa ? LK.boroughA : dark ? 0.2 : 0.32})`; c.fill("evenodd"); }
      }
      const zone = (k, col, name, dash) => {
        if (!on[k]) return; const f = F[k][0]; if (!onScreen(f)) return;
        tracePolys(c, f.g); c.fillStyle = col + (dark ? "26" : "1A"); c.fill("evenodd");
        c.strokeStyle = col; c.lineWidth = 1.8; c.setLineDash(dash); c.stroke(); c.setLineDash([]);
        labels.push([name, k === "cc" ? f.an.top : f.an.top, col]);
      };
      zone("ulez", pa ? LK.ulez : dark ? "#3DBB7A" : "#1E9E5A", "ULEZ zone", [7, 5]);
      zone("cc", pa ? LK.cc : dark ? "#E0473B" : "#D52B1E", "Congestion Charge", []);
      if (on.boroughs) {
        c.strokeStyle = pa ? LK.boroughLine : dark ? "rgba(230,234,237,.4)" : "rgba(35,39,43,.38)"; c.lineWidth = 1; c.setLineDash([2, 3]);
        for (const f of F.boroughs) if (onScreen(f)) { tracePolys(c, f.g); c.stroke(); }
        c.setLineDash([]);
        if (view.s < 0.3) { const t = ctx2; t.font = `${cols.wt} ${fz(view.s < 0.05 ? 9 : 11)}px ${cols.sans}`; t.textAlign = "center"; t.textBaseline = "middle"; t.fillStyle = pa ? LK.boroughText : dark ? "rgba(230,234,237,.62)" : "rgba(35,39,43,.6)";
          for (const f of F.boroughs) if (onScreen(f)) { const x = toScreenX(f.an.mid[0]), y = toScreenY(f.an.mid[1]); if (x > 20 && x < W - 20 && y > 10 && y < H - 10) shadowText(t, pa && !cols.upper ? f.n : f.n.toUpperCase(), x, y); } t.textAlign = "left"; }
      }
      const g = ctx2; g.font = `${cols.wt} ${fz(12)}px ${cols.sans}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      for (const [t, p, col] of labels) {
        const x = toScreenX(p[0]), y = toScreenY(p[1]) + 12; if (x < 0 || x > W || y < 0 || y > H) continue;
        if (!cols.noHalo) { g.lineWidth = 3.5; g.strokeStyle = cols.haloC || cols.bg; g.globalAlpha = 0.85; g.strokeText(T(t), x, y); g.globalAlpha = 1; } g.fillStyle = col; shadowText(g, T(t), x, y);
      }
      g.textAlign = "left";
    }
    // our own glyphs, drawn on a 24 x 24 grid
    const GLYPH = {
      bridge: "M3 16H21M5 16Q12 5 19 16M9 16v-3M12 16v-5M15 16v-3", worship: "M12 3v4M10 5h4M7 21V12l5-4 5 4v9M4 21h16", palace: "M4 20h16M6 20V10h12v10M6 10l6-6 6 6M10 20v-5h4v5",
      monument: "M12 3l3 4h-6zM10.5 7v11M13.5 7v11M8 18h8M7 21h10", tower: "M12 3v4M9 21l2-14h2l2 14M8 21h8M10 12h4", museum: "M3 9l9-5 9 5M5 9v9M9 9v9M15 9v9M19 9v9M3 20h18",
      theatre: "M5 5h14v4a7 7 0 0 1-14 0zM9 11h.01M15 11h.01M9 15q3 2 6 0", civic: "M6 20V8h12v12M9 11h2M13 11h2M9 15h2M13 15h2M12 8V4M12 4l4 1.5-4 1.5M4 20h16",
      stadium: "M3 11a9 4 0 1 0 18 0a9 4 0 1 0-18 0M3 11v4a9 4 0 0 0 18 0v-4", attraction: "M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M12 5v14M5 12h14M7 7l10 10M17 7L7 17M10 21l2-9 2 9"
    };
    const PLANE = "M12 2.5c1 0 1.6 1 1.6 2.2v4.2l7.4 4.3v2.3l-7.4-2.3v4.2l2 1.9v1.7L12 20l-3.6 1v-1.7l2-1.9v-4.2L3 14.5v-2.3l7.4-4.3V4.7C10.4 3.5 11 2.5 12 2.5z";
    const glyphs = {}; for (const k in GLYPH) glyphs[k] = new Path2D(GLYPH[k]); const planePath = new Path2D(PLANE);
    function badge(x, y, r, kind) {             // v4.27: a rounded square of the circle's area (stations are circles), so a landmark or airport never reads as a station. Geographic: dark with a light glyph; Artistic: the style's fill with the glyph in ink
      const c = ctx2, pa = art(), disc = pa ? cols.lmFill : cols.ink, mark = pa ? (cols.lmMark || cols.ink) : cols.bg;
      c.beginPath(); c.roundRect(x - r * 0.89, y - r * 0.89, 1.78 * r, 1.78 * r, r * 0.32); c.fillStyle = disc; c.fill(); c.lineWidth = pa ? (cols.stW || 1.4) : 1.6; c.strokeStyle = pa ? (cols.lmStroke || cols.ink) : cols.bg; c.stroke();
      c.save(); c.translate(x, y); const k = r * 1.5 / 24; c.scale(k, k); c.translate(-12, -12);
      if (kind === "plane") { c.fillStyle = mark; c.fill(planePath); } else { c.strokeStyle = mark; c.lineWidth = 1.9; c.lineCap = "round"; c.lineJoin = "round"; c.stroke(glyphs[kind] || glyphs.attraction); }
      c.restore();
    }
    function labelBox(c, text, x, y, placed, font) {   // returns false when it would sit on something already placed
      c.font = font; const w = c.measureText(text).width, bx = x, by = y - 7;
      if (placed.some(q => bx < q[0] + q[2] + 2 && bx + w + 2 > q[0] && by < q[1] + (q[3] || 14) && by + 14 > q[1])) return null;
      placed.push([bx, by, w]); return w;
    }
    // landmarks are laid out first (so their names win over station names for space), painted after the stations
    function layoutLandmarks(placed) {
      const items = [];
      if (!LM) return items;
      const c = ctx2, s = view.s, r = s < 0.1 ? 9 : 11.5, font = `${cols.wt} ${fz(12)}px ${cols.sans}`;
      if (s < 0.028) return items;
      const vis = LM.landmarks.filter(l => typeOn(l.c) && !(l.t === 2 && s < 0.1)).map(l => ({ l, x: toScreenX(l.x), y: toScreenY(l.y) })).filter(o => o.x > -20 && o.y > -20 && o.x < W + 20 && o.y < H + 20);
      vis.sort((p, q) => p.l.t - q.l.t);
      for (const o of vis) {
        placed.push([o.x - r, o.y - 7, 2 * r]);
        let w = null;
        if (s >= 0.06 && (o.l.t === 1 || s >= 0.25)) w = labelBox(c, T(o.l.n), o.x + r + 5, o.y, placed, font);
        items.push({ x: o.x, y: o.y, r, kind: o.l.c, name: w !== null ? T(o.l.n) : null, font }); tapHits.push([o.x, o.y, r, o.l.x, o.l.y]);
      }
      return items;
    }
    function drawLandmarks(items) {
      if (!LM) return;
      const c = ctx2; c.textBaseline = "middle"; c.textAlign = "left"; c.lineJoin = "round";
      for (const it of items) {
        badge(it.x, it.y, it.r, it.kind);
        if (it.name) { c.font = it.font; if (!cols.noHalo) { c.lineWidth = 3.5; c.strokeStyle = cols.haloC || cols.bg; c.globalAlpha = 0.9; c.strokeText(it.name, it.x + it.r + 5, it.y); c.globalAlpha = 1; } c.fillStyle = cols.lbl || cols.ink; shadowText(c, it.name, it.x + it.r + 5, it.y); }
      }
      // airports: a plane badge when on screen, otherwise an arrow pill at the edge pointing at it with the distance
      edgeHits = [];
      const all = typeOn("airport") ? LM.airports.concat(LM.edge) : [];
      for (const a of all) {
        const x = toScreenX(a.x), y = toScreenY(a.y), near = LM.airports.includes(a);
        if (x > 18 && x < W - 18 && y > 18 && y < H - 18) {
          badge(x, y, 12.5, "plane"); tapHits.push([x, y, 12.5, a.x, a.y]);
          const font = `${art() ? cols.wt : 700} ${fz(12)}px ${cols.sans}`; c.font = font; if (!cols.noHalo) { c.lineWidth = 3.5; c.strokeStyle = cols.haloC || cols.bg; c.globalAlpha = 0.9; c.strokeText(T(a.n), x + 18, y); c.globalAlpha = 1; } c.fillStyle = cols.lbl || cols.ink; shadowText(c, T(a.n), x + 18, y);
          continue;
        }
        const pAl = pillAlpha(performance.now()); if (pAl < 0.02) continue;            // faded out: not drawn and not tappable until there is activity again
        const km = Math.hypot(a.x - view.cx, a.y - view.cy) / 1000, text = T(`${a.n} · ${Math.round(km)} km`);
        c.font = `${cols.wt} ${fz(12)}px ${cols.sans}`; const tw = c.measureText(text).width, pw = tw + 38, ph = 26;
        const fr = look() && look().frame ? 26 : 10;                                   // the Poster's frame takes more of the edge
        const dx = x - W / 2, dy = y - H / 2, ex = W / 2 - pw / 2 - fr, ey = H / 2 - ph / 2 - fr, k = Math.min(dx ? ex / Math.abs(dx) : 1e9, dy ? ey / Math.abs(dy) : 1e9);
        let px = W / 2 + dx * k, py = H / 2 + dy * k;
        py = Math.max(look() && look().frame ? 68 : 58, Math.min(H - 36, py)); if (py < 80) px = Math.max(px, 190 + pw / 2);   // keep clear of the Drag / Buttons switch and the attribution line
        if (plate.offsetWidth && getComputedStyle(plate).display !== "none") { const pr = plate.offsetLeft + plate.offsetWidth + 10, pb = plate.offsetTop + plate.offsetHeight + 6; if (py - ph / 2 < pb && px - pw / 2 < pr) px = pr + pw / 2; }   // and the Poster's title plate
        { const vis = el => el.offsetWidth && getComputedStyle(el).display !== "none";            // v4.10: and Open-world's compass (top right) and title plate (bottom left)
          for (const el of [compass, vcard]) if (vis(el)) { const l = el.offsetLeft - 8, b = el.offsetTop + el.offsetHeight + 8; if (py - ph / 2 < b && px + pw / 2 > l) px = l - pw / 2; }     // v4.11: and Cosy Village's title card
          for (const el of [owPlate]) if (vis(el)) { const r = el.offsetLeft + el.offsetWidth + 10, t = el.offsetTop - 6; if (py + ph / 2 > t && px - pw / 2 < r) px = r + pw / 2; } }
        px = Math.min(px, W - pw / 2 - fr);
        for (let g = 0; g < 6 && edgeHits.some(q => px - pw / 2 < q[0] + q[2] + 6 && px + pw / 2 + 6 > q[0] && py - ph / 2 < q[1] + q[3] + 4 && py + ph / 2 + 4 > q[1]); g++) py += py < H / 2 ? ph + 6 : -(ph + 6);   // never on top of another airport's pill
        c.beginPath(); c.roundRect(px - pw / 2, py - ph / 2, pw, ph, 13); c.fillStyle = cols.pillFill || cols.ink; c.globalAlpha = 0.92 * pAl; c.fill(); c.globalAlpha = pAl;
        c.save(); c.translate(px - pw / 2 + 15, py); c.rotate(Math.atan2(dx, -dy)); const g = 15 / 24; c.scale(g, g); c.translate(-12, -12); c.fillStyle = cols.pillText || cols.bg; c.fill(planePath); c.restore();
        c.fillStyle = cols.pillText || cols.bg; c.fillText(text, px - pw / 2 + 28, py + 0.5); c.globalAlpha = 1;
        edgeHits.push([px - pw / 2, py - ph / 2, pw, ph, a.x, a.y]);
      }
    }

    /* ---------- Stations (overlay) ---------- */
    function levelFor() {
      const need = view.s * dpr * 0.8;
      for (let z = 0; z < meta.scales.length; z++) if (meta.scales[z] >= need) return z;
      return meta.scales.length - 1;
    }
    function readColours() {               // the drawing colours and type for the current style (Geographic follows the page's light or dark theme)
      const LK = look();
      if (LK) { cols = Object.assign({}, LK.cols); return; }
      const cs = getComputedStyle(root), v = n => cs.getPropertyValue(n).trim();
      cols = { bg: v("--bg") || "#F1F2EF", ink: v("--ink") || "#23272B", muted: v("--muted") || "#697177", fill: v("--station-fill") || "#fff", sans: v("--sans") || "Outfit, sans-serif", wt: 600, fs: 0, sw: "", ls: 0, upper: false };
    }
    const lineColour = lid => look() ? look().lineColour(lid) : LINE_COL[lid];
    // park, lake and river names (Artistic styles): placed after the stations so they never push a station name off
    function drawAreaLabels(placed) {
      const LK = look(); if (!LB || !LK || !show.labels) return;
      const A = LK.area, c = ctx2, s = view.s; c.textBaseline = "middle"; c.textAlign = "center"; c.lineJoin = "round";
      let n = 0, na = 0; const wide = isWide(), got = []; labelStats.areas = 0;
      if (!LB.ranked) LB.ranked = LB.labels.slice().sort((p, q) => q.a * (FAMOUS.has(q.n.toLowerCase()) ? 4 : 1) - p.a * (FAMOUS.has(p.n.toLowerCase()) ? 4 : 1));
      for (const l of LB.ranked) {
        if (n > 60) break;
        const river = l.k === "river";
        if (wide && !river && na >= CAP_AREA) continue;
        if (river ? s < A.riverS : l.a * s * s < 2600 || l.a * s * s > W * H * 0.8) continue;
        const x = toScreenX(l.x), y = toScreenY(l.y); if (x < 30 || y < 14 || x > W - 30 || y > H - 14) continue;
        const fsz = A.fixed || (river ? Math.min(20, 13 + s * 14) : Math.min(16, 11.5 + Math.log10(l.a * s * s / 2600 + 1) * 3.2));
        c.font = `${A.italic ? "italic " : ""}${A.wt}${fsz.toFixed(1)}px ${A.family}`; const txt = A.upper ? l.n.toUpperCase() : l.n, w = c.measureText(txt).width;
        if (A.fit && !river && w > Math.sqrt(l.a * s * s) * A.fit) continue;            // cream names only where the park or lake is big enough to hold them
        let ang = river ? -l.r * Math.PI / 180 : 0; if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        const bw = Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * fsz, bh = Math.abs(Math.sin(ang)) * w + Math.abs(Math.cos(ang)) * fsz, bx = x - bw / 2, by = y - bh / 2;
        if (bx < 6 || by < 6 || bx + bw > W - 6 || by + bh > H - 6) continue;          // whole name on the map
        if (placed.some(q => bx < q[0] + q[2] + 2 && bx + bw + 2 > q[0] && by < q[1] + (q[3] || 14) && by + bh > q[1])) continue;
        if (wide && !river && got.some(g => Math.hypot(g[0] - x, g[1] - y) < SPACE_AREA)) continue;
        placed.push([bx, by, bw]); n++; if (!river) { na++; labelStats.areas++; got.push([x, y]); }
        const K = l.k === "park" ? A.park : A.water;
        c.save(); c.translate(x, y); c.rotate(ang);
        if (K.halo) { c.lineWidth = 3.5; c.strokeStyle = K.halo; c.strokeText(txt, 0, 0); }
        c.fillStyle = K.fill; c.fillText(txt, 0, 0); c.restore();
      }
      c.textAlign = "left";
    }
    // v3.78: label hierarchy. Wide or more (maps 11 km across or wider): at most 25 station names and 8 park or lake names, busiest (or biggest and best known) first,
    // spaced out so each area shows its most important name. Closer in there is no cap; overlap is the only rule, and busier stations claim space first.
    const WIDE_KM = 11, CAP_STN = 25, CAP_AREA = 8, SPACE_STN = 70, SPACE_AREA = 120;
    const isWide = () => W / view.s / 1000 >= WIDE_KM;
    const labelStats = { stations: 0, areas: 0, crossed: 0, rightCrossed: 0, wrapped: 0 };      // the last frame's name counts (debug: window.__fm.labels); crossed = names left with a line under them, rightCrossed = how many would have had one with the old right-of-icon rule
    // v4.05: the drawn lines in screen space (stripe lanes included) in a coarse grid, so a station name can be tested against them
    function lineGrid() {
      const CELL = 48, cells = new Map(), segs = [], half = lineW() / 2 + 1.5, s = view.s, lw = lineW(), stripe = stripeOf(lw), [bx0, by0, bx1, by1] = lineBox();
      const G = { overlap(x, y, w, h) {              // px of line lying inside the box (x, y, w, h), allowing for the line's own width
        if (!segs.length) return 0;
        const l = x - half, t = y - half, r = x + w + half, b = y + h + half, seen = new Set(); let sum = 0;
        for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++) for (let j = Math.floor(t / CELL); j <= Math.floor(b / CELL); j++) {
          const list = cells.get(i * 4096 + j); if (!list) continue;
          for (const k of list) {
            if (seen.has(k)) continue; seen.add(k);
            const q = segs[k], dx = q[2] - q[0], dy = q[3] - q[1]; let t0 = 0, t1 = 1, ok = true;
            for (const [p, e] of [[-dx, q[0] - l], [dx, r - q[0]], [-dy, q[1] - t], [dy, b - q[1]]]) {         // Liang-Barsky clip of the segment to the box
              if (p === 0) { if (e < 0) { ok = false; break; } } else { const u = e / p; if (p < 0) { if (u > t1) { ok = false; break; } if (u > t0) t0 = u; } else { if (u < t0) { ok = false; break; } if (u < t1) t1 = u; } }
            }
            if (ok) sum += (t1 - t0) * Math.hypot(dx, dy);
          }
        }
        return sum;
      } };
      if (!RG || !anyLines()) return G;
      for (const lid of RG.ids) {
        if (/^rb/.test(lid) || !lineOn(lid)) continue;                                                               // boats are thin dashed routes on the river, not rails
        for (const sg of RG.d.lines[lid].segments) {
          const b = sg._b; if (b[2] < bx0 || b[0] > bx1 || b[3] < by0 || b[1] > by1) continue;
          const P = segScreen(sg, lid, stripe);
          let px = P[0][0], py = P[0][1];
          for (let i = 1; i < P.length; i++) {
            const qx = P[i][0], qy = P[i][1]; if (i < P.length - 1 && Math.abs(qx - px) + Math.abs(qy - py) < 4) continue;      // thin out vertices closer than 4 px
            if (Math.max(px, qx) > -CELL && Math.min(px, qx) < W + CELL && Math.max(py, qy) > -CELL && Math.min(py, qy) < H + CELL) {
              const id = segs.push([px, py, qx, qy]) - 1;
              for (let ci = Math.floor(Math.min(px, qx) / CELL); ci <= Math.floor(Math.max(px, qx) / CELL); ci++) for (let cj = Math.floor(Math.min(py, qy) / CELL); cj <= Math.floor(Math.max(py, qy) / CELL); cj++) { const k = ci * 4096 + cj; (cells.get(k) || cells.set(k, []).get(k)).push(id); }
            }
            px = qx; py = qy;
          }
        }
      }
      return G;
    }
    function drawStations(dprv, placed) {
      const s = view.s, lvl = s < 0.05 ? 0 : s < 0.5 ? 1 : 2, wide = isWide();
      const c = ctx2, g = ctx2, labels = [], cand = [], dots = [];
      let shown = 0;
      // v4.06: every station icon is one size, the widest the lines call for: three stripe lanes side by side (1.5 stripe widths either side of the centre) as at Liverpool Street
      const lw = lineW(), stripeW = lvl === 0 ? 0 : stripeOf(lw), pad = lvl === 0 ? 1.5 : 2.5, bigR = lw / 2 + stripeW * 1.5 + pad;      // zoomed right out the icon stays small (it is not widened for the lanes)
      const isPier = st => st.modes.includes("river-bus") || st.modes.includes("ferry");
      const houses = art() && look().house && s >= 0.25;               // v4.11 Cosy Village: tiny houses at the closer zooms (drawn with the map, once per view)
      const dot = (st, x, y, r, live) => {
        dots.push([x, y, r, st]); tapHits.push([x, y, r, st.x, st.y]);
        const pier = isPier(st);
        if (houses && !pier && live) { house(g, x, y, r, st.lines.length ? mixHex(lineColour(st.lines[0]), "#8A4B2F", 0.25) : "#8A4B2F"); return; }
        g.beginPath();
        if (pier) { g.moveTo(x, y - r - 1); g.lineTo(x + r + 1, y); g.lineTo(x, y + r + 1); g.lineTo(x - r - 1, y); g.closePath(); }
        else g.arc(x, y, r, 0, 6.2832);
        g.fillStyle = cols.fill; g.fill(); g.lineWidth = live ? (art() ? (cols.stW || 1.4) : 1.6) : (cols.stW2 || 1.1); g.strokeStyle = live ? cols.ink : cols.muted; g.stroke();
      };
      for (const st of stations) {
        const nl = st.lines.filter(lineOn).length, live = nl > 0, hub = nl > 1;
        const x = toScreenX(st.x), y = toScreenY(st.y);
        if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
        const r0 = lvl === 0 ? 2 : lvl === 1 ? (live ? 3.2 : 2.4) : (live ? 5 : 3.6), r = live && !isPier(st) && anyLines() && RG ? Math.max(r0, bigR) : r0;
        const drawn = !(lvl === 0 && !live) && !(lvl === 1 && !live && s < 0.12);      // v4.29 (local): zoomed out every station of a shown line stays, as the small icon (it used to keep only the interchanges)
        if (wide && live && !(st.modes.includes("river-bus") && st.modes.length === 1)) cand.push([st, x, y, r, drawn]);
        if (!drawn) continue;
        shown++; dot(st, x, y, r, live);
        if (!wide && lvl > 0 && (live || lvl === 2)) labels.push([st, x, y, r, hub ? 0 : live ? 1 : 2]);
      }
      statStations.textContent = shown; labelStats.stations = 0; labelStats.crossed = 0; labelStats.rightCrossed = 0; labelStats.wrapped = 0;
      if (!show.labels) return;
      c.font = `${cols.sw}${fz(lvl === 2 ? 13 : 11)}px ${cols.sans}`; c.textBaseline = "middle"; c.textAlign = "left"; c.lineJoin = "round";
      // v4.06: a long name can wrap onto two or three lines (balanced at word breaks) so it uses height instead of spreading across the map. Each name tries its layouts on each of eight
      // sides of its icon and takes the first clear of every line, other icon and other name; if every try crosses a line it takes the one with the least line under it.
      const fsz = fz(lvl === 2 ? 13 : 11), lh = Math.round(fsz * 1.06), WRAP_AT = fsz * 7.5;
      const wrapCache = new Map();
      const layouts = nm => {
        const key = c.font + "|" + nm, hit = wrapCache.get(key); if (hit) return hit;
        const words = nm.split(" "), m = t => c.measureText(t).width, w1 = m(nm), mk = lines => ({ lines, w: Math.max(...lines.map(m)), h: lines.length === 1 ? 14 : lines.length * lh });
        let L2 = null, L3 = null;
        if (words.length >= 2) { let bw = 1e9; for (let a = 1; a < words.length; a++) { const l = [words.slice(0, a).join(" "), words.slice(a).join(" ")], mw = Math.max(m(l[0]), m(l[1])); if (mw < bw - 0.5) { bw = mw; L2 = l; } } }
        if (words.length >= 4) { let bw = 1e9; for (let a = 1; a < words.length - 1; a++) for (let b = a + 1; b < words.length; b++) { const l = [words.slice(0, a).join(" "), words.slice(a, b).join(" "), words.slice(b).join(" ")], mw = Math.max(m(l[0]), m(l[1]), m(l[2])); if (mw < bw - 0.5) { bw = mw; L3 = l; } } }
        const out = [];
        if (w1 > WRAP_AT && L2) { out.push(mk(L2)); if (L3 && mk(L2).w > WRAP_AT * 1.2) out.push(mk(L3)); out.push(mk([nm])); }      // long: wrapped first, one line as a fallback
        else { out.push(mk([nm])); if (L2) out.push(mk(L2)); }                                                                    // short: one line, wrapped only if that is the one that fits
        if (wrapCache.size > 3000) wrapCache.clear(); wrapCache.set(key, out); return out;
      };
      let grid = null;
      const put = (st, x, y, r) => {
        const nm = T(st.name), d = r * 0.7 + 2, g = r + 4, opts = layouts(nm);
        let best = null, bestScore = 1e9, onLine = 0, first = true;
        for (let k = 0; k < 8; k++) {
          for (let mi = 0; mi < opts.length; mi++) {
            const { w, h } = opts[mi];
            const side = [[x + g, y - h / 2, "l"], [x - g - w, y - h / 2, "r"], [x + d, y - d - h, "l"], [x + d, y + d, "l"], [x - d - w, y - d - h, "r"], [x - d - w, y + d, "r"], [x - w / 2, y - r - 3 - h, "c"], [x - w / 2, y + r + 3, "c"]][k];
            const [bx, by] = side;
            if (bx > W || bx + w < 0) continue;
            if (placed.some(q => bx < q[0] + q[2] + 2 && bx + w + 2 > q[0] && by < q[1] + (q[3] || 14) && by + h > q[1])) continue;
            if (!grid) grid = lineGrid();
            const len = grid.overlap(bx, by, w, h);
            if (first) { onLine = len; first = false; }
            let score = len + k * 0.4 + mi * 0.6;
            for (const q of dots) if (q[3] !== st && q[0] + q[2] + 1 > bx && q[0] - q[2] - 1 < bx + w && q[1] + q[2] + 1 > by && q[1] - q[2] - 1 < by + h) score += 30;      // another icon
            if (score < bestScore) { bestScore = score; best = [bx, by, len, mi, side[2]]; }
          }
          if (bestScore < 0.5 + k * 0.4) break;
        }
        if (!best) return false;
        const [bx, by, len, mi, al] = best, { lines, w, h } = opts[mi], n = lines.length, lineH = n === 1 ? 14 : lh, ax = al === "l" ? bx : al === "r" ? bx + w : bx + w / 2;
        placed.push([bx, by, w, h]); c.textAlign = al === "l" ? "left" : al === "r" ? "right" : "center";
        lines.forEach((ln, i) => {
          const cy = by + lineH / 2 + i * lineH;
          if (!cols.noHalo) { c.lineWidth = 3; c.strokeStyle = cols.haloC || cols.bg; c.globalAlpha = 0.9; c.strokeText(ln, ax, cy); c.globalAlpha = 1; }
          c.fillStyle = cols.lbl || cols.ink; shadowText(c, ln, ax, cy);
        });
        c.textAlign = "left"; labelStats.stations++; if (onLine > 0) labelStats.rightCrossed++; if (len > 0) labelStats.crossed++; if (n > 1) labelStats.wrapped++; return true;
      };
      if (wide) {
        cand.sort((a, b) => b[0].rank - a[0].rank);
        const got = [];
        for (const [st, x, y, r, drawn] of cand) {
          if (got.length >= CAP_STN) break;
          if (got.some(g => Math.hypot(g[0] - x, g[1] - y) < SPACE_STN)) continue;      // one name per area: a busier station nearby already has it
          if (!drawn) dot(st, x, y, r, true);
          if (put(st, x, y, r)) got.push([x, y]);
        }
        return;
      }
      labels.sort((a, b) => a[4] - b[4] || b[0].rank - a[0].rank);
      for (const [st, x, y, r] of labels) put(st, x, y, r);
    }

    function house(c, x, y, r, roof) {           // cream walls, a roof in the line's colour (the first line's at an interchange), a little door, a soft shadow; about 2r wide
      const k = r / 7.5, br = VILLAGE.brown;
      c.fillStyle = "rgba(60,80,30,.25)"; c.beginPath(); c.ellipse(x + k, y + 7 * k, 8 * k, 2.5 * k, 0, 0, 6.2832); c.fill();
      c.lineJoin = "round"; c.lineWidth = Math.max(1, Math.min(1.6, 1.3 * k)); c.strokeStyle = br;
      c.beginPath(); c.rect(x - 5 * k, y - k, 10 * k, 7 * k); c.fillStyle = "#FFF6E0"; c.fill(); c.stroke();
      c.beginPath(); c.moveTo(x - 7 * k, y); c.lineTo(x, y - 7 * k); c.lineTo(x + 7 * k, y); c.closePath(); c.fillStyle = roof; c.fill(); c.stroke();
      c.fillStyle = br; c.fillRect(x - 1.2 * k, y + 2 * k, 2.4 * k, 4 * k);
    }

    /* ---------- The fixed edge (v4.29): Greater London, and nothing outside it ---------- */
    // geo/outline.js (tools/geo/make_outline.py): "gl" is the outline of Greater London (the Thames filled in to mid-river), "keep" is that grown by 500 m. Outside "gl" the map is blank paper
    // and a thin line marks the edge. Lines, stations, landmarks and trains are kept inside "keep" (a station within 500 m of the edge stays, with its line), and a line that leaves the map is
    // labelled with where it goes ("to Epping"). Done by clipping when drawing, so the data underneath is whole and the live layer needs no changes.
    function pip(ring, x, y) { let ins = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) { const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; }
    const inKeep = (x, y) => !OUT || pip(OUT.keep[0], x, y);
    function applyOutline() {                      // the station list and the landmarks inside the keep zone (run again when either arrives)
      if (OUT && stationsAll) stations = stationsAll.filter(q => inKeep(q.x, q.y));
      if (OUT && LM && !LM.trimmed) { LM.landmarks = LM.landmarks.filter(l => inKeep(l.x, l.y)); LM.trimmed = true; }
      dirty();
    }
    function ringTo(c, ring) { for (let i = 0; i < ring.length; i += 2) { const x = toScreenX(ring[i]), y = toScreenY(ring[i + 1]); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.closePath(); }
    function paintOutside() {                      // paper over everything outside Greater London (tiles included)
      if (!OUT) return; const c = ctx2;
      c.beginPath(); c.rect(-2, -2, W + 4, H + 4); ringTo(c, OUT.gl[0]); c.fillStyle = cols.bg; c.fill("evenodd");
    }
    function edgeLine() {
      if (!OUT) return; const c = ctx2, pa = art();
      c.beginPath(); ringTo(c, OUT.gl[0]); c.lineJoin = "round"; c.lineWidth = Math.max(1, Math.min(1.5, view.s * 1500)); c.strokeStyle = pa ? (cols.muted || cols.ink || "#333") : theme === "dark" ? "rgba(230,234,237,.4)" : "rgba(35,39,43,.5)"; c.globalAlpha = pa ? (style === "night" ? 0.4 : 0.9) : 0.8; c.stroke(); c.globalAlpha = 1;
    }
    function clipKeep(c) { if (!OUT) return; c.beginPath(); ringTo(c, OUT.keep[0]); c.clip(); }
    function exitBox(e) {                          // the world box of an exit's track, worked out once
      if (!e._b) { let x0 = e.x, y0 = e.y, x1 = e.x, y1 = e.y; const P = e.path.concat([e.ex, e.ey]); for (let k = 0; k < P.length; k += 2) { if (P[k] < x0) x0 = P[k]; if (P[k] > x1) x1 = P[k]; if (P[k + 1] < y0) y0 = P[k + 1]; if (P[k + 1] > y1) y1 = P[k + 1]; } e._b = [x0, y0, x1, y1]; }
      return e._b;
    }
    function exitOnScreen(e, pad) { const b = exitBox(e); return toScreenX(b[2]) > -pad && toScreenX(b[0]) < W + pad && toScreenY(b[1]) > -pad && toScreenY(b[3]) < H + pad; }       // any part of the track, not just its end
    function drawExitTracks() {                    // where a line leaves the map: its track carries on past the edge to an arrowhead. Drawn with the lines, so station icons sit on top of it
      if (!OUT || !anyLines()) return;
      const c = ctx2, lw = lineW(), pa = art(), cas = pa && look().casing, hl = lw * 2.2 + 3, hw = lw * 1.35 + 1.8;
      c.lineJoin = "round"; c.lineCap = "round";
      for (const e of OUT.exits) {
        const on = e.lines.filter(lineOn); if (!on.length || !exitOnScreen(e, hl + 20)) continue;
        const x = toScreenX(e.ex), y = toScreenY(e.ey), ax = e.dx, ay = -e.dy, nx = -ay, ny = ax, P = e.path;
        const dash = (e.lines.includes("thameslink") && lw >= 3.2);
        on.forEach((l, i) => {
          const nrl = l === "national-rail", NP = nrl ? nrPal(pa) : null;
          const o = (i - (on.length - 1) / 2) * lw * 0.95, col = nrl ? NP.col(NP.k0) : lineColour(l);                  // lines leaving together run side by side
          const pts = []; for (let k = 0; k < P.length; k += 2) pts.push([toScreenX(P[k]) + nx * o, toScreenY(P[k + 1]) + ny * o]);
          const tip = [x + nx * o + ax * hl, y + ny * o + ay * hl], b = [x + nx * o, y + ny * o];
          if (nrl && NP.dark && (NP.k0 === "black" || NP.k1 === "black")) {                  // a grey edge so black shows on a dark map, as on the track itself
            c.globalAlpha = 1; c.strokeStyle = c.fillStyle = "#69737C";
            if (pts.length > 1) { c.lineWidth = lw + 2; c.beginPath(); smoothTo(c, pts); c.stroke(); }
            c.beginPath(); c.moveTo(tip[0] + ax * 1.2, tip[1] + ay * 1.2); c.lineTo(b[0] + nx * (hw + 1.2), b[1] + ny * (hw + 1.2)); c.lineTo(b[0] - nx * (hw + 1.2), b[1] - ny * (hw + 1.2)); c.closePath(); c.fill();
          }
          for (const pass of cas ? [0, 1] : [1]) {
            const wide = pass === 0 ? casingW(lw) - lw : 0;
            c.strokeStyle = pass === 0 ? look().casing : col; c.fillStyle = c.strokeStyle; c.globalAlpha = pass === 1 && look() && look().lineAlpha || 1;
            if (pts.length > 1) { c.lineWidth = lw + wide; c.beginPath(); smoothTo(c, pts); c.stroke(); }
            c.beginPath(); c.moveTo(tip[0] + ax * wide * 0.6, tip[1] + ay * wide * 0.6); c.lineTo(b[0] + nx * (hw + wide * 0.6), b[1] + ny * (hw + wide * 0.6)); c.lineTo(b[0] - nx * (hw + wide * 0.6), b[1] - ny * (hw + wide * 0.6)); c.closePath(); c.fill();
          }
          if (nrl && pts.length > 1) {                                                              // National Rail's blocks across the line, as on the rest of it (the arrowhead stays solid)
            const d = lw * 1.9; c.globalAlpha = NP.LK && NP.LK.lineAlpha || 1; c.strokeStyle = NP.col(NP.k1); c.lineWidth = lw; c.lineCap = "butt"; c.setLineDash([d, d]); c.beginPath(); smoothTo(c, pts); c.stroke(); c.setLineDash([]); c.lineCap = "round";
          }
          if (l === "thameslink" && lw >= 3.2 && pts.length > 1) {                                 // Thameslink's white dash down the middle, as on the rest of the line
            c.globalAlpha = look() && look().lineAlpha || 1; c.strokeStyle = cas ? look().casing : "#FFFFFF"; c.lineWidth = Math.max(1, lw * 0.34); c.setLineDash([lw * 2.4, lw * 1.7]); c.lineCap = "butt"; c.beginPath(); smoothTo(c, pts); c.stroke(); c.setLineDash([]); c.lineCap = "round";
          }
          c.globalAlpha = 1;
        });
      }
    }
    function drawExitLabels(placed) {              // and where it goes, written beyond the arrowhead (after the station names, so it can keep clear of them)
      if (!OUT || !anyLines() || !show.labels) return;
      const c = ctx2, drawnExits = [], lw = lineW(), hl = lw * 2.2 + 3;
      c.font = `${cols.wt} ${fz(10.5)}px ${cols.sans}`; c.textBaseline = "middle"; c.lineJoin = "round";
      for (const e of OUT.exits) {
        const on = e.lines.filter(lineOn); if (!on.length) continue;
        const x = toScreenX(e.ex), y = toScreenY(e.ey); if (x < -120 || x > W + 120 || y < -40 || y > H + 40) continue;
        const ax = e.dx, ay = -e.dy;
        const text = T("to " + e.t), side = Math.abs(ax) < 0.45 ? "center" : ax > 0 ? "left" : "right", gap = hl + 6 + (on.length - 1) * lw * 0.5;
        const px = x + ax * gap + (side === "left" ? 2 : side === "right" ? -2 : 0), py = y + ay * gap + (side === "center" ? ay * 7 : 0);
        const tw = c.measureText(text).width; let sd = side, qx = px, qy = Math.max(10, Math.min(H - 10, py));
        if (sd === "right" && qx - tw < 4) { sd = "left"; qx = x + hl + 8; } else if (sd === "left" && qx + tw > W - 4) { sd = "right"; qx = x - hl - 8; }       // not off the edge of the screen
        if (sd === "center") qx = Math.max(tw / 2 + 4, Math.min(W - tw / 2 - 4, qx));
        const bx = sd === "center" ? qx - tw / 2 : sd === "left" ? qx : qx - tw;
        const hit = yy => drawnExits.some(r => bx < r[2] + 4 && bx + tw + 4 > r[0] && yy - 7 < r[3] && yy + 7 > r[1]) || (placed || []).some(r => bx < r[0] + r[2] + 3 && bx + tw + 3 > r[0] && yy - 7 < r[1] + (r[3] || 14) && yy + 7 > r[1]);
        let free = false; if (!e.q) for (const dy of [0, -14, 14, -28, 28]) if (!hit(qy + dy)) { qy += dy; free = true; break; }       // clear of the station names and of the other labels, or not written
        if (!free) continue;
        drawnExits.push([bx, qy - 7, bx + tw, qy + 7]); c.textAlign = sd;
        if (!cols.noHalo) { c.lineWidth = 3.5; c.strokeStyle = cols.haloC || cols.bg; c.globalAlpha = 0.9; c.strokeText(text, qx, qy); c.globalAlpha = 1; }
        c.fillStyle = cols.lbl || cols.ink; c.fillText(text, qx, qy);
      }
      c.textAlign = "left";
    }

    /* ---------- Rail lines (v3.60): drawn here, not in the tiles, so they can be thick, smooth, side by side on shared track, and switched off ---------- */
    function prepRG(d) {
      const ids = Object.keys(d.lines).filter(l => LINE_COL[l]).sort((a, b) => (b === "national-rail") - (a === "national-rail") || (a === "thameslink") - (b === "thameslink") || (a === "circle" || a === "hammersmith-city") - (b === "circle" || b === "hammersmith-city"));   // Thameslink is drawn last: no Tube line hides it where they cross or run together
      for (const lid of ids) {
        const ends = {}; d.lines[lid]._id = lid;
        for (const sg of d.lines[lid].segments) {
          let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12; for (const p of sg.path) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
          sg._b = [x0, y0, x1, y1];
          sg._u = sg.u || sg.path.slice(1).map(() => 0);      // stripe lanes per edge, worked out when the data is built (conflate.py)
          (ends[sg.a] = ends[sg.a] || []).push(sg.path[0]); (ends[sg.b] = ends[sg.b] || []).push(sg.path[sg.path.length - 1]);
        }
        d.lines[lid]._joins = Object.values(ends).filter(a => a.length > 1);
      }
      return { d, ids };
    }
    function offsetPts(P, off) {          // each vertex moves sideways by the average of its two edges' offsets, so a stripe eases out or in instead of jumping
      const n = P.length, N = [], out = [];
      for (let i = 0; i < n - 1; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], L = Math.hypot(dx, dy) || 1; N.push([-dy / L, dx / L]); }
      for (let j = 0; j < n; j++) {
        let nx, ny, o, d = 1;
        if (j === 0) { nx = N[0][0]; ny = N[0][1]; o = off[0]; }
        else if (j === n - 1) { nx = N[n - 2][0]; ny = N[n - 2][1]; o = off[n - 2]; }
        else {
          const a = N[j - 1], b = N[j]; nx = a[0] + b[0]; ny = a[1] + b[1]; const ml = Math.hypot(nx, ny);
          if (ml < 1e-6) { nx = a[0]; ny = a[1]; } else { nx /= ml; ny /= ml; d = Math.max(0.55, nx * a[0] + ny * a[1]); }
          o = (off[j - 1] + off[j]) / 2;
        }
        out.push([P[j][0] + nx * o / d, P[j][1] + ny * o / d]);
      }
      return out;
    }
    /* ---------- Connector rebuild, stage 4 (?track, local): the lines are drawn from geo/track_graph.js (made by tools/geo/track_build.py and track_order.py) ----------
       One track graph for every mode except the boats, the cable car and the Woolwich Ferry (still from rail_graph.js). Each edge runs connector to connector and
       carries its lines in one order (left to right standing at node a looking to b). Lanes are worked out here from the lines switched on: on an edge with k lines
       shown, the line at place q is (q - (k - 1) / 2) stripes to the right of a to b. Where a line's lane differs between two edges (a line joins or leaves next to it),
       both ends ease to the average over a short distance, so the stripe meets itself at the connector with no gap or step. Live trains use the same lanes (laneAt). */
    let TK = null;
    function prepTrack(T) {
      const E = T.edges, N = new Map(T.nodes.map(n => [n.id, n])), cont = new Map(), add = (k, j) => { const a = cont.get(k); if (a) { if (!a.includes(j)) a.push(j); } else cont.set(k, [j]); };
      for (const e of E) {
        let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12; const c = [0], P = e.path;
        for (let i = 0; i < P.length; i++) { const p = P[i]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; if (i) c.push(c[i - 1] + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])); }
        e._b = [x0, y0, x1, y1]; e._c = c; e._len = c[c.length - 1];
      }
      for (const lid in T.lines) for (const r of T.lines[lid].routes) for (let k = 1; k < r.length; k++) {      // where each line goes on to from each edge, from its own routes
        const i = Math.abs(r[k - 1]) - 1, j = Math.abs(r[k]) - 1, v = r[k - 1] > 0 ? E[i].b : E[i].a; add(lid + "|" + v + "|" + i, j); add(lid + "|" + v + "|" + j, i);
      }
      const conn = T.nodes.filter(n => n.kind !== "station");                     // the red connectors: branch points and line ends
      const at = new Map(); for (const e of E) for (const v of [e.a, e.b]) { const s = at.get(v) || at.set(v, new Set()).get(v); for (const l of e.lines) s.add(l); }
      for (const n of conn) n._lines = [...(at.get(n.id) || [])].sort();
      return { T, E, N, cont, conn, sig: null, lane: null };
    }
    function trackLanes() {                       // per edge and line shown: [lane, eased lane at node a, eased lane at node b], in stripes, + = right of a to b
      const sig = GROUPS.map(k => show[k] ? 1 : 0).join("");
      if (TK.sig === sig) return TK.lane;
      const E = TK.E, c = new Map(), lane = new Map();
      E.forEach((e, i) => { const vis = e.order.filter(lineOn), k = vis.length; vis.forEach((l, q) => c.set(i + "|" + l, q - (k - 1) / 2)); });
      // At each connector, every edge of a line that meets there gets one shared value, so the stripe meets itself on every branch with no step.
      // Values are taken to the right of the way out of the connector along each edge (x). Edges the line runs between (from its routes) are on
      // opposite sides of the connector (s = +1 / -1); the shared value M is the average of s * x, and each edge then ends at s * M.
      const at = new Map();                          // line|node -> edges of that line shown there
      for (const key of c.keys()) { const bar = key.indexOf("|"), i = +key.slice(0, bar), l = key.slice(bar + 1); for (const v of [E[i].a, E[i].b]) { const k = l + "|" + v; (at.get(k) || at.set(k, []).get(k)).push(i); } }
      const ends = new Map();                        // i|l|v -> lane at that end (stripes, + = right of a to b)
      for (const [k, list] of at) {
        const bar = k.indexOf("|"), l = k.slice(0, bar), v = k.slice(bar + 1), out = i => (E[i].a === v ? 1 : -1) * c.get(i + "|" + l);
        const side = new Map(); let ok = true;
        for (const i0 of list) {
          if (side.has(i0)) continue; side.set(i0, 1); const comp = [i0], todo = [i0];
          while (todo.length) { const i = todo.pop(); for (const j of TK.cont.get(l + "|" + v + "|" + i) || []) { if (!c.has(j + "|" + l)) continue; if (!side.has(j)) { side.set(j, -side.get(i)); comp.push(j); todo.push(j); } else if (side.get(j) === side.get(i)) ok = false; } }
          if (!ok) break;
          const M = comp.reduce((a, i) => a + side.get(i) * out(i), 0) / comp.length;
          for (const i of comp) ends.set(i + "|" + l + "|" + v, (E[i].a === v ? 1 : -1) * side.get(i) * M);
        }
        if (!ok) for (const i of list) ends.set(i + "|" + l + "|" + v, c.get(i + "|" + l));     // an odd loop of routes here: no easing at this connector
      }
      for (const [key, ci] of c) {
        const bar = key.indexOf("|"), i = +key.slice(0, bar), l = key.slice(bar + 1), e = E[i];
        lane.set(key, [ci, ends.get(i + "|" + l + "|" + e.a), ends.get(i + "|" + l + "|" + e.b)]);
      }
      TK.sig = sig; TK.lane = lane; return lane;
    }
    const easeLen = (e, stripe) => Math.min(e._len * 0.45, Math.max(60, 8 * stripe / view.s));       // a lane change takes about 8 stripe widths (at least 60 m)
    function trackLaneAt(i, l, d, stripe) {        // lane (stripes, + = right of a to b) of line l on edge i at d metres from node a
      const L = trackLanes().get(i + "|" + l); if (!L) return 0;
      const e = TK.E[i], k = easeLen(e, stripe), w = x => x < k ? 0.5 * (1 + Math.cos(Math.PI * x / k)) : 0;
      return L[0] + (L[1] - L[0]) * w(d) + (L[2] - L[0]) * w(e._len - d);
    }
    function offsetPtsV(P, V) {                    // as offsetPts, with an offset per vertex
      const n = P.length; if (n < 2) return P; const N = [], out = [];
      for (let i = 0; i < n - 1; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], L = Math.hypot(dx, dy) || 1; N.push([-dy / L, dx / L]); }
      for (let j = 0; j < n; j++) {
        let nx, ny, d = 1;
        if (j === 0) { nx = N[0][0]; ny = N[0][1]; } else if (j === n - 1) { nx = N[n - 2][0]; ny = N[n - 2][1]; }
        else { const a = N[j - 1], b = N[j]; nx = a[0] + b[0]; ny = a[1] + b[1]; const ml = Math.hypot(nx, ny); if (ml < 1e-6) { nx = a[0]; ny = a[1]; } else { nx /= ml; ny /= ml; d = Math.max(0.55, nx * a[0] + ny * a[1]); } }
        out.push([P[j][0] + nx * V[j] / d, P[j][1] + ny * V[j] / d]);
      }
      return out;
    }
    function segScreen(sg, lid, stripe) {          // a piece of one line's track on screen, on its stripe lane
      const P = sg.path.map(p => [toScreenX(p[0]), toScreenY(p[1])]);
      if (sg._t !== undefined) {
        if (!stripe) return P;
        const L = trackLanes().get(sg._t + "|" + lid); if (!L || (!L[0] && !L[1] && !L[2])) return P;
        const e = TK.E[sg._t], k = easeLen(e, stripe), w = x => x < k ? 0.5 * (1 + Math.cos(Math.PI * x / k)) : 0;
        return offsetPtsV(P, e._c.map(d => (L[0] + (L[1] - L[0]) * w(d) + (L[2] - L[0]) * w(e._len - d)) * stripe));
      }
      return stripe && sg._u.some(u => u) ? offsetPts(P, sg._u.map(u => u * stripe)) : P;
    }
    function trackRG() {                           // the track graph in the shape the drawing code takes (one piece per edge and line), plus today's boats and cable car
      const d = { lines: {} };
      for (const lid in TK.T.lines) if (LINE_COL[lid]) d.lines[lid] = { segments: [] };
      TK.E.forEach((e, i) => { for (const l of e.lines) if (d.lines[l]) d.lines[l].segments.push({ a: e.a, b: e.b, path: e.path, _b: e._b, _t: i, _u: [] }); });
      for (const lid in railD.lines) if (!d.lines[lid] && /^rb|cable|ferry/.test(lid)) d.lines[lid] = railD.lines[lid];
      return prepRG(d);
    }
    function trackLiveGraph() {                    // the same for the live layer: stations are connectors, NaPTAN ids reach them through alias
      const lines = {}, alias = {};
      for (const n of TK.T.nodes) for (const id of n.stations || []) if (!(id in alias)) alias[id] = n.id;
      for (const lid in TK.T.lines) {
        const L = TK.T.lines[lid];
        lines[lid] = { stations: L.stations.map(id => { const n = TK.N.get(id); return { id, x: n.x, y: n.y, name: n.name || id }; }), segments: [] };
      }
      TK.E.forEach((e, i) => { for (const l of e.lines) if (lines[l]) lines[l].segments.push({ a: e.a, b: e.b, path: e.path, ei: i }); });
      for (const lid in railD.lines) if (!lines[lid] && /^rb|cable|ferry/.test(lid)) lines[lid] = railD.lines[lid];
      return { lines, alias };
    }
    let conHits = [], conDot = null;
    function drawConnectors() {                    // red circles at branch points and line ends (Ryan, 25 Nov), on top of the lines, the size of the small station icon
      conHits = []; if (!TK || !anyLines()) return;
      const c = ctx2, r = Math.max(2.4, Math.min(3.6, lineW() * 0.6)), [x0, y0, x1, y1] = lineBox();
      const k = Math.round(r * 10) + "|" + dpr;          // one small picture of the dot, stamped at each connector (much quicker than filling hundreds of circles)
      if (!conDot || conDot.k !== k) { const R = Math.ceil((r + 1) * dpr), cv = document.createElement("canvas"); cv.width = cv.height = 2 * R; const g = cv.getContext("2d"); g.scale(dpr, dpr); g.beginPath(); g.arc(R / dpr, R / dpr, r, 0, 6.2832); g.fillStyle = "#E0201B"; g.fill(); g.lineWidth = 1.2; g.strokeStyle = "#FFFFFF"; g.stroke(); conDot = { k, cv, h: R / dpr }; }
      const ga = c.globalAlpha; c.globalAlpha = 1;
      for (const n of TK.conn) {
        if (n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1 || !n._lines.some(lineOn)) continue;
        const x = toScreenX(n.x), y = toScreenY(n.y);
        c.drawImage(conDot.cv, x - conDot.h, y - conDot.h, 2 * conDot.h, 2 * conDot.h); conHits.push([x, y, r, n]);
      }
      c.globalAlpha = ga;
    }
    function trackRef(px, py) {                    // for review notes: the connector under the point, or else the nearest edge
      if (!TK) return "";
      let best = null, bd = 14; for (const n of TK.T.nodes) { const d = Math.hypot(toScreenX(n.x) - px, toScreenY(n.y) - py); if (d < bd) { bd = d; best = n; } }
      if (best) return "connector " + best.id + (best.kind === "station" ? "" : " (" + best.kind + ")");
      let be = null; bd = 30;
      for (const e of TK.E) {
        const b = e._b; if (toScreenX(b[2]) < px - 30 || toScreenX(b[0]) > px + 30 || toScreenY(b[1]) < py - 30 || toScreenY(b[3]) > py + 30) continue;
        for (let i = 1; i < e.path.length; i++) {
          const ax = toScreenX(e.path[i - 1][0]), ay = toScreenY(e.path[i - 1][1]), dx = toScreenX(e.path[i][0]) - ax, dy = toScreenY(e.path[i][1]) - ay, l2 = dx * dx + dy * dy;
          const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0, d = Math.hypot(ax + t * dx - px, ay + t * dy - py);
          if (d < bd) { bd = d; be = e; }
        }
      }
      return be ? "edge " + be.id : "";
    }
    function smoothTo(c, Q) {            // a curve through the middle of each corner: smooth, and it never strays far from the track
      if (Q.length < 2) return; c.moveTo(Q[0][0], Q[0][1]);
      for (let i = 1; i < Q.length - 1; i++) c.quadraticCurveTo(Q[i][0], Q[i][1], (Q[i][0] + Q[i + 1][0]) / 2, (Q[i][1] + Q[i + 1][1]) / 2);
      c.lineTo(Q[Q.length - 1][0], Q[Q.length - 1][1]);
    }
    const lineW = () => Math.max(2, Math.min(6.5, 24 * view.s));
    const stripeOf = lw => lw * 0.92;      // v4.29 (local): lanes at every zoom, so a line on shared track (the National Rail beside the Metropolitan, say) no longer sinks under the one drawn after it when zoomed out
    const casingW = lw => { const L = look(); return L ? L.casingW(lw) : lw; };        // Artistic: the casing round each line (Parchment brown ink, Poster cream)
    function traceLine(c, L, stripe, bx) {        // one line's track, smoothed, moved onto its stripe lane on shared track
      const [x0, y0, x1, y1] = bx;
      for (const sg of L.segments) {
        const b = sg._b; if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
        smoothTo(c, segScreen(sg, L._id, stripe));
      }
      for (const pts of L._joins) for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {   // close the little gaps where neighbouring pairs met the track at slightly different points
        const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
        if (d > 0.3 && d < 150 && pts[i][0] > x0 && pts[i][0] < x1 && pts[i][1] > y0 && pts[i][1] < y1) { c.moveTo(toScreenX(pts[i][0]), toScreenY(pts[i][1])); c.lineTo(toScreenX(pts[j][0]), toScreenY(pts[j][1])); }
      }
    }
    // National Rail: one line style for every operator, drawn under the other lines. Four looks were compared (?nr=a to d); Ryan chose d (22 Nov): a red with black dashes, b black with red dashes, c red with white dashes,
    // d black with white dashes. The dashes are blocks across the whole line (not a centre stripe, which is Thameslink's look).
    const NR_LOOKS = { a: ["red", "black"], b: ["black", "red"], c: ["red", "white"], d: ["black", "white"] };
    let nrLook = "d"; try { const m = /[?&]nr=([a-d])\b/.exec(location.search); if (m) nrLook = m[1]; } catch (e) {}
    function nrPal(pa) {                                            // the chosen National Rail look, shared by the track and the stubs that run on past the edge of the map
      const [k0, k1] = NR_LOOKS[nrLook], dark = theme === "dark" && !pa, LK = look();
      const col = k => k === "black" ? (dark ? "#0B0B0B" : "#141414") : k === "white" ? (pa && LK.casing ? LK.casing : "#FFFFFF") : (LK ? LK.lineColour("national-rail") : LINE_COL["national-rail"]);
      return { k0, k1, dark, LK, col };
    }
    function drawNR(c, L, stripe, bx, lw, pa) {
      const { k0, k1, dark, LK, col } = nrPal(pa);
      const alpha = LK && LK.lineAlpha || 1; c.lineCap = "round";
      if (LK && LK.lineGlow) { c.globalAlpha = 0.17; c.strokeStyle = col("red"); c.lineWidth = lw * 2.7 + 3; c.beginPath(); traceLine(c, L, stripe, bx); c.stroke(); }
      if (dark && (k0 === "black" || k1 === "black")) { c.globalAlpha = 1; c.strokeStyle = "#69737C"; c.lineWidth = lw + 2; c.beginPath(); traceLine(c, L, stripe, bx); c.stroke(); }      // a grey edge so black shows on a dark map
      c.globalAlpha = alpha; c.strokeStyle = col(k0); c.lineWidth = lw; c.beginPath(); traceLine(c, L, stripe, bx); c.stroke();
      const d = lw * 1.9; c.strokeStyle = col(k1); c.lineCap = "butt"; c.setLineDash([d, d]); c.beginPath(); traceLine(c, L, stripe, bx); c.stroke(); c.setLineDash([]); c.lineCap = "round"; c.globalAlpha = 1;
    }
    function lineBox() { const s = view.s, pad = 60 / s; return [view.cx - W / 2 / s - pad, view.cy - H / 2 / s - pad, view.cx + W / 2 / s + pad, view.cy + H / 2 / s + pad]; }
    function drawLines() {
      if (!RG || !anyLines()) return;
      const c = ctx2, s = view.s, lw = lineW(), stripe = stripeOf(lw), bx = lineBox(), pa = art();
      c.save(); clipKeep(c); try {
      c.lineCap = "round"; c.lineJoin = "round";
      if (pa && look().casing) {                   // all the casings first, so side-by-side stripes keep their colours
        c.strokeStyle = look().casing; c.lineWidth = casingW(lw); c.beginPath();
        for (const lid of RG.ids) if (!/^rb/.test(lid) && lineOn(lid)) traceLine(c, RG.d.lines[lid], stripe, bx);
        c.stroke();
      }
      for (const lid of RG.ids) {
        if (!lineOn(lid)) continue;
        const L = RG.d.lines[lid];
        if (lid === "national-rail") { drawNR(c, L, stripe, bx, lw, pa); continue; }
        for (const pass of (theme === "dark" && !pa && lid === "northern") ? [0, 1] : [1]) {
          const boat = /^rb/.test(lid);
          if (look() && look().lineGlow && !boat) { c.globalAlpha = 0.17; c.strokeStyle = lineColour(lid); c.lineWidth = lw * 2.7 + 3; c.beginPath(); traceLine(c, L, stripe, bx); c.stroke(); }      // a soft glow in the line's own colour
          c.globalAlpha = look() && look().lineAlpha || 1; c.strokeStyle = pass === 0 ? "#69737C" : lineColour(lid); c.lineWidth = pass === 0 ? lw + 2 : boat ? Math.max(1.4, lw * 0.5) : lw; c.setLineDash(boat ? [6, 5] : []); c.beginPath();
          traceLine(c, L, stripe, bx);
          c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
          if (lid === "thameslink" && lw >= 3.2) {                  // v4.23: Thameslink is drawn as on the Tube map: a white dash down the middle of the line
            c.globalAlpha = look() && look().lineAlpha || 1; c.strokeStyle = pa && look().casing ? look().casing : "#FFFFFF"; c.lineWidth = Math.max(1, lw * 0.34);
            c.setLineDash([lw * 2.4, lw * 1.7]); c.lineCap = "butt"; c.beginPath(); traceLine(c, L, stripe, bx); c.stroke(); c.setLineDash([]); c.lineCap = "round"; c.globalAlpha = 1;
          }
        }
      }
      } finally { c.restore(); }
    }
    // "Cut roads at lines": the road tiles are drawn onto their own canvas and erased along every drawn line (not the boats, which pass under the bridges),
    // so the lines sit clear of the roads like an overpass. Only redrawn with the map (pan, zoom, style, switches), never per train frame.
    function cutRoads(c = ctxR, m = [dpr, 0, 0, dpr, 0, 0], gap = CUT_GAP) {         
      if (!RG || !anyLines()) return;
      const lw = lineW(), stripe = stripeOf(lw), bx = lineBox(), pa = art();
      c.save(); c.setTransform(...m); c.globalCompositeOperation = "destination-out"; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = "#000";
      c.lineWidth = (pa ? casingW(lw) : lw) + 2 * gap; c.beginPath();
      for (const lid of RG.ids) if (!/^rb/.test(lid) && lineOn(lid) && !(theme === "dark" && !pa && lid === "northern")) traceLine(c, RG.d.lines[lid], stripe, bx);
      c.stroke();
      if (theme === "dark" && !pa && RG.d.lines.northern && show.tube) { c.lineWidth = lw + 2 + 2 * CUT_GAP; c.beginPath(); traceLine(c, RG.d.lines.northern, stripe, bx); c.stroke(); }
      c.restore();
    }
    /* ---------- Live trains (v3.65): fullmap-live.js does the feed and the motion; this draws them on their own canvas so the map is not redrawn every frame ---------- */
    function apiUrl(path) {
      let key = ""; try { key = localStorage.getItem("tfl-app-key") || ""; } catch (e) {}
      return "https://api.tfl.gov.uk" + path + (key ? (path.includes("?") ? "&" : "?") + "app_key=" + encodeURIComponent(key) : "");
    }
    const viewRect = () => ({ x0: view.cx - W / 2 / view.s, x1: view.cx + W / 2 / view.s, y0: view.cy - H / 2 / view.s, y1: view.cy + H / 2 / view.s });
    function liveSync() {
      if (!LIVE) return;
      LIVE.setView(viewRect(), W / view.s);
      if (LIVE.live && !liveRunning) { liveRunning = true; scope.frame(liveFrame); }
      if (!LIVE.live) { ctxL.setTransform(1, 0, 0, 1, 0, 0); ctxL.clearRect(0, 0, liveCanvas.width, liveCanvas.height); }
    }
    function liveFrame(now) {
      if (!LIVE || !LIVE.live) { liveRunning = false; ctxL.setTransform(1, 0, 0, 1, 0, 0); ctxL.clearRect(0, 0, liveCanvas.width, liveCanvas.height); return; }
      if (now - liveLast >= 30) {
        liveLast = now;
        ctxL.setTransform(1, 0, 0, 1, 0, 0); ctxL.clearRect(0, 0, liveCanvas.width, liveCanvas.height); ctxL.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctxL.save(); clipKeep(ctxL); LIVE.draw(ctxL, toScreenX, toScreenY, viewRect(), view.s, Date.now(), cols ? cols.bg : "#F1F2EF", look() ? look().trainOutline : theme === "dark" ? "#E6EAED" : "#FFFFFF", look() ? look().trainFont : cols ? cols.sans : "Outfit", look() ? look().glow : null, look() ? look().train : null); ctxL.restore();
      }
      scope.frame(liveFrame);
    }
    function livePanel() {
      if (!LIVE) return;
      const S = LIVE.state, live = LIVE.live, n = LIVE.count(viewRect());
      statMode.textContent = live ? "Live" : "Static";
      statStations.textContent = LIVE.blur ? "–" : n;
      if (S.err) { upEl.dataset.error = ""; upEl.textContent = S.err; }
      else if (S.ok) { delete upEl.dataset.error; const a = Math.round((Date.now() - S.ok) / 1000); upEl.textContent = a < 5 ? "Updated just now" : `Updated ${a} seconds ago`; }
      else { delete upEl.dataset.error; upEl.textContent = "Connecting to TfL…"; }
      pill.textContent = S.err ? "Live data trouble" : S.ok ? "Live" : "Connecting"; pill.dataset.level = S.err ? "minor" : S.ok ? "good" : "unknown"; reasonEl.hidden = true;
      $("pop-note").textContent = LIVE.blur ? "Live data is flowing for the whole map. Zoom in a little further to see individual trains." : `${n} train${n === 1 ? "" : "s"} on screen, ${LIVE.lines} line${LIVE.lines === 1 ? "" : "s"} asked for. Tap a train for its next stop.`;
    }
    scope.every(livePanel, 1000); scope.every(clockTick, 1000); clockTick(); scope.every(cardTick, 60000);
    if (ctx.debug) window.__fmLive = { get live() { return LIVE; } };
    // v4.07: the in-site recorder (recorder.js) reads the Full Map from here. It records this page itself, not a hidden copy, so the view and every
    // train icon are exactly what is on screen. capture() is a small picture of the map for a mark (null where the browser forbids it, e.g. from a file).
    let lastTap = null, lastDrawAt = 0;
    window.__ucLive = {
      kind: "fullmap", id: "fullmap",
      age: () => scope.dead ? 1e9 : performance.now() - Math.max(lastDrawAt, liveLast),
      get fields() { return LIVE ? LIVE.REC_FIELDS : []; },
      view: () => ({ cx: Math.round(view.cx), cy: Math.round(view.cy), s: Math.round(view.s * 1e5) / 1e5, w: W, h: H, km: Math.round(W / view.s / 100) / 10, style, theme, labels: show.train, blur: !!(LIVE && LIVE.blur) }),
      sample() {
        if (scope.dead) return null;
        return { view: this.view(), trains: LIVE && LIVE.live ? LIVE.recRows(toScreenX, toScreenY, viewRect(), view.s, Date.now()) : [] };
      },
      lastTap: () => lastTap && Date.now() - lastTap.t < 60000 ? lastTap : null,
      capture(maxW) {
        try {
          const k = Math.min(1, (maxW || 1000) / canvas.width), cv = document.createElement("canvas"); cv.width = Math.round(canvas.width * k); cv.height = Math.round(canvas.height * k);
          const g = cv.getContext("2d"); g.drawImage(canvas, 0, 0, cv.width, cv.height); g.drawImage(liveCanvas, 0, 0, cv.width, cv.height);
          return cv.toDataURL("image/jpeg", 0.72);
        } catch (e) { return null; }
      }
    };
    scope.later && scope.later(() => { if (window.__ucLive && window.__ucLive.kind === "fullmap") window.__ucLive = null; });

    /* ---------- Map style (v3.71): swaps the tile set and the drawing colours in place, keeping the view ---------- */
    function setStyle(id) {
      if (!STYLES.some(t => t.id === id)) return;
      style = id; try { localStorage.setItem(LS_STYLE, id); } catch (e) {}
      if (window.UndercurrentPerf) window.UndercurrentPerf.restart("style");   // v4.24: the performance window starts again after a style switch
      merged.clear();                                                 // the merged road tiles belong to the old style
      cols = null; prepStyle(); dirty();
    }
    function prepStyle() {                     // an Artistic style needs its fonts and the park and water names
      if (!art()) return;
      if (document.fonts && document.fonts.load) Promise.all(look().fonts.map(f => document.fonts.load(f))).then(() => { if (!scope.dead) { cols = null; dirty(); } }, () => {});
      if (!LB && !lbLoading) { lbLoading = true; loadJS("geo/labels.js", "UC_LABELS", d => { LB = d; dirty(); }, () => { lbLoading = false; }); }
    }
    // Review mode (?review): design comments pinned to the map. The module is fullmap-review.js, loaded only with ?review (index.html), so the live file stays lean.
    if (window.UndercurrentReview) window.UndercurrentReview.attach({
      box, scope, version: ctx.VERSION, toScreenX, toScreenY, setStyle, centreOn, isDark, lineWidth: () => lineW(), lineCols: () => LINE_COL, lineNames: () => LINE_NAMES,
      view: () => ({ cx: view.cx, cy: view.cy, s: view.s, W, H }), scale: () => view.s,
      screenToWorld: (px, py) => [view.cx + (px - W / 2) / view.s, view.cy - (py - H / 2) / view.s],
      styleInfo: () => { const t = STYLES.find(q => q.id === style) || STYLES[0]; return { id: t.id, name: t.name }; },
      nearest: (px, py) => { let best = null, bd = 28; for (const st of stations) { const d = Math.hypot(toScreenX(st.x) - px, toScreenY(st.y) - py); if (d < bd) { bd = d; best = st.name; } } if (TK) { const r = trackRef(px, py); if (r) return best ? best + ", " + r : r; } return best; },
      layers: () => { const o = []; for (const k of ["fare", "cc", "ulez", "boroughs"]) if (on[k]) o.push(k === "cc" ? "Congestion Charge" : k === "fare" ? "Fare zones" : k === "ulez" ? "ULEZ" : "Boroughs"); if (show.cut) o.push("Roads cut at lines"); for (const k of GROUPS) if (!show[k]) o.push(k + " off"); if (!show.labels) o.push("names off"); if (!show.icons) o.push("icons off"); if (TK) o.push("track graph"); return o.join(", "); }
    });
    if (ctx.debug) window.__fm = { get style() { return style; }, get cut() { return show.cut; }, setStyle, setCut(v) { show.cut = !!v; dirty(); }, get view() { return view; }, redraw() { draw(); }, get labels() { return Object.assign({}, labelStats); }, get pills() { return { alpha: pillAlpha(performance.now()), to: pillTo, idleMs: performance.now() - lastAct }; }, poke: () => poke(), setIdle(ms) { lastAct = performance.now() - ms; }, clockTick, drawMs(n) { const t0 = performance.now(); for (let i = 0; i < n; i++) draw(); return (performance.now() - t0) / n; }, get roadsLook() { return look() && look().roads; }, get rail() { return RG; }, get track() { return TK; }, trackLaneAt, linePts(lid) { const st = stripeOf(lineW()), L = RG && RG.d.lines[lid]; return L ? L.segments.map(sg => segScreen(sg, lid, st)) : []; }, get stationList() { return stations; }, get lineCols() { return RG ? Object.fromEntries(RG.ids.map(id => [id, lineColour(id)])) : null; }, get clockText() { return nclockT.textContent; }, cardTick() { cardKey = ""; cardTick(); }, get card() { return { text: vcardT.textContent, sky: vcard.dataset.sky || "" }; } };

    /* ---------- Layers pop-up (left panel button) ---------- */
    function setupLayers() {
      const scrim = $("sheet-scrim"), btnBox = document.querySelector(".panel-btns");
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "menu-btn pbtn fm-layers-btn"; btn.setAttribute("aria-haspopup", "dialog");
      btn.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/></svg>Layers';
      const row = document.createElement("div"); row.className = "pbtn-row fm-row"; row.append(btn); btnBox.insertBefore(row, $("menu-open").nextSibling);   // v4.09: Layers and Search side by side
      const sw = (attr, k, label, col) => `<button type="button" class="fm-sw" role="switch" aria-checked="false" data-${attr}="${k}">${col ? `<i style="--c:${col}"></i>` : "<i></i>"}<span><b>${label}</b></span><em aria-hidden="true"></em></button>`;
      const sheet = document.createElement("section"); sheet.className = "sheet fm-sheet"; sheet.hidden = true; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-labelledby", "sheet-map-h");
      sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-map-h">Layers</h2><button type="button" class="sheet-x" data-close aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="sheet-body"><p class="sub-label">Map style</p><div class="seg fm-cat" role="radiogroup" aria-label="Map category">${CATS.map(c => `<input type="radio" name="fm-cat" id="fm-cat-${c.id}" value="${c.id}"><label for="fm-cat-${c.id}">${c.name}</label>`).join("")}</div>
        <div class="fm-styles" role="radiogroup" aria-label="Map style"></div>
        <p class="sub-label">Zones and boundaries</p><div class="fm-sws">${sw("f", "fare", "Fare zones", "#4E6576")}${sw("f", "cc", "Congestion Charge", "#D52B1E")}${sw("f", "ulez", "ULEZ zone", "#1E9E5A")}${sw("f", "boroughs", "Boroughs", "#97AEBC")}</div>
        <p class="sub-label">Icons</p><div class="fm-sws">${sw("s", "icons", "All icons")}</div>
        <div class="fm-chips">${TYPES.map(([k, n]) => `<button type="button" class="fm-chip" aria-pressed="true" data-t="${k}"><svg width="20" height="20" viewBox="0 0 24 24" fill="${k === "airport" ? "currentColor" : "none"}" stroke="${k === "airport" ? "none" : "currentColor"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${k === "airport" ? PLANE : GLYPH[k]}"/></svg>${n}</button>`).join("")}</div>
        <p class="sub-label">Lines</p><div class="fm-sws">${sw("s", "tube", "Underground", "#E32017")}${sw("s", "overground", "Overground, DLR and Trams", "#EE7C0E")}${sw("s", "hybrid", "Hybrid Rail (Elizabeth and Thameslink)", "#6950A1")}${sw("s", "national", "National Rail", "#D4202A")}${sw("s", "boats", "River boats", "#0098D4")}${sw("s", "cable", "Cable car", "#E21836")}</div>
        <p class="sub-label">Names and roads</p><div class="fm-sws">${sw("s", "labels", "Station names")}${sw("s", "cut", "Cut roads at lines")}</div>
        <p class="sub-label">Train labels</p><div class="seg seg3" role="radiogroup" aria-label="Train labels"><input type="radio" name="fm-tl" id="fm-tl-dest" value="dest"><label for="fm-tl-dest">Destination</label><input type="radio" name="fm-tl" id="fm-tl-vid" value="vid"><label for="fm-tl-vid">Vehicle ID</label><input type="radio" name="fm-tl" id="fm-tl-off" value="off"><label for="fm-tl-off">Off</label></div></div>`;
      document.body.appendChild(sheet);
      let isOpen = false;
      const paint = () => {
        sheet.querySelectorAll("[data-f]").forEach(b => b.setAttribute("aria-checked", String(on[b.dataset.f])));
        sheet.querySelectorAll("[data-s]").forEach(b => b.setAttribute("aria-checked", String(show[b.dataset.s])));
        sheet.querySelectorAll('input[name="fm-tl"]').forEach(r => { r.checked = r.value === show.train; });
        const cat = (STYLES.find(t => t.id === style) || STYLES[0]).cat;
        sheet.querySelectorAll('input[name="fm-cat"]').forEach(r => { r.checked = r.value === cat; });
        sheet.querySelector(".fm-styles").innerHTML = STYLES.filter(t => t.cat === cat).map(t => `<label class="fm-style-opt"><input type="radio" name="fm-style" value="${t.id}"${t.id === style ? " checked" : ""}><span>${t.name}</span></label>`).join("")
        if (cat === "artistic" && window.UndercurrentPerf && window.UndercurrentPerf.slow()) sheet.querySelector(".fm-styles").insertAdjacentHTML("beforeend", '<p class="fm-slow">May run slowly on this device.</p>');   // v4.24: a note only, nothing is hidden or blocked
        sheet.querySelectorAll("[data-t]").forEach(b => { b.setAttribute("aria-pressed", String(show.types[b.dataset.t])); b.disabled = !show.icons; });
      };
      const open = () => { if (isOpen) return; isOpen = true; paint(); scrim.hidden = false; sheet.hidden = false; void sheet.offsetWidth; scrim.classList.add("in"); sheet.classList.add("in"); sheet.querySelector(".sheet-x").focus({ preventScroll: true }); };
      const close = () => {
        if (!isOpen) return; isOpen = false; sheet.classList.remove("in"); scrim.classList.remove("in");
        scope.after(() => { if (!isOpen) { sheet.hidden = true; scrim.hidden = true; } }, reduceMotion ? 0 : 220); btn.focus({ preventScroll: true });
      };
      scope.on(window, "uc-perf", () => { if (isOpen) paint(); });   // v4.24: the device got Strained or recovered while the pop-up was open
      scope.on(btn, "click", open); scope.on(sheet.querySelector("[data-close]"), "click", close); scope.on(scrim, "click", close);
      scope.on(document, "keydown", e => { if (isOpen && e.key === "Escape") close(); });
      scope.on(sheet, "change", e => { const r = e.target; if (r && r.name === "fm-style") { setStyle(r.value); paint(); return; }
        if (r && r.name === "fm-cat") { const cur = STYLES.find(t => t.id === style); if (!cur || cur.cat !== r.value) setStyle(STYLES.find(t => t.cat === r.value).id); paint(); return; } if (r && r.name === "fm-tl") { show.train = r.value; if (LIVE) LIVE.setLabels(show.train); try { const p = document.getElementById(r.value === "vid" ? "lbl-num" : "lbl-dest"); if (p && r.value !== "off") p.checked = true; } catch (x) {} dirty(); } });
      scope.on(sheet, "click", e => {
        const b = e.target.closest("button"); if (!b || b.disabled) return;
        if (b.dataset.f) { const k = b.dataset.f; on[k] = !on[k]; if (on[k] && !F && !fLoading) { fLoading = true; loadJS("geo/filters.js", "UC_FILTERS", d => { F = prepFilters(d); dirty(); }, () => { fLoading = false; }); } }
        else if (b.dataset.s) { show[b.dataset.s] = !show[b.dataset.s]; if (b.dataset.s === "cut") { try { localStorage.setItem(LS_CUT, show.cut ? "1" : "0"); } catch (x) {} } else if (GROUPS.includes(b.dataset.s)) { if (b.dataset.s === "national") ensureNR(); try { localStorage.setItem(LS_RAIL, JSON.stringify(Object.fromEntries(GROUPS.map(k => [k, show[k]])))); } catch (x) {} livePanel(); } }
        else if (b.dataset.t) show.types[b.dataset.t] = !show.types[b.dataset.t];
        else return;
        paint(); dirty();
      });
      scope.later(() => { row.remove(); sheet.remove(); if (isOpen) { scrim.classList.remove("in"); scrim.hidden = true; } });
      setupSearch(row, scrim);
    }

    /* ---------- Search pop-up (v4.09): stations, landmarks and airports, and live trains by vehicle number; picking one glides the map to it ---------- */
    function setupSearch(row, scrim) {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "menu-btn pbtn fm-search-btn"; btn.setAttribute("aria-haspopup", "dialog");
      btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg>Search';
      row.append(btn);
      const sheet = document.createElement("section"); sheet.className = "sheet fm-sheet fm-find"; sheet.hidden = true; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-labelledby", "sheet-find-h");
      sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-find-h">Search</h2><button type="button" class="sheet-x" data-close aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="sheet-body"><input class="stn-search fm-find-q" type="search" placeholder="Station, place or train number" aria-label="Search the map" autocomplete="off" autocapitalize="off" spellcheck="false">
        <div class="fm-find-res" role="list" aria-live="polite"></div></div>`;
      document.body.appendChild(sheet);
      const q = sheet.querySelector(".fm-find-q"), res = sheet.querySelector(".fm-find-res");
      const norm = t => (t || "").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
      const score = (name, nq) => { const n = norm(name); if (n.startsWith(nq)) return 0; if ((" " + n).includes(" " + nq)) return 1; if (n.includes(nq)) return 2; return n.replace(/ /g, "").includes(nq.replace(/ /g, "")) ? 3 : -1; };
      const TYPE_NAME = { bridge: "Bridge", worship: "Place of worship", palace: "Palace or castle", monument: "Monument", tower: "Tower", museum: "Museum", theatre: "Theatre or hall", civic: "Civic building", stadium: "Stadium", attraction: "Attraction" };
      const MODE_NAME = { "national-rail": "National Rail", "river-bus": "Pier", "cable-car": "Cable car", tram: "Tram", dlr: "DLR", overground: "Overground", "elizabeth-line": "Elizabeth line", tube: "Tube" };
      const lineName = l => LINE_NAMES[l] || (/^rb/.test(l) ? "River bus" : /cable/.test(l) ? "Cable car" : l);
      const stnSub = st => { const ls = [...new Set(st.lines.map(lineName))]; return ls.length ? (ls.length > 3 ? ls.slice(0, 3).join(", ") + ` and ${ls.length - 3} more` : ls.join(", ")) : st.modes.map(m => MODE_NAME[m] || m).join(", ") || "Station"; };
      let items = [];
      const find = text => {
        const nq = norm(text); if (!nq) return [];
        const out = [], seen = [];
        const st = [];
        for (const s of stations) { const k = score(s.name, nq); if (k < 0) continue;
          const same = st.find(o => o.head === s.name && Math.hypot(o.x - s.x, o.y - s.y) < 400);     // one row for a station listed once per mode (Canary Wharf), with all its lines
          if (same) { same.s = { lines: same.s.lines.concat(s.lines), modes: same.s.modes.concat(s.modes) }; same.r = Math.max(same.r, s.rank); continue; }
          st.push({ k, r: s.rank, kind: "Stations", head: s.name, s: { lines: s.lines, modes: s.modes }, x: s.x, y: s.y }); }
        st.forEach(o => { o.sub = stnSub(o.s); }); st.sort((a, b) => a.k - b.k || b.r - a.r); out.push(...st.slice(0, 8));
        const pl = [];
        if (LM) { for (const l of LM.landmarks) { const k = score(l.n, nq); if (k >= 0) pl.push({ k, r: -l.t, kind: "Places", head: l.n, sub: TYPE_NAME[l.c] || "", x: l.x, y: l.y }); }
          for (const a of LM.airports.concat(LM.edge)) { const k = score(a.n, nq), far = !LM.airports.includes(a); if (k >= 0) pl.push({ k, r: 0, kind: "Places", head: a.n, sub: far ? "Airport, beyond the map" : "Airport", x: a.x, y: a.y, far }); } }
        pl.sort((a, b) => a.k - b.k || b.r - a.r); out.push(...pl.slice(0, 6));
        const digits = (nq.match(/\d+/) || [""])[0];
        if (digits && LIVE && LIVE.live) {                  // a train by its vehicle number (the map shows the last three digits), with a line name to narrow it down
          const words = nq.replace(/\d+/g, " ").trim(), tr = [];
          for (const t of LIVE.list(Date.now())) {
            const short = t.vid.slice(-3), ln = lineName(t.line);
            if (!(t.vid === digits || short === digits || t.vid.includes(digits))) continue;
            if (words && score(ln + " line " + t.dest, words) < 0) continue;
            tr.push({ k: t.vid === digits || short === digits ? 0 : 1, kind: "Trains", head: `${ln} ${short}`, sub: t.dest ? `to ${t.dest}` : "", key: t.key });
          }
          tr.sort((a, b) => a.k - b.k || a.head.localeCompare(b.head)); out.push(...tr.slice(0, 8));
        }
        return out;
      };
      const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
      const paint = () => {
        items = find(q.value);
        if (!q.value.trim()) { res.innerHTML = `<p class="fm-find-note">Type a station or place name, or a train's number (as shown with Vehicle ID labels), such as 202 or Circle 202.</p>`; return; }
        if (!items.length) { res.innerHTML = `<p class="fm-find-note">${/\d/.test(q.value) && !(LIVE && LIVE.live) ? "No live trains yet. Trains can be found once live data arrives." : "Nothing found."}</p>`; return; }
        let h = "", last = "";
        items.forEach((it, i) => { if (it.kind !== last) { h += `<p class="sub-label">${it.kind}</p>`; last = it.kind; } h += `<button type="button" class="fm-find-it" role="listitem" data-i="${i}"><b>${esc(it.head)}</b><span>${esc(it.sub)}</span></button>`; });
        res.innerHTML = h;
      };
      const ZOOM_TO = 0.25;                             // picking from a wide view zooms in to about a 4 km wide view so the place can be seen
      const go = it => {
        close(true); tipEl.hidden = true;
        const br = box.getBoundingClientRect(); if (br.top < 0 || br.bottom > innerHeight) box.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });   // on a phone the panel is under the map: bring the map back into view
        if (it.key) { const t = LIVE && LIVE.info(it.key, toScreenX, toScreenY, Date.now()); if (!t) return; lastTap = { t: Date.now(), key: t.key, line: t.line, dest: t.dest || null };
          const s1 = Math.max(view.s, ZOOM_TO); centreOn(view.cx + (t.x - W / 2) / view.s, view.cy - (t.y - H / 2) / view.s, s1); trainTip(t); return; }
        if (it.far) { centreOn(it.x, it.y); return; }          // an airport past the map's edge: go as far towards it as the map allows (its arrow pill shows the way), as tapping the pill does
        centreOn(it.x, it.y, Math.max(view.s, ZOOM_TO)); showTip(it.head, it.sub, W / 2, H / 2);
      };
      let isOpen = false;
      const open = () => { if (isOpen) return; isOpen = true; paint(); scrim.hidden = false; sheet.hidden = false; void sheet.offsetWidth; scrim.classList.add("in"); sheet.classList.add("in"); q.focus({ preventScroll: true }); q.select(); };
      const close = picked => {
        if (!isOpen) return; isOpen = false; sheet.classList.remove("in"); scrim.classList.remove("in");
        scope.after(() => { if (!isOpen) { sheet.hidden = true; scrim.hidden = true; } }, reduceMotion ? 0 : 220); if (picked !== true) btn.focus({ preventScroll: true });
      };
      scope.on(btn, "click", open); scope.on(sheet.querySelector("[data-close]"), "click", () => close()); scope.on(scrim, "click", () => close());
      scope.on(document, "keydown", e => { if (isOpen && e.key === "Escape") close(); });
      scope.on(q, "input", paint);
      scope.on(sheet, "keydown", e => {               // Enter takes the first result; the arrow keys move between results
        const list = [...res.querySelectorAll(".fm-find-it")], at = list.indexOf(document.activeElement);
        if (e.key === "Enter" && e.target === q) { e.preventDefault(); if (items[0]) go(items[0]); }
        else if (e.key === "ArrowDown" && list.length) { e.preventDefault(); list[Math.min(list.length - 1, at + 1)].focus(); }
        else if (e.key === "ArrowUp" && list.length) { e.preventDefault(); if (at <= 0) q.focus(); else list[at - 1].focus(); }
      });
      scope.on(res, "click", e => { const b = e.target.closest(".fm-find-it"); if (b) go(items[+b.dataset.i]); });
      scope.later(() => { sheet.remove(); if (isOpen) { scrim.classList.remove("in"); scrim.hidden = true; } });
    }

    /* ---------- Shared Artistic roads (v3.81): four white tier masks tinted per style; Parchment gets its ink casing by stamping the mask slightly offset, Night its glow the same way ---------- */
    const clampN = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
    const GEO_W = { 4: [7, .55, 3.2], 3: [10, .8, 4.5], 2: [14, 1, 6], 1: [20, 1.3, 8] };      // the Geographic widths the Artistic road tiles were thinned from (the same maths as tools/geo/render/render.js posterRoad)
    const geoW = (t, s) => clampN(GEO_W[t][0] * s, GEO_W[t][1], GEO_W[t][2]), tot = g => g + (g >= 2.2 ? 1.4 : 0), gg = (t, s) => 0.7 * tot(geoW(t, s));
    function tierW(t, s) {
      const v = Math.min(1.1, s * 1.25), cap = 0.6 * clampN(24 * v, 2, 6.5) * s / v;
      const w2 = Math.min(cap * 0.78, gg(2, s)), w3 = Math.min(cap * 0.58, gg(3, s), w2 * 0.85), w4 = Math.min(cap * 0.42, gg(4, s), w3 * 0.85);
      return Math.max(0.35, [0, cap, w2, w3, w4][t]);
    }
    const OFF8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]];
    // Per style, the four tier tiles of each map tile are tinted and merged ONCE into a single road tile (glow, ink casing and fills in the right order) and that is kept; per frame the
    // roads are then one layer of plain tile drawing, as in Geographic. At most MERGES_PER_FRAME tiles are built in a frame, so panning onto new ground never stalls.
    const merged = new Map(), MERGES_PER_FRAME = 3, MERGED_MAX = 260; let mergeBudget = 0, mergePending = false;
    function buildMerged(lv, ents) {
      const R = look().roads, sT = meta.scales[lv], n = ents[0].img.naturalWidth || 512;
      const cv = document.createElement("canvas"); cv.width = cv.height = n; const x = cv.getContext("2d");
      const tmp = document.createElement("canvas"); tmp.width = tmp.height = n; const y = tmp.getContext("2d");
      const byT = {}; for (const e of ents) byT[+e.layer[1]] = e.img;
      const layer = (t, kind, col, r) => {                          // tint tier t (stamped r px each way for casings and glows) and lay it on the merged tile
        const img = byT[t]; if (!img) return; y.globalCompositeOperation = "source-over"; y.clearRect(0, 0, n, n);
        if (r) for (const [dx, dy] of OFF8) y.drawImage(img, dx * r, dy * r);
        y.drawImage(img, 0, 0); y.globalCompositeOperation = "source-in"; y.fillStyle = col; y.fillRect(0, 0, n, n); x.drawImage(tmp, 0, 0);
      };
      const casing = t => R.casing && tierW(t, sT) >= 2;
      if (R.glow) for (const t of [2, 1]) if (R.glow[t]) layer(t, "glow", R.glow[t], Math.max(1.6, tierW(t, sT) * 1.3));        // a very faint glow in the road's own tint
      if (R.casing) for (const t of [4, 3, 2, 1]) if (casing(t)) layer(t, "casing", typeof R.casing === "string" ? R.casing : R.casing[t], R.casingR || 0.6);   // casings first, so crossing roads join cleanly (v4.11: a colour per tier)
      for (const t of [4, 3, 2, 1]) layer(t, "fill", R.casing && !casing(t) && R.hair ? R.hair[t <= 2 ? 0 : 1] : R.col[t], 0);
      return cv;
    }
    function mergedTile(lv, i, j) {
      const key = style + "/" + lv + "/" + i + "/" + j, hit = merged.get(key); if (hit) { hit.used = frameNo; return hit.cv; }
      const ents = [];
      for (const layer of TIERS) { if (!exists(layer, lv, i, j)) continue; const e = cache.get(keyOf(layer, lv, i, j)); if (!e || e.state === "missing") continue; if (e.state !== "ok") return null; e.used = frameNo; ents.push(e); }
      if (!ents.length) return null;
      if (mergeBudget <= 0) { mergePending = true; return null; }
      mergeBudget--; const cv = buildMerged(lv, ents); merged.set(key, { cv, used: frameNo });
      if (merged.size > MERGED_MAX) { const old = [...merged.entries()].sort((a, b) => a[1].used - b[1].used).slice(0, merged.size - MERGED_MAX + 40); for (const [k] of old) merged.delete(k); }
      return cv;
    }

    function shadowText(c, t, x, y) { c.fillText(t, x, y); }

    /* ---------- Drawing (only when something changed) ---------- */
    let pending = 0, anim = null, isDirty = true;
    function dirty() { isDirty = true; if (!pending) pending = scope.frame(tick, true); }
    function tick(now) {
      pending = 0;
      if (anim) {
        const u = reduceMotion ? 1 : Math.min(1, (now - anim.t0) / anim.ms), e = 1 - Math.pow(1 - u, 3);
        view.s = anim.s0 * Math.pow(anim.s1 / anim.s0, e);
        const k = anim.keep;                                   // the map point under `keep` stays under it while zooming
        if (k) { view.cx = k.mx - (k.px - W / 2) / view.s; view.cy = k.my + (k.py - H / 2) / view.s; }
        else { view.cx = anim.x0 + (anim.x1 - anim.x0) * e; view.cy = anim.y0 + (anim.y1 - anim.y0) * e; }
        clampView();
        if (u >= 1) anim = null; else isDirty = true;
      }
      if (pillMoving(now)) isDirty = true;                      // an airport pill is fading in or out
      if (isDirty) { isDirty = false; draw(); }
      if (anim || isDirty || pillMoving(now)) pending = scope.frame(tick, true);
    }
    // any touch, mouse, wheel or key counts as activity: it brings the airport pills back, and they fade again after PILL_IDLE of quiet
    const poke = () => { lastAct = performance.now(); if (pillGo(1, PILL_IN)) dirty(); };
    for (const ev of ["pointerdown", "pointermove", "wheel", "keydown"]) scope.on(window, ev, poke, { passive: true });
    scope.every(() => { if (pillTo === 1 && performance.now() - lastAct >= PILL_IDLE && pillGo(0, PILL_OUT)) dirty(); }, 500);
    function draw() {
      if (!meta) return;
      frameNo++; lastDrawAt = performance.now();
      const t = isDark() ? "dark" : "light", st = STYLES.find(q => q.id === style) || STYLES[0], ns = st[t];
      if (t !== theme || ns !== set || !cols) { theme = t; set = ns; readColours(); for (const k in LOOKS) { box.classList.toggle("fm-" + k, style === k); root.classList.toggle("fm-style-" + k, style === k); } box.classList.toggle("fm-art", art()); cardTick(); }
      const c = ctx2, z = levelFor(), M = meta.tile / meta.scales[z], ox = meta.origin[0], oy = meta.origin[1];
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = cols.bg; c.fillRect(0, 0, canvas.width, canvas.height);
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
      if ("letterSpacing" in c) c.letterSpacing = (cols.ls || 0) + "px";           // wide-spaced capitals in the Poster
      const x0 = view.cx - W / 2 / view.s, x1 = view.cx + W / 2 / view.s, y0 = view.cy - H / 2 / view.s, y1 = view.cy + H / 2 / view.s;
      // two layers per style: the base, then the roads on top (on their own canvas when they are cut at the lines)
      const cut = show.cut && anyLines() && !!RG;
      // finer tiles that are not here yet fall back to the coarser ones already loaded
      let missing = false;
      const want = [];
      const span = lv => { const m = meta.tile / meta.scales[lv]; return [Math.floor((x0 - ox) / m), Math.floor((x1 - ox) / m), Math.floor((oy - y1) / m), Math.floor((oy - y0) / m), m]; };
      { const [i0, i1, j0, j1] = span(z);
        for (const layer of ["base", ...roadLayers()]) for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { if (!exists(layer, z, i, j)) continue; if (isTier(layer) && merged.has(style + "/" + z + "/" + i + "/" + j)) continue; const e = request(layer, z, i, j); if (e.state === "queued" || e.state === "loading") missing = true; if (e.state === "queued") want.push([e, Math.hypot((ox + (i + .5) * M) - view.cx, (oy - (j + .5) * M) - view.cy) + (layer === "roads" ? 1 : 0)]); } }
      want.sort((a, b) => a[1] - b[1]); wanted = want.map(a => a[0]);
      // v4.06: a coarser tile now stands in only where the finer one has not arrived yet. It used to be drawn across the whole view whenever any tile was still loading, so enlarged,
      // fat and blurry roads showed round the sharp ones and vanished again once loading finished (the road "flash" when panning). Each layer is painted coarse-under-fine, clipped to the gaps.
      const present = (kind, lv, i, j) => kind === "art" ? TIERS.some(t => exists(t, lv, i, j)) : exists(kind, lv, i, j);
      const tileFor = (kind, lv, i, j) => {
        if (kind === "art") return mergedTile(lv, i, j);
        const e = cache.get(keyOf(kind, lv, i, j)); if (!e || e.state !== "ok") return null; e.used = frameNo; return e.img;
      };
      const scan = (lv, kind, within) => {          // the tiles of one level on screen: those that can be drawn now, and the screen boxes of those that cannot
        const [a0, a1, b0, b1, mm] = span(lv), got = [], holes = [];
        for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) {
          if (!present(kind, lv, i, j)) continue;
          const box = [Math.floor(toScreenX(ox + i * mm) * dpr), Math.floor(toScreenY(oy - j * mm) * dpr), Math.ceil(toScreenX(ox + (i + 1) * mm) * dpr), Math.ceil(toScreenY(oy - (j + 1) * mm) * dpr)];
          if (within && !within.some(h => box[0] < h[2] && box[2] > h[0] && box[1] < h[3] && box[3] > h[1])) continue;      // not under a gap of the finer level: not needed
          const img = tileFor(kind, lv, i, j);
          if (img) got.push([img, box]); else holes.push(box);
        }
        return { got, holes };
      };
      const paintLevels = (g, kind) => {
        if (kind === "art") { mergeBudget = MERGES_PER_FRAME; mergePending = false; }
        const fine = scan(z, kind, null), l1 = fine.holes.length && z >= 1 ? scan(z - 1, kind, fine.holes) : null, l2 = l1 && l1.holes.length && z >= 2 ? scan(z - 2, kind, l1.holes) : null;
        const put = (set, clips) => {
          if (!set.got.length) return;
          g.save(); for (const cs of clips) { const path = new Path2D(); for (const r of cs) path.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); g.clip(path); }
          for (const [img, r] of set.got) g.drawImage(img, r[0], r[1], r[2] - r[0], r[3] - r[1]);
          g.restore();
        };
        if (l2) put(l2, [fine.holes, l1.holes]);
        if (l1) put(l1, [fine.holes]);
        put(fine, []);
        if (kind === "art" && mergePending) dirty();
      };
      const lvs = []; if (missing) for (let lv = Math.max(0, z - 2); lv < z; lv++) lvs.push(lv); lvs.push(z);
      if (missing) for (const lv of lvs.slice(0, -1)) { const [i0, i1, j0, j1] = span(lv); for (const layer of ["base", ...roadLayers()]) for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (exists(layer, lv, i, j) && !(isTier(layer) && merged.has(style + "/" + lv + "/" + i + "/" + j))) request(layer, lv, i, j); }
      paintLevels(c, "base");
      if (look()) {                                   // Artistic: the style's merged road tiles; on the road canvas first when they are to be cut along the lines
        if (cut) { if (roadCanvas.width !== canvas.width || roadCanvas.height !== canvas.height) { roadCanvas.width = canvas.width; roadCanvas.height = canvas.height; } ctxR.setTransform(1, 0, 0, 1, 0, 0); ctxR.clearRect(0, 0, roadCanvas.width, roadCanvas.height); ctxR.imageSmoothingEnabled = true; ctxR.imageSmoothingQuality = "high"; paintLevels(ctxR, "art"); cutRoads(); c.drawImage(roadCanvas, 0, 0); }
        else paintLevels(c, "art");
      } else {
        let g = c;
        if (cut) { if (roadCanvas.width !== canvas.width || roadCanvas.height !== canvas.height) { roadCanvas.width = canvas.width; roadCanvas.height = canvas.height; } g = ctxR; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, roadCanvas.width, roadCanvas.height); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; }
        paintLevels(g, "roads");
        if (cut) { cutRoads(); c.drawImage(roadCanvas, 0, 0); }
      }
      if (missing) for (const lv of lvs.slice(0, -1)) { const [i0, i1, j0, j1] = span(lv); const q = []; for (const layer of ["base", ...roadLayers()]) for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (exists(layer, lv, i, j)) { const e = cache.get(keyOf(layer, lv, i, j)); if (e && e.state === "queued") q.push(e); } wanted = q.concat(wanted); }
      pump(); evict();
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintOutside();
      drawFilters();
      edgeLine();
      drawLines();
      drawExitTracks();
      if (CONS) drawConnectors();
      const placed = []; tapHits = [];           // v4.09: every station icon, landmark and airport badge drawn this frame, for tap-to-centre
      const lmItems = layoutLandmarks(placed);
      if (stations.length) drawStations(dpr, placed);
      drawAreaLabels(placed);
      drawLandmarks(lmItems);
      drawExitLabels(placed);
      // panel read-outs
      const km = W / view.s / 1000;
      statW.textContent = km >= 10 ? Math.round(km) + " km" : km.toFixed(1) + " km";
      statZ.textContent = Math.round(view.s / fitScale() * 100) + "%";
      const fit = $("zoom-fit"); if (fit) fit.disabled = !user;
      liveSync();
    }

    /* ---------- Moving the view ---------- */
    function resize() {
      const r = wrapEl.getBoundingClientRect(), cs = getComputedStyle(wrapEl);
      const w = Math.max(200, Math.round(r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))), h = Math.max(160, Math.round(r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)));
      const first = !user && !anim;
      W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = liveCanvas.width = Math.round(W * dpr); canvas.height = liveCanvas.height = Math.round(H * dpr);
      if (first) { const rg = new URLSearchParams(location.search).get("region"); if (rg && REGION_AT[rg]) gotoRegion(rg, true); else resetView(true); } else { clampView(); dirty(); }
    }
    function resetView(instant) {
      user = false;
      let s = fitScale() * 0.97; const x = (BOUNDS.x0 + BOUNDS.x1) / 2, y = (BOUNDS.y0 + BOUNDS.y1) / 2;
      if (instant || reduceMotion) { view.s = s; view.cx = x; view.cy = y; clampView(); dirty(); }
      else { anim = { t0: performance.now(), ms: 380, s0: view.s, s1: s, x0: view.cx, y0: view.cy, x1: x, y1: y }; dirty(); }
      const fit = $("zoom-fit"); if (fit) fit.disabled = true;
    }
    // v4.17: the menu's nine squares: Greater London's area in equal thirds, north row first. id: nw n ne w c e sw s se, or all (the whole map).
    // The view is framed on that ninth (a starting point: it pans and zooms as usual); on first load ?region=<id> does the same.
    const REGION_AT = { nw: [0, 0], n: [1, 0], ne: [2, 0], w: [0, 1], c: [1, 1], e: [2, 1], sw: [0, 2], s: [1, 2], se: [2, 2] };
    function gotoRegion(id, instant) {
      const at = REGION_AT[id]; if (!at) { resetView(instant); return; }
      const w3 = (BOUNDS.x1 - BOUNDS.x0) / 3, h3 = (BOUNDS.y1 - BOUNDS.y0) / 3;
      const x = BOUNDS.x0 + (at[0] + 0.5) * w3, y = BOUNDS.y1 - (at[1] + 0.5) * h3;
      let s = Math.min(W / w3, H / h3) * 0.97;
      s = Math.max(minScale(), Math.min(MAX_SCALE, s));
      user = true; const fit = $("zoom-fit"); if (fit) fit.disabled = false;
      if (instant || reduceMotion) { view.s = s; view.cx = x; view.cy = y; clampView(); anim = null; dirty(); }
      else { anim = { t0: performance.now(), ms: 700, s0: view.s, s1: s, x0: view.cx, y0: view.cy, x1: x, y1: y }; dirty(); }
    }
    window.UndercurrentFullMapRegion = id => gotoRegion(id, false);
    function zoomAt(f, px, py, ms) {                   // f > 1 zooms in
      let s1 = Math.max(minScale(), Math.min(MAX_SCALE, view.s * f));
      user = true;
      if (px === undefined) { px = W / 2; py = H / 2; }
      const mx = view.cx + (px - W / 2) / view.s, my = view.cy - (py - H / 2) / view.s;
      if (!ms || reduceMotion) { view.s = s1; view.cx = mx - (px - W / 2) / s1; view.cy = my + (py - H / 2) / s1; clampView(); anim = null; dirty(); }
      else { anim = { t0: performance.now(), ms, s0: view.s, s1, keep: { mx, my, px, py } }; dirty(); }
    }
    function centreOn(mx, my, s1) {                    // v4.09: glide the view so this map point is in the middle (the zoom stays unless s1 is given)
      user = true; anim = { t0: performance.now(), ms: 600, s0: view.s, s1: s1 ? Math.max(minScale(), Math.min(MAX_SCALE, s1)) : view.s, x0: view.cx, y0: view.cy, x1: mx, y1: my }; dirty();
    }
    let tipGen = 0;
    function showTip(head, sub, x, y) {               // the small dark box above a point, gone after 7 s
      tipEl.innerHTML = ""; const a = document.createElement("div"); a.textContent = head; a.style.fontWeight = "600"; tipEl.append(a);
      if (sub) { const b = document.createElement("div"); b.textContent = sub; tipEl.append(b); }
      tipEl.style.left = x + "px"; tipEl.style.top = y + "px"; tipEl.hidden = false; const g = ++tipGen; scope.after(() => { if (g === tipGen) tipEl.hidden = true; }, 7000);
    }
    function trainTip(t) {
      const nm = (LINE_NAMES[t.line] || t.line) + (/^rb|cable/.test(t.line) ? "" : " line"), m = t.secs <= 15 ? "now" : t.secs < 90 ? `${t.secs} s` : `${Math.round(t.secs / 60)} min`;
      showTip(`${nm} to ${t.dest || "terminus"}`, `Next: ${t.next} (${m})`, W / 2, H / 2);
    }
    function panBy(dxPx, dyPx, ms) {                    // dxPx > 0 moves the view right
      user = true;
      const nx = view.cx + dxPx / view.s, ny = view.cy - dyPx / view.s;
      if (!ms || reduceMotion) { view.cx = nx; view.cy = ny; clampView(); anim = null; dirty(); }
      else { anim = { t0: performance.now(), ms, s0: view.s, s1: view.s, x0: view.cx, y0: view.cy, x1: nx, y1: ny }; dirty(); }
    }

    /* ---------- Controls ---------- */
    function setMode(m) {
      mode = m; box.dataset.mode = m; pad.hidden = m !== "buttons";
      ctl.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
      try { localStorage.setItem(LS_CTL, m); } catch (e) {}
    }
    ctl.querySelectorAll("button").forEach(b => scope.on(b, "click", e => { e.stopPropagation(); setMode(b.dataset.m); }));
    const STEP = 0.3;
    pad.querySelectorAll("button").forEach(b => scope.on(b, "click", e => {
      e.stopPropagation(); const d = b.dataset.d;
      panBy(d === "left" ? -W * STEP : d === "right" ? W * STEP : 0, d === "up" ? -H * STEP : d === "down" ? H * STEP : 0, 240);
    }));
    // drag and pinch
    const ptrs = new Map(); let drag = null, pinch = null, dragDist = 0;
    scope.on(box, "pointerdown", e => {
      if (mode !== "drag" || (e.pointerType === "mouse" && e.button !== 0)) return;
      box.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); anim = null; dragDist = 0;
      if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY }; else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; drag = null; }
      box.classList.add("grabbing");
    });
    scope.on(box, "pointermove", e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = box.getBoundingClientRect();
        if (pinch.d > 0 && d > 0) zoomAt(d / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinch.d = d;
      } else if (drag) { dragDist += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); panBy(-(e.clientX - drag.x), -(e.clientY - drag.y)); drag.x = e.clientX; drag.y = e.clientY; }
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (ptrs.size === 1) { const [p] = [...ptrs.values()]; drag = { x: p[0], y: p[1] }; } else if (!ptrs.size) { drag = null; box.classList.remove("grabbing"); } };
    scope.on(box, "pointerup", up); scope.on(box, "pointercancel", up);
    scope.on(box, "wheel", e => {
      e.preventDefault();
      const r = box.getBoundingClientRect(), k = e.deltaMode === 1 ? 18 : 1, dy = e.deltaY * k;
      zoomAt(Math.exp(-Math.max(-120, Math.min(120, dy)) * (e.ctrlKey ? 0.012 : 0.0022)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    scope.on(box, "click", e => {          // an arrow at the edge: take the map towards that airport; v4.09: a train, station icon or landmark: centre the map on it
      if (dragDist > 5) return; const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      tipEl.hidden = true;
      const h = edgeHits.find(q => x >= q[0] && x <= q[0] + q[2] && y >= q[1] && y <= q[1] + q[3]);
      if (h) { centreOn(h[4], h[5]); return; }
      const t = LIVE && LIVE.live && LIVE.hit(x, y, toScreenX, toScreenY, Date.now());
      if (t) { lastTap = { t: Date.now(), key: t.key, line: t.line, dest: t.dest || null }; centreOn(view.cx + (t.x - W / 2) / view.s, view.cy - (t.y - H / 2) / view.s); trainTip(t); return; }
      if (CONS) { let cb = null, cd = 1e9; for (const q of conHits) { const d = Math.hypot(q[0] - x, q[1] - y); if (d <= q[2] + 5 && d < cd) { cd = d; cb = q; } }      // ?track: a red connector shows its id and the lines that meet there
        if (cb) { const n = cb[3]; showTip("Connector " + n.id + (n.kind === "end" ? " (line end)" : " (branch)"), n._lines.map(l => LINE_NAMES[l] || l).join(", "), cb[0], cb[1]); return; } }
      let best = null, bd = 1e9;                       // the nearest icon under the tap (a few pixels of slack for fingers)
      for (const q of tapHits) { const d = Math.hypot(q[0] - x, q[1] - y); if (d <= q[2] + 6 && d < bd) { bd = d; best = q; } }
      if (best) centreOn(best[3], best[4]);
    });
    scope.on(box, "dblclick", e => { if (mode !== "drag") return; const r = box.getBoundingClientRect(); zoomAt(2, e.clientX - r.left, e.clientY - r.top, 260); });
    scope.on(box, "keydown", e => {
      const big = e.shiftKey ? 0.6 : 0.2, k = e.key;
      if (k === "ArrowLeft") panBy(-W * big, 0, 160); else if (k === "ArrowRight") panBy(W * big, 0, 160); else if (k === "ArrowUp") panBy(0, -H * big, 160); else if (k === "ArrowDown") panBy(0, H * big, 160); else return;
      e.preventDefault();
    });
    scope.on(window, "resize", resize);
    const ro = scope.observe(new ResizeObserver(resize)); ro.observe(wrapEl);
    // follow the page's light or dark theme
    const themeChange = () => { cols = null; dirty(); };          // v3.71: always re-read the drawing colours (a stale light --bg could stay on a dark page)
    const mq = matchMedia("(prefers-color-scheme: dark)"); scope.on(mq, "change", themeChange);
    scope.observe(new MutationObserver(themeChange)).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    setMode(mode);

    // the TfL key form in Prefs works here as on the line pages
    const keyInput = $("key-input"), keyNote = $("key-note");
    try { if (localStorage.getItem("tfl-app-key")) keyInput.value = localStorage.getItem("tfl-app-key"); } catch (e) {}
    scope.on($("key-form"), "submit", e => {
      e.preventDefault(); const v = keyInput.value.trim();
      try { if (v) localStorage.setItem("tfl-app-key", v); else localStorage.removeItem("tfl-app-key"); keyNote.textContent = v ? "Key saved in this browser. Refreshing data now." : "Key removed. The map will use TfL's anonymous limit."; }
      catch (err) { keyNote.textContent = "This browser blocked saving the key, so it will be used for this visit only."; }
      if (LIVE) LIVE.poll();
    });

    /* ---------- Data ---------- */
    loadJS("geo/tiles/meta.js", "UC_TILE_META", m => {
      meta = m; have = m.scales.map((_, z) => new Set((m.tiles[z] || []).map(t => t[0] * 100000 + t[1])));
      for (const k in (m.emptyTiers || {})) emptyTiers[k] = m.scales.map((_, z) => new Set(((m.emptyTiers[k] || {})[z] || []).map(t => t[0] * 100000 + t[1])));
      for (const k in (m.emptyRoads || {})) emptyRoads[k] = m.scales.map((_, z) => new Set(((m.emptyRoads[k] || {})[z] || []).map(t => t[0] * 100000 + t[1])));
      resize(); dirty();
    }, () => { upEl.textContent = "The map tiles could not be loaded"; upEl.dataset.error = "1"; });
    loadJS("geo/codes.js", "UC_CODES", () => {});
    loadJS("geo/landmarks.js", "UC_LANDMARKS", d => { LM = d; applyOutline(); dirty(); });
    loadJS("geo/outline.js", "UC_OUTLINE", d => { OUT = d; applyOutline(); }, () => {});          // v4.29: no outline file: the map is drawn as before
    // v4.27: every line goes through its station's icon. A station is one icon, but each line's own platform can be some way off it (at Green Park the Piccadilly line is 61 m
    // from the icon, the Victoria line 41 m), so the lines used to miss it. For each line and station, the point of the line nearest the icon is found and the track round it
    // (the pieces that meet at the station) is moved so that it passes through the icon, in a smooth taper of at most 250 m (less if the next station is nearer), so it reads as a
    // gentle curve. Offsets over 80 m are separate platforms or buildings and are left alone. Done once, before the lines are prepared and before the live layer takes its copy
    // of the graph, so trains follow the bent track.
    function snapLinesToStations(d, sd) {
      const icon = new Map(); for (const st of sd.stations) for (const id of new Set([st.id, ...(st.ids || [])])) if (id && !icon.has(id)) icon.set(id, st);
      const TAPER = 250, MAXD = 80, hyp = Math.hypot;
      for (const lid in d.lines) {
        const L = d.lines[lid], own = new Map((L.stations || []).map(q => [q.id, q])), inc = new Map();
        for (const sg of L.segments) { if (sg.path.length < 2 || sg.a === sg.b) continue; for (const id of [sg.a, sg.b]) (inc.get(id) || inc.set(id, []).get(id)).push(sg); }
        const arcs = new Map(); const arcOf = sg => arcs.get(sg) || (() => { const c = [0]; for (let i = 1; i < sg.path.length; i++) c.push(c[i - 1] + hyp(sg.path[i][0] - sg.path[i - 1][0], sg.path[i][1] - sg.path[i - 1][1])); arcs.set(sg, c); return c; })();
        for (const [sid, segs] of inc) {
          const ic = icon.get(sid); if (!ic) continue;
          // the point of these pieces nearest the icon
          let best = null;
          for (const sg of segs) {
            const P = sg.path, c = arcOf(sg);
            for (let i = 1; i < P.length; i++) {
              const dx = P[i][0] - P[i - 1][0], dy = P[i][1] - P[i - 1][1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((ic.x - P[i - 1][0]) * dx + (ic.y - P[i - 1][1]) * dy) / l2)) : 0;
              const m = hyp(ic.x - (P[i - 1][0] + t * dx), ic.y - (P[i - 1][1] + t * dy));
              if (!best || m < best.m) best = { sg, i, t, m, x: P[i - 1][0] + t * dx, y: P[i - 1][1] + t * dy, s: c[i - 1] + t * (c[i] - c[i - 1]) };
            }
          }
          if (!best || best.m < 1 || best.m > MAXD) continue;
          const A = best.sg, cA = arcOf(A), totA = cA[cA.length - 1], nodeAtStartA = A.a === sid, dAn = nodeAtStartA ? best.s : totA - best.s;
          const farA = nodeAtStartA ? totA - best.s : best.s;                         // from the nearest point to the far end of its own piece
          const taper = Math.min(TAPER, farA, ...segs.filter(g => g !== A).map(g => dAn + arcOf(g)[g.path.length - 1]));
          if (taper < 20) continue;
          const distOf = (sg, i) => { const c = arcOf(sg), tot = c[c.length - 1]; return sg === A ? Math.abs(c[i] - best.s) : dAn + (sg.a === sid ? c[i] : tot - c[i]); };
          const wOf = dist => dist < taper ? 0.5 * (1 + Math.cos(Math.PI * dist / taper)) : 0;
          const wC = (1 - best.t) * wOf(distOf(A, best.i - 1)) + best.t * wOf(distOf(A, best.i));      // how far the polyline itself moves at the nearest point
          if (wC < 0.2) continue;
          const dx = (ic.x - best.x) / wC, dy = (ic.y - best.y) / wC;
          for (const sg of segs) for (let i = 0; i < sg.path.length; i++) { const w = wOf(distOf(sg, i)); if (w) sg.path[i] = [sg.path[i][0] + dx * w, sg.path[i][1] + dy * w]; }
          const q = own.get(sid); if (q) { const w = wOf(dAn); q.x += dx * w; q.y += dy * w; }
        }
      }
    }
    // National Rail layer (v4.30 in progress): the track qualifying trains use, as one more line in the rail_graph format (geo/nr_graph.js, made by tools/geo/make_nr_graph.py).
    // It loads when the switch is on, is added to the line table without touching the other lines, and stations on it get the "national-rail" line so they are drawn like any station.
    let nrD = null, nrLoading = false;
    function injectNR() {
      if (!nrD || !railD || !stnD || railD.lines["national-rail"]) return false;
      const key = new Set(nrD.line.stations.map(q => q.x + "," + q.y));       // before snapping: snapping nudges the line's own station positions
      railD.lines["national-rail"] = nrD.line; snapLinesToStations({ lines: { "national-rail": nrD.line } }, stnD);
      for (const st of stationsAll || []) if (key.has(st.x + "," + st.y) && !st.lines.includes("national-rail")) st.lines.push("national-rail");
      return true;
    }
    function ensureNR() {
      if (!show.national || nrD || nrLoading) return; nrLoading = true;
      loadJS("geo/nr_graph.js", "UC_NRGRAPH", d => { nrLoading = false; nrD = d; if (RG && injectNR() && !TK) { RG = prepRG(railD); } dirty(); }, () => { nrLoading = false; });
    }
    let railD = null, stnD = null, trkD = TRACK ? null : false;            // ?track: wait for the track graph too (false: not wanted, or it failed to load and the map is drawn as today)
    if (TRACK) loadJS("geo/track_graph.js", "UC_TRACK", d => { trkD = d; railReady(); }, () => { trkD = false; railReady(); });
    function railReady() {                                   // both the rail graph and the stations are here
      if (!railD || !stnD || RG || (TRACK && trkD === null)) return;
      snapLinesToStations(railD, stnD); injectNR();
      const d = railD;
      if (TRACK && trkD) { TK = prepTrack(trkD); RG = trackRG(); } else RG = prepRG(d);
      if (TK && stationsAll) {                                // ?track: each station icon sits on its station connector (some are moved onto their lines, 30 Nov)
        const at = {}; for (const n of TK.T.nodes) if (n.kind === "station") for (const id of n.stations || []) at[id] = n;
        const used = new Set(), parentOf = {}, linesAt = n => Object.keys(TK.T.lines).filter(l => (TK.T.lines[l].stations || []).includes(n.id));
        stnD.stations.forEach((s, i) => { const n = at[s.id] || (s.ids || []).map(x => at[x]).find(Boolean); if (n && stationsAll[i]) { stationsAll[i].x = n.x; stationsAll[i].y = n.y; used.add(n.id); for (const x of s.ids || []) parentOf[x] = i; } });
        // 1 Dec: stations that stations.js keeps as one icon but the track graph splits (tools/geo/station_splits.json) get their own icon and name here
        for (const n of TK.T.nodes) {
          if (n.kind !== "station" || used.has(n.id)) continue;
          const pi = (n.stations || []).map(x => parentOf[x]).find(x => x !== undefined), par = pi !== undefined ? stationsAll[pi] : null, lines = linesAt(n);
          stationsAll.push({ name: n.name, x: n.x, y: n.y, lines, modes: [...new Set(lines.map(l => TK.T.lines[l].mode))], rank: par ? par.rank * 0.5 : lines.length * 0.5 });
          if (par) { const left = linesAt(at[stnD.stations[pi].id] || n); if (left.length) par.lines = left; }      // the station it came from keeps only its own lines
        }
        applyOutline();
      }
      const LG = TK ? trackLiveGraph() : null;
      if (window.UndercurrentFullMapLive) { LIVE = window.UndercurrentFullMapLive.create({ scope, graph: LG || d, apiUrl, colour: lineColour, onChange: livePanel, lineShown: lineOn, alias: LG && LG.alias, laneAt: TK ? (lid, ei, dist) => trackLaneAt(ei, lid, dist, stripeOf(lineW())) : null }); try { const c = document.querySelector('input[name="lbl"]:checked'); if (c && c.value === "num") show.train = "vid"; } catch (x) {} LIVE.setLabels(show.train); }
      dirty();
    }
    loadJS("geo/rail_graph.js", "UC_RAILGRAPH", d => { railD = d; railReady(); }); ensureNR();
    setupLayers(); prepStyle();
    loadJS("geo/stations.js", "UC_STATIONS", d => {
      stationsAll = d.stations.map(s => { const lines = s.lines || [];      // rank: annual entries and exits (millions), more for each extra line; stations with no figure rank by their lines
        return { name: s.name, x: s.x, y: s.y, lines, modes: s.modes || [], rank: (s.u || 0) * (1 + 0.15 * Math.max(0, lines.length - 1)) + lines.length * 0.5 }; }); stations = stationsAll; applyOutline();
      stnD = d; railReady();
}, () => { stnD = { stations: [] }; railReady(); });   // no station file: the lines are drawn as they are

    return {
      zoomCentre(f) { zoomAt(1 / f, undefined, undefined, 220); },   // the shared zoom buttons: f < 1 zooms in
      resetView() { resetView(false); },
      get view() { return view; }
    };
  }

  window.UndercurrentFullMap = { mount };
})();
