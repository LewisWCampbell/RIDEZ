import { writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const LA_OC_BBOX = '33.34,-118.95,34.85,-117.41'; // LA County + Orange County, south,west,north,east
const QUERY = `
[out:json][timeout:90];
(
  node["highway"="speed_camera"](${LA_OC_BBOX});
  node["traffic_signals"]["red_light_camera"="yes"](${LA_OC_BBOX});
);
out body;
`;

type OverpassNode = { id: number; lat: number; lon: number; tags?: Record<string, string> };
type OverpassResponse = { elements: OverpassNode[] };
type CameraOut = { id: string; lat: number; lon: number; type: 'speed' | 'red_light' };

async function fetchOverpass(): Promise<CameraOut[]> {
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    body: 'data=' + encodeURIComponent(QUERY),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (!res.ok) throw new Error(`Overpass returned ${res.status}`);
  const json = (await res.json()) as OverpassResponse;
  return json.elements.map((n) => ({
    id: `osm-${n.id}`,
    lat: n.lat,
    lon: n.lon,
    type: n.tags?.['highway'] === 'speed_camera' ? 'speed' : 'red_light',
  }));
}

async function readCurated(): Promise<CameraOut[]> {
  const csv = await readFile(path.join('data', 'curated-la-oc-cameras.csv'), 'utf8');
  const lines = csv.trim().split('\n').slice(1);
  return lines.map((line) => {
    const fields = line.split(',');
    if (fields.length !== 4) throw new Error(`bad row (expected 4 fields): ${line}`);
    const [id, lat, lon, type] = fields;
    if (!id || !lat || !lon || !type) throw new Error(`bad row (empty field): ${line}`);
    if (type !== 'speed' && type !== 'red_light') {
      throw new Error(`bad row (invalid type "${type}"): ${line}`);
    }
    const latNum = Number(lat);
    const lonNum = Number(lon);
    if (Number.isNaN(latNum) || Number.isNaN(lonNum)) {
      throw new Error(`bad row (non-numeric lat/lon): ${line}`);
    }
    return { id, lat: latNum, lon: lonNum, type };
  });
}

async function main() {
  const offline = process.env['CAMERAS_OFFLINE'] === '1';
  const osm = offline ? [] : await fetchOverpass();
  const curated = await readCurated();
  const merged = [...osm, ...curated];
  const stamp = new Date().toISOString().slice(0, 7); // YYYY-MM
  const outPath = path.join('public', 'cameras', `la-oc-${stamp}.json`);
  await writeFile(outPath, JSON.stringify({ generatedAt: Date.now(), version: stamp, cameras: merged }));
  await writeFile(
    path.join('public', 'cameras', 'latest.json'),
    JSON.stringify({ path: `/cameras/la-oc-${stamp}.json` }),
  );
  console.log(`Wrote ${merged.length} cameras → ${outPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
