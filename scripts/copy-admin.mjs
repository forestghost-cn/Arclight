import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = path.join(root, 'apps/admin/out');
const to = path.join(root, 'apps/api/dist/public');

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
await cp(from, to, { recursive: true });
console.log(`Copied admin export → ${path.relative(root, to)}`);
