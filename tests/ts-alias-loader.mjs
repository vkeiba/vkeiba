import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC_ROOT = path.resolve(process.cwd(), 'src');
const NEXT_SERVER_PATH = path.resolve(process.cwd(), 'node_modules/next/server.js');

function resolveFileWithExtension(absPath) {
  const candidates = [
    absPath,
    `${absPath}.ts`,
    `${absPath}.tsx`,
    `${absPath}.js`,
    path.join(absPath, 'index.ts'),
    path.join(absPath, 'index.tsx'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return pathToFileURL(c).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server' && fs.existsSync(NEXT_SERVER_PATH)) {
      return { url: pathToFileURL(NEXT_SERVER_PATH).href, shortCircuit: true };
    }

    if (specifier.startsWith('@/')) {
      const target = path.join(SRC_ROOT, specifier.slice(2));
      const resolvedUrl = resolveFileWithExtension(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = path.resolve(parentDir, specifier);
      const resolvedUrl = resolveFileWithExtension(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },
});
