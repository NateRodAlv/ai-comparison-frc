// Static fairness check for robot code. This is a lint, NOT a security sandbox:
// read code from people you don't trust before running it.
const BANNED = [
  [/\bimport\b/, 'import (controllers must be a single self-contained file)'],
  [/\b(window|document|globalThis|localStorage|sessionStorage|indexedDB|navigator)\b/, 'browser globals'],
  [/\b(fetch|XMLHttpRequest|WebSocket|Worker|require|process)\b/, 'network / system access'],
  [/\b(eval|Function)\b/, 'dynamic code evaluation'],
  [/\bMath\s*\.\s*random\b/, 'Math.random (use api.random() so matches are reproducible)'],
  [/\bDate\b|\bperformance\b/, 'wall-clock time (use api.time())'],
  [/\b(__proto__|constructor|prototype)\b/, 'prototype access'],
];
export function checkControllerSource(src) {
  const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, '""');
  const problems = BANNED.filter(([re]) => re.test(code)).map(([, why]) => `Not allowed in robot code: ${why}`);
  if (!/export\s+default/.test(code)) problems.push('controller.js needs "export default function createController() { ... }"');
  return problems;
}
