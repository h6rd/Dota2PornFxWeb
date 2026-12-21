import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { basename, join } from 'node:path';
import vm from 'node:vm';

const year = Number(process.argv[2]) || new Date().getUTCFullYear() - 1;
const force = process.argv.includes('--force');
const root = process.cwd();
const dataDir = join(root, 'assets/data');
const out = join(dataDir, 'wrapped', `${year}.json`);

if (!force && await access(out).then(() => true, () => false)) {
  console.log(`${out} already exists`);
  process.exit(0);
}

const localFetch = async (url) => {
  const text = await readFile(join(dataDir, basename(String(url))), 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text) };
};

let collect;
const context = vm.createContext({
  window: { WRAPPED_EXPORT: (fn) => { collect = fn; } },
  document: { fonts: { ready: new Promise(() => { }) } },
  location: { hostname: 'localhost', search: `?year=${year}` },
  fetch: localFetch,
  URLSearchParams,
  AbortSignal,
  Intl,
  console,
  setTimeout,
});

vm.runInContext(await readFile(join(root, 'assets/wrapped/wrapped.js'), 'utf8'), context);

const data = await collect();
if (!data.raw.downloads || !data.stats.count) throw new Error('No downloads or no mods for this year, snapshot not saved');

await mkdir(join(dataDir, 'wrapped'), { recursive: true });
await writeFile(out, JSON.stringify(data));
console.log(`Saved ${out}`);
