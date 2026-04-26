import { writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const US_BBOX = '24.5,-125.0,49.5,-66.9'; // south,west,north,east
const QUERY = `
[out:json][timeout:90];
(
  node["highway"="speed_camera"](${US_BBOX});
  node["traffic_signals"]["red_light_camera"="yes"](${US_BBOX});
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
  const csv = await readFile(path.join('data', 'curated-us-cameras.csv'), 'utf8');
  const lines = csv.trim().split('\n').slice(1);
  return lines.map((line) => {
    const [id, lat, lon, type] = line.split(',');
    if (!id || !lat || !lon || !type) throw new Error(`bad row: ${line}`);
    return { id, lat: Number(lat), lon: Number(lon), type: type as CameraOut['type'] };
  });
}

async function main() {
  const offline = process.env['CAMERAS_OFFLINE'] === '1';
  const osm = offline ? [] : await fetchOverpass();
  const curated = await readCurated();
  const merged = [...osm, ...curated];
  const stamp = new Date().toISOString().slice(0, 7); // YYYY-MM
  const outPath = path.join('public', 'cameras', `us-${stamp}.json`);
  await writeFile(outPath, JSON.stringify({ generatedAt: Date.now(), version: stamp, cameras: merged }));
  await writeFile(
    path.join('public', 'cameras', 'latest.json'),
    JSON.stringify({ path: `/cameras/us-${stamp}.json` }),
  );
  console.log(`Wrote ${merged.length} cameras → ${outPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
