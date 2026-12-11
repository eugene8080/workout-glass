// Simple line-drawn exercise figures, chosen by keywords in the exercise name.
// The left (working) leg is drawn in the accent colour. Any exercise can use
// your own photo or image link instead (set on the exercise page).

// A figure is a set of joints: head, neck, hip, and [knee, foot] / [elbow, hand]
// pairs for each limb. "l" is the left (highlighted) side.
const POSES = {
  standing: {
    fig: { head: [100, 30], neck: [100, 44], hip: [100, 84], l: [[96, 106], [96, 130]], r: [[104, 106], [104, 130]], la: [[93, 64], [91, 84]], ra: [[107, 64], [109, 84]] },
  },
  legPress: {
    props: [line(34, 128, 72, 64), rect(24, 128, 150, 6), line(134, 60, 150, 118, 5)],
    fig: { head: [58, 50], neck: [64, 62], hip: [82, 110], l: [[110, 76], [138, 86]], r: [[108, 108], [118, 128]], la: [[74, 88], [88, 112]], ra: [[70, 90], [84, 114]] },
  },
  bulgarian: {
    props: [rect(138, 98, 44, 8), line(144, 106, 144, 130), line(176, 106, 176, 130)],
    fig: { head: [96, 32], neck: [98, 46], hip: [102, 86], l: [[76, 100], [72, 130]], r: [[114, 118], [148, 98]], la: [[92, 66], [92, 90]], ra: [[104, 66], [106, 90]] },
    extra: [dumbbell(92, 92), dumbbell(106, 92)],
  },
  ffeSplit: {
    props: [rect(56, 120, 32, 10)],
    fig: { head: [98, 36], neck: [100, 50], hip: [104, 88], l: [[78, 100], [72, 120]], r: [[124, 116], [146, 130]], la: [[94, 70], [94, 92]], ra: [[106, 70], [108, 92]] },
  },
  splitIso: {
    fig: { head: [98, 32], neck: [100, 46], hip: [104, 86], l: [[78, 100], [74, 130]], r: [[122, 122], [146, 130]], la: [[94, 66], [96, 86]], ra: [[106, 66], [104, 86]] },
  },
  legExtension: {
    props: [rect(62, 104, 50, 8), line(62, 58, 66, 104, 5), line(86, 112, 86, 130), circle(148, 104, 6)],
    fig: { head: [76, 42], neck: [78, 56], hip: [86, 100], l: [[114, 100], [142, 98]], r: [[114, 104], [112, 130]], la: [[80, 76], [96, 102]], ra: [[84, 76], [100, 104]] },
  },
  hamCurl: {
    props: [rect(28, 104, 132, 7), line(40, 111, 40, 130), line(150, 111, 150, 130), circle(144, 70, 5)],
    fig: { head: [40, 88], neck: [54, 96], hip: [100, 98], l: [[128, 98], [142, 72]], r: [[128, 100], [156, 100]], la: [[42, 110], [34, 104]], ra: [[46, 112], [36, 108]] },
  },
  nordic: {
    props: [line(20, 130, 180, 130), rect(116, 118, 10, 8)],
    fig: { head: [52, 76], neck: [64, 82], hip: [96, 104], l: [[112, 128], [122, 122]], r: [[114, 128], [124, 124]], la: [[62, 96], [48, 104]], ra: [[66, 98], [50, 108]] },
  },
  calfRaise: {
    props: [rect(80, 118, 44, 12), line(150, 20, 150, 130, 5)],
    fig: { head: [100, 22], neck: [100, 36], hip: [100, 76], l: [[100, 98], [98, 118]], r: [[108, 96], [118, 106]], la: [[118, 50], [148, 46]], ra: [[92, 56], [92, 76]] },
  },
  couchStretch: {
    props: [line(150, 60, 150, 130, 5)],
    fig: { head: [98, 34], neck: [100, 48], hip: [106, 90], l: [[128, 128], [146, 96]], r: [[78, 94], [74, 130]], la: [[94, 70], [84, 92]], ra: [[104, 70], [80, 94]] },
  },
  hipFlexor: {
    fig: { head: [96, 34], neck: [100, 48], hip: [106, 90], l: [[124, 128], [152, 130]], r: [[78, 94], [74, 130]], la: [[98, 70], [104, 88]], ra: [[102, 70], [108, 88]] },
  },
  proneQuad: {
    props: [line(172, 60, 172, 130, 5)],
    fig: { head: [36, 110], neck: [50, 116], hip: [100, 120], l: [[130, 122], [152, 96]], r: [[130, 124], [168, 124]], la: [[60, 106], [40, 124]], ra: [[62, 108], [44, 126]] },
  },
  foamRoll: {
    props: [circle(126, 120, 9)],
    fig: { head: [40, 92], neck: [52, 98], hip: [100, 108], l: [[128, 110], [160, 124]], r: [[128, 106], [154, 116]], la: [[56, 122], [72, 124]], ra: [[58, 120], [74, 122]] },
  },
  sideRelease: {
    props: [circle(104, 124, 6)],
    fig: { head: [40, 104], neck: [52, 108], hip: [100, 114], l: [[130, 116], [158, 124]], r: [[128, 110], [150, 102]], la: [[54, 124], [70, 128]], ra: [[70, 112], [88, 114]] },
  },
  ankleWall: {
    props: [line(158, 40, 158, 130, 5)],
    fig: { head: [104, 38], neck: [108, 52], hip: [100, 96], l: [[146, 104], [128, 130]], r: [[80, 128], [58, 130]], la: [[132, 62], [156, 66]], ra: [[132, 66], [156, 72]] },
  },
  sideAbduction: {
    fig: { head: [36, 106], neck: [48, 114], hip: [100, 118], l: [[130, 106], [158, 94]], r: [[130, 122], [160, 126]], la: [[40, 124], [34, 110]], ra: [[70, 110], [96, 110]] },
  },
  clamshell: {
    props: [circle(128, 114, 5)],
    fig: { head: [36, 106], neck: [48, 114], hip: [96, 118], l: [[128, 100], [118, 124]], r: [[130, 124], [118, 128]], la: [[40, 124], [34, 110]], ra: [[70, 110], [96, 106]] },
  },
  lateralWalk: {
    props: [line(84, 112, 116, 112, 3)],
    fig: { head: [100, 34], neck: [100, 48], hip: [100, 88], l: [[82, 106], [76, 130]], r: [[118, 106], [124, 130]], la: [[88, 66], [96, 82]], ra: [[112, 66], [104, 82]] },
  },
  gluteBridge: {
    fig: { head: [36, 122], neck: [50, 120], hip: [98, 98], l: [[124, 90], [128, 128]], r: [[124, 88], [152, 74]], la: [[64, 126], [80, 128]], ra: [[66, 124], [82, 126]] },
  },
  stepDown: {
    props: [rect(84, 106, 50, 24)],
    fig: { head: [96, 18], neck: [98, 32], hip: [104, 72], l: [[120, 86], [108, 106]], r: [[88, 92], [76, 122]], la: [[86, 46], [72, 54]], ra: [[88, 48], [74, 58]] },
  },
  spanishSquat: {
    props: [line(34, 40, 34, 130, 5), line(34, 98, 122, 98, 3)],
    fig: { head: [90, 44], neck: [92, 58], hip: [96, 98], l: [[124, 96], [124, 130]], r: [[122, 98], [120, 130]], la: [[112, 70], [134, 74]], ra: [[110, 72], [132, 78]] },
  },
  rdl: {
    fig: { head: [52, 66], neck: [64, 70], hip: [102, 78], l: [[104, 104], [100, 130]], r: [[128, 74], [154, 70]], la: [[68, 88], [72, 106]], ra: [[72, 88], [78, 106]] },
    extra: [dumbbell(72, 110)],
  },
  tke: {
    props: [line(160, 60, 160, 130, 5), line(96, 108, 160, 104, 3)],
    fig: { head: [100, 30], neck: [100, 44], hip: [100, 84], l: [[96, 106], [96, 130]], r: [[106, 104], [112, 128]], la: [[94, 64], [98, 82]], ra: [[106, 64], [102, 82]] },
  },
  bike: {
    props: [circle(62, 112, 18), circle(146, 112, 18), line(62, 112, 100, 86), line(100, 86, 146, 112), line(100, 86, 104, 112), line(104, 112, 62, 112), line(90, 82, 108, 82, 4), line(136, 74, 146, 112), line(128, 72, 144, 72, 4)],
    fig: { head: [126, 36], neck: [118, 48], hip: [98, 78], l: [[120, 90], [108, 116]], r: [[116, 98], [100, 108]], la: [[128, 60], [136, 72]], ra: [[124, 62], [132, 74]] },
  },
  singleLegSquat: {
    // Side view: standing leg bent to about 60 degrees, free leg held forward off the floor, arms crossed.
    fig: { head: [98, 38], neck: [96, 52], hip: [88, 92], l: [[110, 108], [98, 130]], r: [[112, 98], [136, 104]], la: [[108, 64], [92, 60]], ra: [[106, 68], [90, 64]] },
  },
  balance: {
    fig: { head: [100, 26], neck: [100, 40], hip: [100, 80], l: [[100, 104], [100, 130]], r: [[116, 94], [110, 116]], la: [[80, 50], [60, 48]], ra: [[120, 50], [140, 48]] },
  },
  stepOver: {
    props: [line(112, 108, 112, 130, 3), line(136, 108, 136, 130, 3), line(108, 108, 140, 108, 4)],
    fig: { head: [90, 26], neck: [92, 40], hip: [96, 80], l: [[118, 84], [128, 104]], r: [[94, 104], [90, 130]], la: [[80, 58], [74, 76]], ra: [[104, 58], [112, 72]] },
  },
};

