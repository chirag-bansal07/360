// Writes the AR model as a USDZ file, which the AR viewer of iPhone and iPad opens. Server only.
// The file is a zip without compression; every file in it must start at a multiple of 64 bytes.
import { deflateSync } from 'zlib';
import { FACE, panelFace, type ArBox, type ArModel } from './ar';
import type { V3 } from './mount';

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function png(rgb: Uint8Array, w: number, h: number): Buffer {
  const rows = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) rows.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  const chunk = (name: string, data: Buffer) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(name, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function zipStored(files: { name: string; data: Buffer }[]): Buffer {
  const out: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const { name, data } of files) {
    const n = Buffer.from(name), crc = crc32(data);
    let pad = (64 - ((at + 30 + n.length) % 64)) % 64;
    if (pad && pad < 4) pad += 64; // an extra field needs a 4 byte head
    const extra = Buffer.alloc(pad); if (pad) { extra.writeUInt16LE(0x1986, 0); extra.writeUInt16LE(pad - 4, 2); }
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(pad, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    out.push(h, n, extra, data); list.push(c, n); at += 30 + n.length + pad + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, dir, end]);
}

const f = (n: number) => (Math.abs(n) < 5e-6 ? '0' : String(Math.round(n * 1e5) / 1e5));
const tri = (p: number[]) => `(${p.map(f).join(', ')})`;
// The six faces of a box: which way they point and their four corners, counter-clockwise seen from outside.
const FACES: [V3, V3[]][] = [
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
];
const corner = (b: ArBox, [i, j, k]: V3): V3 => [0, 1, 2].map((n) => b.at[n] + (b.x[n] * i + b.y[n] * j + b.z[n] * k) / 2) as V3;

function mesh(name: string, material: string, boxes: ArBox[], faces: number[], uv = false): string {
  const p: string[] = [], n: string[] = [], t: string[] = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const b of boxes) for (const k of faces) {
    const [dir, cs] = FACES[k], w = [0, 1, 2].map((q) => b.x[q] * dir[0] / (Math.hypot(...b.x) || 1) + b.y[q] * dir[1] / (Math.hypot(...b.y) || 1) + b.z[q] * dir[2] / (Math.hypot(...b.z) || 1));
    for (const c of cs) {
      const v = corner(b, c);
      v.forEach((q, i) => { lo[i] = Math.min(lo[i], q); hi[i] = Math.max(hi[i], q); });
      p.push(tri(v)); n.push(tri(w));
      if (uv) t.push(b.turned ? tri([(1 - c[2]) / 2, (c[0] + 1) / 2]) : tri([(c[0] + 1) / 2, (1 - c[2]) / 2]));
    }
  }
  const quads = p.length / 4;
  return `
    def Mesh "${name}" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        uniform bool doubleSided = 0
        float3[] extent = [${tri(lo)}, ${tri(hi)}]
        int[] faceVertexCounts = [${Array(quads).fill(4).join(', ')}]
        int[] faceVertexIndices = [${Array.from({ length: p.length }, (_, i) => i).join(', ')}]
        rel material:binding = </Roof/Materials/${material}>
        normal3f[] normals = [${n.join(', ')}] (
            interpolation = "vertex"
        )
        point3f[] points = [${p.join(', ')}]${uv ? `
        texCoord2f[] primvars:st = [${t.join(', ')}] (
            interpolation = "vertex"
        )` : ''}
        uniform token subdivisionScheme = "none"
    }
`;
}
function material(name: string, color: V3 | null, metallic: number, roughness: number): string {
  const path = `/Roof/Materials/${name}`;
  return `
        def Material "${name}"
        {
            token outputs:surface.connect = <${path}/Surface.outputs:surface>

            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor${color ? ` = ${tri(color)}` : `.connect = <${path}/Face.outputs:rgb>`}
                float inputs:metallic = ${metallic}
                float inputs:roughness = ${roughness}
                token outputs:surface
            }${color ? '' : `

            def Shader "Place"
            {
                uniform token info:id = "UsdPrimvarReader_float2"
                string inputs:varname = "st"
                float2 outputs:result
            }

            def Shader "Face"
            {
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @textures/panel.png@
                float2 inputs:st.connect = <${path}/Place.outputs:result>
                token inputs:wrapS = "clamp"
                token inputs:wrapT = "clamp"
                token inputs:sourceColorSpace = "sRGB"
                float3 outputs:rgb
            }`}
        }
`;
}

