// Clay pictograms the web consoles need but the ZhaoXi app has no drawing for yet (admin KPIs,
// settings, payment runtime, weather surcharges). Same recipe as the app's set: 64×64 viewBox,
// gradient fills, a soft elliptical shadow under the object, a white highlight stroke.
// gen-art3d.mjs appends these to ART3D and scopes their ids (zx3d-<kind>-…) like every other icon.
// If the app later draws one of these kinds, drop it here so the app's drawing wins.

const ground = () =>
  `<radialGradient id="ground" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#0F172A" stop-opacity="0.22"></stop><stop offset="1" stop-color="#0F172A" stop-opacity="0"></stop></radialGradient>`;
const shadow = (rx) => `<ellipse cx="32" cy="56.5" rx="${rx}" ry="3.4" fill="url(#ground)"></ellipse>`;
const lin = (id, a, b, extra = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${extra}><stop offset="0" stop-color="${a}"></stop><stop offset="1" stop-color="${b}"></stop></linearGradient>`;
const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>${defs}</defs>${body}</svg>`;
const shine = (d, w = 2.4, o = 0.6) => `<path d="${d}" stroke="#FFFFFF" stroke-opacity="${o}" stroke-width="${w}" stroke-linecap="round" fill="none"></path>`;

/** A soft cloud built from circles over a rounded base, one gradient in user space so it reads as one body. */
const cloud = (id, x, y, s, top, bottom) => {
  const c = (cx, cy, r) => `<circle cx="${x + cx * s}" cy="${y + cy * s}" r="${r * s}" fill="url(#${id})"></circle>`;
  return {
    def: lin(id, top, bottom, `gradientUnits="userSpaceOnUse" x1="0" y1="${y}" x2="0" y2="${y + 28 * s}"`),
    body: `<rect x="${x}" y="${y + 14 * s}" width="${40 * s}" height="${14 * s}" rx="${7 * s}" fill="url(#${id})"></rect>${c(10, 16, 9)}${c(21, 11, 12)}${c(31, 17, 8.5)}`,
  };
};
const drop = (x, y) => `<path d="M${x} ${y}c-2.2 3.2-3.3 5-3.3 6.4a3.3 3.3 0 0 0 6.6 0c0-1.4-1.1-3.2-3.3-6.4Z" fill="url(#drop)"></path>`;
const dropDef = lin("drop", "#8FD0FF", "#2F7FD8");
const sunDef = `<radialGradient id="sun" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="#FFE98A"></stop><stop offset="1" stop-color="#F2A516"></stop></radialGradient>`;
const sunRays = (cx, cy, r) =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const p = (k) => `${(cx + Math.cos(a) * k).toFixed(1)} ${(cy + Math.sin(a) * k).toFixed(1)}`;
    return `<path d="M${p(r + 3)}L${p(r + 6.5)}" stroke="#F5B524" stroke-width="2.6" stroke-linecap="round"></path>`;
  }).join("");

/** Gear outline: `teeth` flat-topped teeth between radius `inner` and `outer` around (cx, cy). */
const gearPath = (cx, cy, inner, outer, teeth) => {
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2 - Math.PI / 2;
    const step = (Math.PI * 2) / teeth;
    const at = (ang, r) => `${(cx + Math.cos(ang) * r).toFixed(2)} ${(cy + Math.sin(ang) * r).toFixed(2)}`;
    pts.push(at(a - step * 0.5, inner), at(a - step * 0.22, inner), at(a - step * 0.15, outer), at(a + step * 0.15, outer), at(a + step * 0.22, inner));
  }
  return `M${pts.join("L")}Z`;
};

const sky = cloud("cloud", 12, 18, 1, "#FFFFFF", "#AEC0D6");
const smallSky = cloud("cloud", 8, 24, 0.95, "#FFFFFF", "#AEC0D6");
const darkSky = cloud("cloud", 12, 14, 1, "#C3CDDA", "#69788E");

