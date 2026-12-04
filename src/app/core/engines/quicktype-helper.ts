/**
 * Shared quicktype-core runner for JSON-to-code engines.
 */
export async function runQuicktype(
  lang: string,
  rootName: string,
  value: Record<string, unknown> | string,
  rendererOptions: Record<string, string>,
): Promise<string> {
  const [{ quicktype }, { InputData, jsonInputForTargetLanguage }] = await Promise.all([
    import('quicktype-core/dist/esm/Run.js'),
    import('quicktype-core/dist/esm/input/Inputs.js'),
  ]);

  const sample = typeof value === 'string' ? value : JSON.stringify(value);
  const jsonInput = jsonInputForTargetLanguage(lang as any);
  await jsonInput.addSource({
    name: rootName.trim() || 'Root',
    samples: [sample],
  });

  const inputData = new InputData();
  inputData.addInput(jsonInput);

  const result = await quicktype({
    inputData,
    lang: lang as any,
    rendererOptions,
  });

  return result.lines.join('\n').trim();
}
