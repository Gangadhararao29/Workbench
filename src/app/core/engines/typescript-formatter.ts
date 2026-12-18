export async function formatTypescript(source: string): Promise<string> {
  const [prettierMod, tsPluginMod, estreePluginMod] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/typescript'),
    import('prettier/plugins/estree'),
  ]);
  const format = prettierMod.format ?? prettierMod.default?.format;
  const tsPlugin = (tsPluginMod.default ?? tsPluginMod) as any;
  const estreePlugin = (estreePluginMod.default ?? estreePluginMod) as any;
  return format(source, {
    parser: 'typescript',
    plugins: [tsPlugin, estreePlugin],
  });
}
