import { runQuicktype } from './quicktype-helper';

export interface JsonToCsharpOptions {
  rootName?: string;
  namespace?: string;
  arrayType?: 'list' | 'array';
}

export async function convertJsonToCsharp(
  nameOrOptions: string | JsonToCsharpOptions,
  value: Record<string, unknown> | string
): Promise<string> {
  const rootName = typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions.rootName || 'Root');
  const namespace = typeof nameOrOptions === 'object' && nameOrOptions.namespace ? nameOrOptions.namespace : 'Workbench.Models';
  const arrayType = typeof nameOrOptions === 'object' && nameOrOptions.arrayType ? nameOrOptions.arrayType : 'list';

  return runQuicktype('csharp', rootName, value, {
    'just-types': 'true',
    'csharp-version': '6',
    namespace: namespace.trim() || 'Workbench.Models',
    'array-type': arrayType === 'array' ? 'array' : 'list',
  });
}