// Flat strips on the roof: its outline, and an arrow with an N that points north. They help to turn the model into place by hand.
function guides(m: ArModel): ArBox[] {
  const out: ArBox[] = [], UP = 0.012;
  const strip = (a: V3, b: V3, w: number) => {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); if (l < 0.02) return;
    const h = Math.hypot(d[0], d[2]) || 1, x: V3 = [(d[2] / h) * w, 0, (-d[0] / h) * w], y: V3 = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]], ly = Math.hypot(...y) || 1;
    out.push({ kind: 'rail', at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + UP / 2, (a[2] + b[2]) / 2], x, y: [(y[0] / ly) * UP, (y[1] / ly) * UP, (y[2] / ly) * UP], z: d });
  };
  m.edge.forEach((p, i) => strip(p, m.edge[(i + 1) % m.edge.length], 0.06));
  if (m.roof.flat) {
    const north = Math.min(...m.edge.map((p) => p[2])), at = (x: number, z: number): V3 => [x, 0, north + z];
    strip(at(0, 1.5), at(0, 0.3), 0.06); strip(at(-0.25, 0.65), at(0, 0.3), 0.06); strip(at(0.25, 0.65), at(0, 0.3), 0.06);
    strip(at(0.4, 1.4), at(0.4, 0.9), 0.06); strip(at(0.7, 1.4), at(0.7, 0.9), 0.06); strip(at(0.4, 0.9), at(0.7, 1.4), 0.06);
  }
  return out;
}

const ALL = [0, 1, 2, 3, 4, 5];
let face: Buffer | null = null;
export function usdz(m: ArModel): Buffer {
  const panels = m.boxes.filter((b) => b.kind === 'panel'), blocks = m.boxes.filter((b) => b.kind === 'block'), steel = m.boxes.filter((b) => b.kind !== 'panel' && b.kind !== 'block');
  const text = `#usda 1.0
(
    customLayerData = {
        string creator = "SunCraft3D"
    }
    defaultPrim = "Roof"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Roof" (
    assetInfo = {
        string name = "Roof"
    }
    prepend apiSchemas = ["Preliminary_AnchoringAPI"]
    kind = "component"
)
{
    uniform token preliminary:anchoring:type = "plane"
    uniform token preliminary:planeAnchoring:alignment = "horizontal"
${panels.length ? mesh('PanelFaces', 'Face', panels, [0], true) + mesh('PanelBacks', 'Back', panels, [1]) + mesh('PanelFrames', 'Frame', panels, [2, 3, 4, 5]) : ''}${steel.length ? mesh('Steel', 'Steel', steel, ALL) : ''}${blocks.length ? mesh('Blocks', 'Concrete', blocks, ALL) : ''}${mesh('Guides', 'Guide', guides(m), ALL)}
    def Scope "Materials"
    {${material('Face', null, 0, 0.12)}${material('Back', [0.72, 0.74, 0.76], 0, 0.5)}${material('Frame', [0.62, 0.64, 0.66], 0.8, 0.35)}${material('Steel', [0.6, 0.63, 0.66], 0.7, 0.45)}${material('Concrete', [0.55, 0.53, 0.49], 0, 0.95)}${material('Guide', [0.94, 0.42, 0], 0, 0.6)}    }
}
`;
  face ||= png(panelFace(), FACE.w, FACE.h);
  return zipStored([{ name: 'roof.usda', data: Buffer.from(text) }, { name: 'textures/panel.png', data: face }]);
}
