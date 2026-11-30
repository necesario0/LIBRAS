// Resolve hook for test/register.mjs. A relative import that names no file
// ("../api/client") tries ".ts" and "/index.ts", as Metro does. Every .ts file
// is an ES module: the app's package.json cannot say "type": "module", because
// Metro loads its config files as CommonJS.
export async function resolve(specifier, context, nextResolve) {
  const resolved = await resolveTs(specifier, context, nextResolve);
  return resolved.url.endsWith(".ts") ? { ...resolved, format: "module-typescript" } : resolved;
}

async function resolveTs(specifier, context, nextResolve) {
  if (!specifier.startsWith(".") || /\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(specifier, context);
  for (const candidate of [`${specifier}.ts`, `${specifier}/index.ts`]) {
    try {
      return await nextResolve(candidate, context);
    } catch {
      // Try the next one.
    }
  }
  return nextResolve(specifier, context);
}