// First matching rule wins.
const RULES = [
  [/single.?leg squat|pistol|\bsl squat/, "singleLegSquat"],
  [/leg press/, "legPress"],
  [/bulgarian|rear.?foot/, "bulgarian"],
  [/front.?foot|ffe/, "ffeSplit"],
  [/split squat|lunge/, "splitIso"],
  [/terminal knee|tke/, "tke"],
  [/extension/, "legExtension"],
  [/nordic/, "nordic"],
  [/hamstring|leg curl/, "hamCurl"],
  [/calf/, "calfRaise"],
  [/couch/, "couchStretch"],
  [/hip flexor|half.?kneel/, "hipFlexor"],
  [/prone quad|quad stretch/, "proneQuad"],
  [/foam|roll/, "foamRoll"],
  [/tfl|release|lacrosse|ball/, "sideRelease"],
  [/ankle|knee.?to.?wall|dorsi/, "ankleWall"],
  [/clam/, "clamshell"],
  [/abduction|side.?lying/, "sideAbduction"],
  [/lateral walk|band walk|monster/, "lateralWalk"],
  [/bridge|hip thrust/, "gluteBridge"],
  [/step.?down/, "stepDown"],
  [/spanish|wall sit|squat hold/, "spanishSquat"],
  [/rdl|deadlift|hinge/, "rdl"],
  [/bike|cycle|swim|walk|rowing|rower|\berg\b|run|cardio/, "bike"],
  [/balance/, "balance"],
  [/step.?over|step.?up|hurdle/, "stepOver"],
];

