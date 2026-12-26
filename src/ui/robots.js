// Loads bundled robots and user-imported ones.
import { analyzeDesign } from '../sim/robotSpec.js';
import { checkControllerSource } from '../sim/check.js';

const base = new URL('../../robots/', import.meta.url);
const get = async (path, as) => {
  const res = await fetch(new URL(path, base), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res[as]();
};

export async function loadBundled() {
  const ids = (await get('index.json', 'json')).robots;
  const robots = [], errors = [];
  await Promise.all(ids.map(async (id, order) => {
    try {
      const [design, source] = await Promise.all([get(`${id}/robot.json`, 'json'), get(`${id}/controller.js`, 'text')]);
      const problems = checkControllerSource(source);
      if (problems.length) throw new Error(problems.join('; '));
      const mod = await import(new URL(`${id}/controller.js`, base).href);
      robots.push({ id, order, design, factory: mod.default, spec: analyzeDesign(design) });
    } catch (e) { errors.push(`Robot "${id}": ${e.message}`); }
  }));
  robots.sort((a, b) => a.order - b.order);
  return { robots, errors };
}

export async function importFiles(files) {
  const json = files.find((f) => f.name.endsWith('.json')), js = files.find((f) => f.name.endsWith('.js'));
  if (!json) throw new Error('Select a robot.json (and optionally its controller.js).');
  const design = JSON.parse(await json.text());
  const spec = analyzeDesign(design);
  let factory = null;
  if (js) {
    const source = await js.text();
    const problems = checkControllerSource(source);
    if (problems.length) throw new Error(problems.join('\n'));
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try { factory = (await import(url)).default; } finally { URL.revokeObjectURL(url); }
  }
  return { id: `import-${design.name}`, design, factory, spec, imported: true };
}