export const WEB_EXTRA_ART = {
  // Partner order chat photo button (added with the partner chat photo work).
  camera: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\"><defs><radialGradient id=\"ground\" cx=\"0.5\" cy=\"0.5\" r=\"0.5\"><stop offset=\"0\" stop-color=\"#0F172A\" stop-opacity=\"0.22\"></stop><stop offset=\"1\" stop-color=\"#0F172A\" stop-opacity=\"0\"></stop></radialGradient><linearGradient id=\"body\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#4ADE8A\"></stop><stop offset=\"1\" stop-color=\"#05A052\"></stop></linearGradient><linearGradient id=\"lens\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0B5E36\"></stop><stop offset=\"1\" stop-color=\"#033F24\"></stop></linearGradient></defs><ellipse cx=\"32\" cy=\"56.5\" rx=\"19\" ry=\"3.4\" fill=\"url(#ground)\"></ellipse><path d=\"M23.5 15.5c.6-1.8 2.2-3 4.1-3h8.8c1.9 0 3.5 1.2 4.1 3l1 3H22.5Z\" fill=\"#05A052\"></path><rect x=\"9\" y=\"17.5\" width=\"46\" height=\"33\" rx=\"9\" fill=\"url(#body)\"></rect><rect x=\"12\" y=\"20\" width=\"40\" height=\"6\" rx=\"3\" fill=\"#FFFFFF\" opacity=\"0.22\"></rect><circle cx=\"32\" cy=\"34.5\" r=\"11\" fill=\"#FFFFFF\"></circle><circle cx=\"32\" cy=\"34.5\" r=\"7.4\" fill=\"url(#lens)\"></circle><circle cx=\"29.3\" cy=\"31.8\" r=\"2.2\" fill=\"#FFFFFF\" opacity=\"0.85\"></circle><circle cx=\"47\" cy=\"24.5\" r=\"2.1\" fill=\"#FFFFFF\" opacity=\"0.9\"></circle></svg>",
  chart: svg(
    ground() + lin("barA", "#8CC2FF", "#2F72D2") + lin("barB", "#5BE3A4", "#0E9F63") + lin("barC", "#FFD66E", "#E99A12") + lin("base", "#E8EDF3", "#C3CDD8"),
    shadow(21) +
      `<rect x="9" y="49" width="46" height="5" rx="2.5" fill="url(#base)"></rect>` +
      `<rect x="12" y="31" width="11" height="20" rx="3.5" fill="url(#barA)"></rect>` +
      `<rect x="26.5" y="20" width="11" height="31" rx="3.5" fill="url(#barB)"></rect>` +
      `<rect x="41" y="10" width="11" height="41" rx="3.5" fill="url(#barC)"></rect>` +
      shine("M15.5 35v7") + shine("M30 24v10") + shine("M44.5 14v12"),
  ),
  gear: svg(
    ground() +
      lin("gear", "#DDE5EE", "#7F90A4") +
      `<radialGradient id="hub" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="#5BE3A4"></stop><stop offset="1" stop-color="#0E9F63"></stop></radialGradient>`,
    shadow(18) +
      `<path d="${gearPath(32, 33, 16.5, 22.5, 8)}" fill="#66768A"></path>` +
      `<path d="${gearPath(32, 30, 16.5, 22.5, 8)}" fill="url(#gear)"></path>` +
      `<circle cx="32" cy="30" r="8.5" fill="url(#hub)"></circle><circle cx="32" cy="30" r="3.6" fill="#F4F7FA"></circle>` +
      shine("M19.5 24c1.6-4 4.8-6.8 8.8-7.8", 2.6, 0.7),
  ),
  bolt: svg(
    ground() + lin("bolt", "#FFE07A", "#F2A516"),
    shadow(14) +
      `<path d="M37.5 7 19 33h12.5L27 54l20-29H34.5Z" transform="translate(1.6 1.8)" fill="#C97A0C"></path>` +
      `<path d="M37.5 7 19 33h12.5L27 54l20-29H34.5Z" fill="url(#bolt)"></path>` +
      shine("M34 13 25.5 26", 2.4, 0.7),
  ),
  receipt: svg(
    ground() + lin("paper", "#FFFFFF", "#DCE4EE") + lin("total", "#5BE3A4", "#0E9F63"),
    shadow(17) +
      `<path d="M17 8.5h30a3 3 0 0 1 3 3V53l-4.4-3-4.4 3-4.4-3-4.4 3-4.4-3-4.4 3-4.4-3L14 53V11.5a3 3 0 0 1 3-3Z" fill="url(#paper)"></path>` +
      `<path d="M47 8.5a3 3 0 0 1 3 3V53l-4.4-3V11.5a3 3 0 0 0-1.6-3Z" fill="#C5D0DD"></path>` +
      `<rect x="20" y="16" width="18" height="3.2" rx="1.6" fill="#9AA8B8"></rect>` +
      `<rect x="20" y="23" width="22" height="3.2" rx="1.6" fill="#B8C3D0"></rect>` +
      `<rect x="20" y="30" width="15" height="3.2" rx="1.6" fill="#B8C3D0"></rect>` +
      `<rect x="20" y="38.5" width="24" height="5" rx="2.5" fill="url(#total)"></rect>`,
  ),
  puzzle: svg(
    ground() + lin("piece", "#BFAFFF", "#7357F5"),
    shadow(18) +
      `<path d="M14 21h9.5a5.5 5.5 0 1 1 11 0H44v10a5.5 5.5 0 1 1 0 11v10H14Z" transform="translate(0 3)" fill="#5038C8"></path>` +
      `<path d="M14 21h9.5a5.5 5.5 0 1 1 11 0H44v10a5.5 5.5 0 1 1 0 11v10H14Z" fill="url(#piece)"></path>` +
      shine("M18.5 26v8", 2.6, 0.65) + shine("M26 15.6c1-1.8 2.8-2.8 4.6-2.8", 2.2, 0.6),
  ),
  sun: svg(
    ground() + sunDef + smallSky.def,
    shadow(18) + sunRays(39, 21, 10) + `<circle cx="39" cy="21" r="10" fill="url(#sun)"></circle>` + shine("M33.5 17.5c.9-2 2.6-3.4 4.6-3.8", 2.2, 0.7) + smallSky.body,
  ),
  drizzle: svg(
    ground() + sunDef + dropDef + cloud("cloud", 8, 16, 0.95, "#FFFFFF", "#AEC0D6").def,
    shadow(16) + sunRays(40, 17, 9) + `<circle cx="40" cy="17" r="9" fill="url(#sun)"></circle>` + cloud("cloud", 8, 16, 0.95, "#FFFFFF", "#AEC0D6").body + drop(21, 46) + drop(33, 44),
  ),
  rain: svg(
    ground() + dropDef + sky.def,
    shadow(17) + sky.body + drop(21, 45) + drop(32, 47) + drop(43, 45),
  ),
  storm: svg(
    ground() + dropDef + darkSky.def + lin("bolt", "#FFE07A", "#F2A516"),
    shadow(17) + darkSky.body + `<path d="M34.5 38 27 48h5.5l-3 9 9.5-12.5h-5.5l2.5-6.5Z" fill="url(#bolt)"></path>` + drop(19, 43) + drop(45, 43),
  ),
};
