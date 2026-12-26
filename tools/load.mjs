import { readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function loadRobot(id) {
  const dir = id.includes('/') ? path.resolve(id) : path.join(ROOT, 'robots', id);
  const design = JSON.parse(await readFile(path.join(dir, 'robot.json'), 'utf8'));
  const source = await readFile(path.join(dir, 'controller.js'), 'utf8');
  const mod = await import(pathToFileURL(path.join(dir, 'controller.js')).href);
  return { id: path.basename(dir), dir, design, source, factory: mod.default };
}
export async function listRobots() {
  return JSON.parse(await readFile(path.join(ROOT, 'robots', 'index.json'), 'utf8')).robots;
}
