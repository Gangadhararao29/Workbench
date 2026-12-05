import { formatTypescript } from './typescript-formatter';
import { runQuicktype } from './quicktype-helper';

export interface JsonToTypescriptOptions {
  rootName?: string;
  asType?: boolean;
}

export async function convertJsonToTypescript(
  nameOrOptions: string | JsonToTypescriptOptions,
  value: Record<string, unknown> | string,
  asTypeLegacy?: boolean,
): Promise<string> {
  const rootName =
    typeof nameOrOptions === 'string' ? nameOrOptions : nameOrOptions.rootName || 'Root';
  const asType =
    typeof nameOrOptions === 'string' ? Boolean(asTypeLegacy) : Boolean(nameOrOptions.asType);

  const rawCode = await runQuicktype('typescript', rootName, value, {
    'just-types': 'true',
    ...(asType ? { 'prefer-types': 'true' } : {}),
  });

  return formatTypescript(rawCode);
}