export function poseFor(name) {
  const n = name.toLowerCase();
  return RULES.find(([re]) => re.test(n))?.[1] ?? "standing";
}

function line(x1, y1, x2, y2, w = 3) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}"/>`;
}
function rect(x, y, w, h) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>`;
}
function circle(cx, cy, r) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
}
function dumbbell(x, y) {
  return `<rect x="${x - 7}" y="${y - 3}" width="14" height="6" rx="2"/>`;
}

function limb(from, [mid, end]) {
  return `M${from[0]} ${from[1]} L${mid[0]} ${mid[1]} L${end[0]} ${end[1]}`;
}

export function pictureSvg(name, { title = name } = {}) {
  const pose = POSES[poseFor(name)];
  const f = pose.fig;
  const ground = pose.noGround ? "" : `<line class="pic-ground" x1="10" y1="130.5" x2="190" y2="130.5"/>`;
  return `<svg class="pic" viewBox="0 0 200 140" role="img" aria-label="${escapeAttr(title)}">
  ${ground}
  <g class="pic-props">${(pose.props ?? []).join("")}</g>
  <g class="pic-far"><path d="${limb(f.hip, f.r)}"/><path d="${limb(f.neck, f.ra)}"/></g>
  <g class="pic-body"><path d="M${f.neck[0]} ${f.neck[1]} L${f.hip[0]} ${f.hip[1]}"/><path d="${limb(f.neck, f.la)}"/><circle cx="${f.head[0]}" cy="${f.head[1]}" r="9"/></g>
  <g class="pic-work"><path d="${limb(f.hip, f.l)}"/></g>
  <g class="pic-props">${(pose.extra ?? []).join("")}</g>
</svg>`;
}

function escapeAttr(s) {
  return String(s).replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);
}
