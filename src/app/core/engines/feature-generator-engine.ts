import { camelCase, pascalCase, pluralize, kebabCase } from './code-naming';

export type ArchitectureStyle = 'clean' | 'vertical-slice' | 'n-tier' | 'minimal-api';

export interface FeatureProperty {
  name: string;
  type: string;
  required?: boolean;
  maxLength?: number;
}

export interface FeatureGeneratorOptions {
  architectureStyle?: ArchitectureStyle;
  properties?: FeatureProperty[];
  includeEntity?: boolean;
  includeDto?: boolean;
  includeRequestResponse?: boolean;
  includeRepositoryInterface?: boolean;
  includeRepository?: boolean;
  includeServiceInterface?: boolean;
  includeService?: boolean;
  includeController?: boolean;
  includeValidator?: boolean;
  includeMapping?: boolean;
  includeConfiguration?: boolean;
  includeTests?: boolean;
  includeFrontend?: boolean;
  frontendFramework?: 'angular' | 'react' | 'vue';
}

export interface GeneratedFile {
  fileName: string;
  folder?: string;
  path?: string;
  language?: 'csharp' | 'typescript';
  content: string;
}

export class FeatureGeneratorValidationError extends Error {}

const ARCHITECTURE_STYLES = new Set<ArchitectureStyle>([
  'clean',
  'vertical-slice',
  'n-tier',
  'minimal-api',
]);
const FEATURE_PROPERTY_TYPES = new Set([
  'string',
  'int',
  'long',
  'decimal',
  'double',
  'bool',
  'Guid',
  'DateTime',
]);
const CSHARP_RESERVED_WORDS = new Set([
  'abstract',
  'as',
  'base',
  'bool',
  'break',
  'byte',
  'case',
  'catch',
  'char',
  'checked',
  'class',
  'const',
  'continue',
  'decimal',
  'default',
  'delegate',
  'do',
  'double',
  'else',
  'enum',
  'event',
  'explicit',
  'extern',
  'false',
  'finally',
  'fixed',
  'float',
  'for',
  'foreach',
  'goto',
  'if',
  'implicit',
  'in',
  'int',
  'interface',
  'internal',
  'is',
  'lock',
  'long',
  'namespace',
  'new',
  'null',
  'object',
  'operator',
  'out',
  'override',
  'params',
  'private',
  'protected',
  'public',
  'readonly',
  'ref',
  'return',
  'sbyte',
  'sealed',
  'short',
  'sizeof',
  'stackalloc',
  'static',
  'string',
  'struct',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'uint',
  'ulong',
  'unchecked',
  'unsafe',
  'ushort',
  'using',
  'virtual',
  'void',
  'volatile',
  'while',
]);

function normalizeNamespace(namespace: string): string {
  return (namespace.trim() || 'MyApp')
    .split('.')
    .map((segment) => {
      const cleaned = segment.replace(/[^a-zA-Z0-9_]/g, '');
      let identifier = /^[a-zA-Z_]/.test(cleaned) ? cleaned : `_${cleaned}`;
      if (CSHARP_RESERVED_WORDS.has(identifier)) identifier += 'Namespace';
      return identifier;
    })
    .join('.');
}

function normalizeFeatureProperty(value: unknown): FeatureProperty | null {
  if (!value || typeof value !== 'object') {
    throw new FeatureGeneratorValidationError('Each entity property must be an object.');
  }

  const property = value as Record<string, unknown>;
  const name = property['name'];
  if (typeof name !== 'string') {
    throw new FeatureGeneratorValidationError('Each entity property must have a string name.');
  }
  if (!name.trim()) return null;

  const rawType = property['type'];
  if (typeof rawType !== 'string') {
    throw new FeatureGeneratorValidationError(`Property "${name}" must have a supported C# type.`);
  }
  const type = rawType.trim();
  const baseType = type.endsWith('?') ? type.slice(0, -1) : type;
  if (!FEATURE_PROPERTY_TYPES.has(baseType)) {
    throw new FeatureGeneratorValidationError(
      `Unsupported C# type "${type}" for property "${name}".`,
    );
  }

  const required = property['required'];
  if (required !== undefined && typeof required !== 'boolean') {
    throw new FeatureGeneratorValidationError(`Property "${name}" has an invalid required setting.`);
  }

  const rawMaxLength = property['maxLength'];
  if (
    rawMaxLength !== undefined &&
    (typeof rawMaxLength !== 'number' ||
      !Number.isSafeInteger(rawMaxLength) ||
      rawMaxLength < 1 ||
      rawMaxLength > 2_147_483_647)
  ) {
    throw new FeatureGeneratorValidationError(`Property "${name}" has an invalid maximum length.`);
  }

  return {
    name: pascalCase(name, 'Property'),
    type,
    required: required ?? !type.endsWith('?'),
    maxLength: rawMaxLength,
  };
}

interface ResolvedLayout {
  entityFolder: string;
  entityNs: string;
  dtoFolder: string;
  dtoNs: string;
  contractsFolder: string;
  contractsNs: string;
  serviceInterfaceFolder: string;
  serviceInterfaceNs: string;
  serviceFolder: string;
  serviceNs: string;
  repoInterfaceFolder: string;
  repoInterfaceNs: string;
  repoFolder: string;
  repoNs: string;
  validatorFolder: string;
  validatorNs: string;
  mappingFolder: string;
  mappingNs: string;
  configFolder: string;
  configNs: string;
  controllerFolder: string;
  controllerNs: string;
  testFolder: string;
  testNs: string;
  frontendFolder: string;
}

function resolveLayout(
  style: ArchitectureStyle,
  ns: string,
  name: string,
  plural: string,
): ResolvedLayout {
  switch (style) {
    case 'vertical-slice': {
      const baseFolder = `Features/${plural}`;
      const baseNs = `${ns}.Features.${plural}`;
      return {
        entityFolder: `${baseFolder}/Domain`,
        entityNs: `${baseNs}.Domain`,
        dtoFolder: `${baseFolder}/Models`,
        dtoNs: `${baseNs}.Models`,
        contractsFolder: `${baseFolder}/Contracts`,
        contractsNs: `${baseNs}.Contracts`,
        serviceInterfaceFolder: `${baseFolder}/Services`,
        serviceInterfaceNs: `${baseNs}.Services`,
        serviceFolder: `${baseFolder}/Services`,
        serviceNs: `${baseNs}.Services`,
        repoInterfaceFolder: `${baseFolder}/Data`,
        repoInterfaceNs: `${baseNs}.Data`,
        repoFolder: `${baseFolder}/Data`,
        repoNs: `${baseNs}.Data`,
        validatorFolder: `${baseFolder}/Validators`,
        validatorNs: `${baseNs}.Validators`,
        mappingFolder: `${baseFolder}/Mappings`,
        mappingNs: `${baseNs}.Mappings`,
        configFolder: `${baseFolder}/Data`,
        configNs: `${baseNs}.Data`,
        controllerFolder: `${baseFolder}/Endpoints`,
        controllerNs: `${baseNs}.Endpoints`,
        testFolder: `Tests/${plural}`,
        testNs: `${ns}.Tests.${plural}`,
        frontendFolder: `Client/${name.toLowerCase()}`,
      };
    }
    case 'n-tier':
      return {
        entityFolder: 'Models/Entities',
        entityNs: `${ns}.Models.Entities`,
        dtoFolder: 'Models/DTOs',
        dtoNs: `${ns}.Models.DTOs`,
        contractsFolder: 'Models/Contracts',
        contractsNs: `${ns}.Models.Contracts`,
        serviceInterfaceFolder: 'Services/Interfaces',
        serviceInterfaceNs: `${ns}.Services.Interfaces`,
        serviceFolder: 'Services',
        serviceNs: `${ns}.Services`,
        repoInterfaceFolder: 'Repositories/Interfaces',
        repoInterfaceNs: `${ns}.Repositories.Interfaces`,
        repoFolder: 'Repositories',
        repoNs: `${ns}.Repositories`,
        validatorFolder: 'Validators',
        validatorNs: `${ns}.Validators`,
        mappingFolder: 'Mappings',
        mappingNs: `${ns}.Mappings`,
        configFolder: 'Data/Configurations',
        configNs: `${ns}.Data.Configurations`,
        controllerFolder: 'Controllers',
        controllerNs: `${ns}.Controllers`,
        testFolder: `Tests/${plural}`,
        testNs: `${ns}.Tests.${plural}`,
        frontendFolder: `ClientApp/${name.toLowerCase()}`,
      };
    case 'minimal-api':
      return {
        entityFolder: 'Entities',
        entityNs: `${ns}.Entities`,
        dtoFolder: 'DTOs',
        dtoNs: `${ns}.DTOs`,
        contractsFolder: 'Contracts',
        contractsNs: `${ns}.Contracts`,
        serviceInterfaceFolder: 'Services',
        serviceInterfaceNs: `${ns}.Services`,
        serviceFolder: 'Services',
        serviceNs: `${ns}.Services`,
        repoInterfaceFolder: 'Data',
        repoInterfaceNs: `${ns}.Data`,
        repoFolder: 'Data',
        repoNs: `${ns}.Data`,
        validatorFolder: 'Validators',
        validatorNs: `${ns}.Validators`,
        mappingFolder: 'Mappings',
        mappingNs: `${ns}.Mappings`,
        configFolder: 'Data/Configurations',
        configNs: `${ns}.Data.Configurations`,
        controllerFolder: 'Endpoints',
        controllerNs: `${ns}.Endpoints`,
        testFolder: 'Tests',
        testNs: `${ns}.Tests`,
        frontendFolder: `Client/${name.toLowerCase()}`,
      };
    case 'clean':
    default:
      return {
        entityFolder: `src/${ns}.Domain/Entities`,
        entityNs: `${ns}.Domain`,
        dtoFolder: `src/${ns}.Application/DTOs`,
        dtoNs: `${ns}.Application`,
        contractsFolder: `src/${ns}.Application/Contracts/${plural}`,
        contractsNs: `${ns}.Application`,
        serviceInterfaceFolder: `src/${ns}.Application/Interfaces`,
        serviceInterfaceNs: `${ns}.Application`,
        serviceFolder: `src/${ns}.Application/Services`,
        serviceNs: `${ns}.Application`,
        repoInterfaceFolder: `src/${ns}.Domain/Interfaces`,
        repoInterfaceNs: `${ns}.Domain`,
        repoFolder: `src/${ns}.Infrastructure/Repositories`,
        repoNs: `${ns}.Infrastructure`,
        validatorFolder: `src/${ns}.Application/Validators`,
        validatorNs: `${ns}.Application`,
        mappingFolder: `src/${ns}.Application/Mappings`,
        mappingNs: `${ns}.Application`,
        configFolder: `src/${ns}.Infrastructure/Configurations`,
        configNs: `${ns}.Infrastructure`,
        controllerFolder: `src/${ns}.Api/Controllers`,
        controllerNs: `${ns}.Api`,
        testFolder: `tests/${ns}.UnitTests/${plural}`,
        testNs: `${ns}.UnitTests.${plural}`,
        frontendFolder: `client/src/app/features/${name.toLowerCase()}`,
      };
  }
}

function defaultCSharpInit(type: string, required?: boolean): string {
  const clean = type.trim();
  if (clean === 'string' && required !== false) return ' = string.Empty;';
  return '';
}

function mapCsharpTypeToTs(type: string): string {
  const base = type.replace(/\?$/, '').trim().toLowerCase();
  if (['int', 'long', 'short', 'byte', 'decimal', 'double', 'float'].includes(base)) return 'number';
  if (['bool', 'boolean'].includes(base)) return 'boolean';
  return 'string';
}

function sampleCsharpValue(prop: FeatureProperty): string {
  const base = prop.type.replace(/\?$/, '').trim().toLowerCase();
  if (base === 'int' || base === 'long' || base === 'short') return '1';
  if (base === 'decimal') return '19.99m';
  if (base === 'double' || base === 'float') return '19.99';
  if (base === 'bool' || base === 'boolean') return 'true';
  if (base === 'guid') return 'Guid.NewGuid()';
  if (base === 'datetime' || base === 'datetimeoffset') return 'DateTime.UtcNow';
  return `"Sample ${prop.name}"`;
}

export function generateFeatureFiles(
  feature: string,
  namespace = 'MyApp',
  options: FeatureGeneratorOptions = {},
): GeneratedFile[] {
  if (typeof feature !== 'string' || typeof namespace !== 'string') {
    throw new FeatureGeneratorValidationError('Feature and namespace must be strings.');
  }
  if (
    options.architectureStyle !== undefined &&
    !ARCHITECTURE_STYLES.has(options.architectureStyle)
  ) {
    throw new FeatureGeneratorValidationError('Choose a supported architecture style.');
  }

  const ns = normalizeNamespace(namespace);
  const name = pascalCase(feature, 'Feature');
  const plural = pluralize(name);
  const routeSlug = kebabCase(plural);
  const style: ArchitectureStyle = options.architectureStyle ?? 'clean';
  const layout = resolveLayout(style, ns, name, plural);

  if (options.properties !== undefined && !Array.isArray(options.properties)) {
    throw new FeatureGeneratorValidationError('Entity properties must be an array.');
  }
  const props: FeatureProperty[] =
    options.properties && options.properties.length > 0
      ? options.properties
          .map(normalizeFeatureProperty)
          .filter((property): property is FeatureProperty => property !== null)
      : [{ name: 'Name', type: 'string', required: true, maxLength: 200 }];

  const files: GeneratedFile[] = [];
  const pushFile = (
    folder: string,
    fileName: string,
    content: string,
    language: 'csharp' | 'typescript' = 'csharp',
  ) => {
    files.push({
      fileName,
      folder,
      path: folder ? `${folder}/${fileName}` : fileName,
      language,
      content,
    });
  };

  const includeEntity = options.includeEntity ?? true;
  const includeDto = options.includeDto ?? true;
  const includeRequestResponse = options.includeRequestResponse ?? false;
  const includeRepository = options.includeRepository ?? true;
  const includeRepositoryInterface = options.includeRepositoryInterface ?? includeRepository;
  const includeService = options.includeService ?? true;
  const includeServiceInterface = options.includeServiceInterface ?? false;
  const includeController = options.includeController ?? true;
  const includeValidator = options.includeValidator ?? false;
  const includeMapping = options.includeMapping ?? false;
  const includeConfiguration = options.includeConfiguration ?? true;
  const includeTests = options.includeTests ?? false;
  const includeFrontend = options.includeFrontend ?? true;
  const frontendFramework = options.frontendFramework ?? 'angular';

  const dtoCtorParams = props.map((p) => `${p.type} ${p.name}`).join(', ');
  const dtoPropArgs = props.map((p) => `entity.${p.name}`).join(', ');
  const createdPropArgs = props.map((p) => `created.${p.name}`).join(', ');
  const assignFromDto = props.map((p) => `        ${p.name} = dto.${p.name}`).join(',\n');
  const updateFromDto = props.map((p) => `        entity.${p.name} = dto.${p.name};`).join('\n');

  const serviceRefType = includeServiceInterface ? `I${name}Service` : `${name}Service`;

  if (includeEntity) {
    const propLines = props
      .map((p) => `    public ${p.type} ${p.name} { get; set; }${defaultCSharpInit(p.type, p.required)}`)
      .join('\n');
    pushFile(
      layout.entityFolder,
      `${name}.cs`,
      `namespace ${layout.entityNs};\n\npublic sealed class ${name}\n{\n    public int Id { get; set; }\n${propLines}\n}`,
    );
  }

  if (includeDto) {
    pushFile(
      layout.dtoFolder,
      `${name}Dto.cs`,
      `namespace ${layout.dtoNs};\n\npublic sealed record ${name}Dto(int Id, ${dtoCtorParams});\npublic sealed record Create${name}Dto(${dtoCtorParams});\npublic sealed record Update${name}Dto(${dtoCtorParams});`,
    );
  }

  if (includeRequestResponse) {
    pushFile(
      layout.contractsFolder,
      `${name}Contracts.cs`,
      `namespace ${layout.contractsNs};\n\npublic sealed record Create${name}Request(${dtoCtorParams});\npublic sealed record Update${name}Request(${dtoCtorParams});\npublic sealed record ${name}Response(int Id, ${dtoCtorParams});`,
    );
  }

  if (includeRepositoryInterface) {
    const usings = layout.repoInterfaceNs === layout.entityNs ? '' : `using ${layout.entityNs};\n\n`;
    pushFile(
      layout.repoInterfaceFolder,
      `I${name}Repository.cs`,
      `${usings}namespace ${layout.repoInterfaceNs};\n\npublic interface I${name}Repository\n{\n    Task<IReadOnlyList<${name}>> GetAllAsync(CancellationToken cancellationToken = default);\n    Task<${name}?> GetByIdAsync(int id, CancellationToken cancellationToken = default);\n    Task<${name}> AddAsync(${name} entity, CancellationToken cancellationToken = default);\n    Task UpdateAsync(${name} entity, CancellationToken cancellationToken = default);\n    Task<bool> DeleteAsync(int id, CancellationToken cancellationToken = default);\n}`,
    );
  }

  if (includeRepository) {
    const usingList = Array.from(
      new Set([
        'Microsoft.EntityFrameworkCore',
        ...(layout.repoNs !== layout.entityNs ? [layout.entityNs] : []),
        ...(layout.repoNs !== layout.repoInterfaceNs ? [layout.repoInterfaceNs] : []),
      ]),
    )
      .map((u) => `using ${u};`)
      .join('\n');

    pushFile(
      layout.repoFolder,
      `${name}Repository.cs`,
      `${usingList}\n\nnamespace ${layout.repoNs};\n\npublic sealed class ${name}Repository(${ns}DbContext dbContext) : I${name}Repository\n{\n    public async Task<IReadOnlyList<${name}>> GetAllAsync(CancellationToken cancellationToken = default) =>\n        await dbContext.Set<${name}>().AsNoTracking().ToListAsync(cancellationToken);\n\n    public async Task<${name}?> GetByIdAsync(int id, CancellationToken cancellationToken = default) =>\n        await dbContext.Set<${name}>().AsNoTracking().FirstOrDefaultAsync(entity => entity.Id == id, cancellationToken);\n\n    public async Task<${name}> AddAsync(${name} entity, CancellationToken cancellationToken = default)\n    {\n        await dbContext.Set<${name}>().AddAsync(entity, cancellationToken);\n        await dbContext.SaveChangesAsync(cancellationToken);\n        return entity;\n    }\n\n    public async Task UpdateAsync(${name} entity, CancellationToken cancellationToken = default)\n    {\n        dbContext.Set<${name}>().Update(entity);\n        await dbContext.SaveChangesAsync(cancellationToken);\n    }\n\n    public async Task<bool> DeleteAsync(int id, CancellationToken cancellationToken = default)\n    {\n        var entity = await dbContext.Set<${name}>().FindAsync([id], cancellationToken);\n        if (entity is null) return false;\n\n        dbContext.Set<${name}>().Remove(entity);\n        await dbContext.SaveChangesAsync(cancellationToken);\n        return true;\n    }\n}`,
    );
  }

  if (includeServiceInterface) {
    const usingDto = layout.serviceInterfaceNs === layout.dtoNs ? '' : `using ${layout.dtoNs};\n\n`;
    pushFile(
      layout.serviceInterfaceFolder,
      `I${name}Service.cs`,
      `${usingDto}namespace ${layout.serviceInterfaceNs};\n\npublic interface I${name}Service\n{\n    Task<IReadOnlyList<${name}Dto>> GetAllAsync(CancellationToken cancellationToken = default);\n    Task<${name}Dto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);\n    Task<${name}Dto> CreateAsync(Create${name}Dto dto, CancellationToken cancellationToken = default);\n    Task<${name}Dto?> UpdateAsync(int id, Update${name}Dto dto, CancellationToken cancellationToken = default);\n    Task<bool> DeleteAsync(int id, CancellationToken cancellationToken = default);\n}`,
    );
  }

  if (includeService) {
    const usingList = Array.from(
      new Set([
        ...(layout.serviceNs !== layout.entityNs ? [layout.entityNs] : []),
        ...(layout.serviceNs !== layout.repoInterfaceNs ? [layout.repoInterfaceNs] : []),
        ...(layout.serviceNs !== layout.dtoNs ? [layout.dtoNs] : []),
        ...(includeServiceInterface && layout.serviceNs !== layout.serviceInterfaceNs
          ? [layout.serviceInterfaceNs]
          : []),
      ]),
    )
      .map((u) => `using ${u};`)
      .join('\n');
    const usingBlock = usingList ? `${usingList}\n\n` : '';
    const implementsClause = includeServiceInterface ? ` : I${name}Service` : '';

    pushFile(
      layout.serviceFolder,
      `${name}Service.cs`,
      `${usingBlock}namespace ${layout.serviceNs};\n\npublic sealed class ${name}Service(I${name}Repository repository)${implementsClause}\n{\n    public async Task<IReadOnlyList<${name}Dto>> GetAllAsync(CancellationToken cancellationToken = default)\n    {\n        var entities = await repository.GetAllAsync(cancellationToken);\n        return entities.Select(entity => new ${name}Dto(entity.Id, ${dtoPropArgs})).ToList();\n    }\n\n    public async Task<${name}Dto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)\n    {\n        var entity = await repository.GetByIdAsync(id, cancellationToken);\n        return entity is null ? null : new ${name}Dto(entity.Id, ${dtoPropArgs});\n    }\n\n    public async Task<${name}Dto> CreateAsync(Create${name}Dto dto, CancellationToken cancellationToken = default)\n    {\n        var entity = new ${name}\n        {\n${assignFromDto}\n        };\n        var created = await repository.AddAsync(entity, cancellationToken);\n        return new ${name}Dto(created.Id, ${createdPropArgs});\n    }\n\n    public async Task<${name}Dto?> UpdateAsync(int id, Update${name}Dto dto, CancellationToken cancellationToken = default)\n    {\n        var entity = await repository.GetByIdAsync(id, cancellationToken);\n        if (entity is null) return null;\n\n${updateFromDto}\n        await repository.UpdateAsync(entity, cancellationToken);\n        return new ${name}Dto(entity.Id, ${dtoPropArgs});\n    }\n\n    public async Task<bool> DeleteAsync(int id, CancellationToken cancellationToken = default) =>\n        await repository.DeleteAsync(id, cancellationToken);\n}`,
    );
  }

  if (includeValidator) {
    const usingDto = layout.validatorNs === layout.dtoNs ? '' : `using ${layout.dtoNs};\n`;
    const rules = props
      .map((p) => {
        const checks: string[] = [];
        if (p.type === 'string' && p.required !== false) checks.push('.NotEmpty()');
        if (p.type === 'string' && p.maxLength) checks.push(`.MaximumLength(${p.maxLength})`);
        if (['int', 'decimal', 'double'].includes(p.type) && p.required) {
          checks.push('.GreaterThanOrEqualTo(0)');
        }
        return checks.length
          ? `        RuleFor(x => x.${p.name})${checks.join('')};`
          : `        // RuleFor(x => x.${p.name});`;
      })
      .join('\n');

    pushFile(
      layout.validatorFolder,
      `Create${name}DtoValidator.cs`,
      `using FluentValidation;\n${usingDto}\nnamespace ${layout.validatorNs};\n\npublic sealed class Create${name}DtoValidator : AbstractValidator<Create${name}Dto>\n{\n    public Create${name}DtoValidator()\n    {\n${rules}\n    }\n}`,
    );
  }

  if (includeMapping) {
    const usingList = Array.from(
      new Set([
        ...(layout.mappingNs !== layout.entityNs ? [layout.entityNs] : []),
        ...(layout.mappingNs !== layout.dtoNs ? [layout.dtoNs] : []),
      ]),
    )
      .map((u) => `using ${u};`)
      .join('\n');
    const usingBlock = usingList ? `${usingList}\n\n` : '';
    pushFile(
      layout.mappingFolder,
      `${name}Mappings.cs`,
      `${usingBlock}namespace ${layout.mappingNs};\n\npublic static class ${name}Mappings\n{\n    public static ${name}Dto ToDto(this ${name} entity) =>\n        new(entity.Id, ${dtoPropArgs});\n\n    public static ${name} ToEntity(this Create${name}Dto dto) =>\n        new()\n        {\n${assignFromDto}\n        };\n}`,
    );
  }

  if (includeController) {
    if (style === 'minimal-api') {
      const usingList = Array.from(
        new Set([
          'Microsoft.AspNetCore.Http.HttpResults',
          ...(layout.controllerNs !== layout.dtoNs ? [layout.dtoNs] : []),
          ...(layout.controllerNs !== layout.serviceNs ? [layout.serviceNs] : []),
        ]),
      )
        .map((u) => `using ${u};`)
        .join('\n');
      pushFile(
        layout.controllerFolder,
        `${name}Endpoints.cs`,
        `${usingList}\n\nnamespace ${layout.controllerNs};\n\npublic static class ${name}Endpoints\n{\n    public static IEndpointRouteBuilder Map${name}Endpoints(this IEndpointRouteBuilder app)\n    {\n        var group = app.MapGroup("/api/${routeSlug}").WithTags("${plural}");\n\n        group.MapGet("/", (${serviceRefType} service, CancellationToken ct) =>\n            service.GetAllAsync(ct));\n\n        group.MapGet("/{id:int}", async (int id, ${serviceRefType} service, CancellationToken ct) =>\n            await service.GetByIdAsync(id, ct) is { } dto ? Results.Ok(dto) : Results.NotFound());\n\n        group.MapPost("/", async (Create${name}Dto dto, ${serviceRefType} service, CancellationToken ct) =>\n        {\n            var created = await service.CreateAsync(dto, ct);\n            return Results.Created($"/api/${routeSlug}/{created.Id}", created);\n        });\n\n        group.MapPut("/{id:int}", async (int id, Update${name}Dto dto, ${serviceRefType} service, CancellationToken ct) =>\n            await service.UpdateAsync(id, dto, ct) is { } updated ? Results.Ok(updated) : Results.NotFound());\n\n        group.MapDelete("/{id:int}", async (int id, ${serviceRefType} service, CancellationToken ct) =>\n            await service.DeleteAsync(id, ct) ? Results.NoContent() : Results.NotFound());\n\n        return app;\n    }\n}`,
      );
    } else {
      const usingList = Array.from(
        new Set([
          'Microsoft.AspNetCore.Mvc',
          ...(layout.controllerNs !== layout.dtoNs ? [layout.dtoNs] : []),
          ...(layout.controllerNs !== layout.serviceNs ? [layout.serviceNs] : []),
          ...(includeServiceInterface && layout.controllerNs !== layout.serviceInterfaceNs
            ? [layout.serviceInterfaceNs]
            : []),
        ]),
      )
        .map((u) => `using ${u};`)
        .join('\n');
      pushFile(
        layout.controllerFolder,
        `${name}Controller.cs`,
        `${usingList}\n\nnamespace ${layout.controllerNs};\n\n[ApiController]\n[Route("api/${routeSlug}")]\npublic sealed class ${name}Controller(${serviceRefType} service) : ControllerBase\n{\n    [HttpGet]\n    public Task<IReadOnlyList<${name}Dto>> GetAll(CancellationToken cancellationToken) =>\n        service.GetAllAsync(cancellationToken);\n\n    [HttpGet("{id:int}")]\n    public async Task<ActionResult<${name}Dto>> GetById(int id, CancellationToken cancellationToken)\n    {\n        var result = await service.GetByIdAsync(id, cancellationToken);\n        return result is null ? NotFound() : Ok(result);\n    }\n\n    [HttpPost]\n    public async Task<ActionResult<${name}Dto>> Create([FromBody] Create${name}Dto dto, CancellationToken cancellationToken)\n    {\n        var result = await service.CreateAsync(dto, cancellationToken);\n        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);\n    }\n\n    [HttpPut("{id:int}")]\n    public async Task<ActionResult<${name}Dto>> Update(int id, [FromBody] Update${name}Dto dto, CancellationToken cancellationToken)\n    {\n        var result = await service.UpdateAsync(id, dto, cancellationToken);\n        return result is null ? NotFound() : Ok(result);\n    }\n\n    [HttpDelete("{id:int}")]\n    public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken)\n    {\n        var deleted = await service.DeleteAsync(id, cancellationToken);\n        return deleted ? NoContent() : NotFound();\n    }\n}`,
      );
    }
  }

  if (includeConfiguration) {
    const propConfigs = props
      .map((p) => {
        const chains: string[] = [];
        if (p.maxLength && p.type === 'string') chains.push(`.HasMaxLength(${p.maxLength})`);
        if (p.required !== false) chains.push('.IsRequired()');
        if (p.type === 'decimal') chains.push('.HasPrecision(18, 2)');
        return `        builder.Property(entity => entity.${p.name})${chains.join('')};`;
      })
      .join('\n');

    const usingEntity = layout.configNs === layout.entityNs ? '' : `using ${layout.entityNs};\n`;
    pushFile(
      layout.configFolder,
      `${name}Configuration.cs`,
      `using Microsoft.EntityFrameworkCore;\nusing Microsoft.EntityFrameworkCore.Metadata.Builders;\n${usingEntity}\nnamespace ${layout.configNs};\n\npublic sealed class ${name}Configuration : IEntityTypeConfiguration<${name}>\n{\n    public void Configure(EntityTypeBuilder<${name}> builder)\n    {\n        builder.HasKey(entity => entity.Id);\n${propConfigs}\n        builder.ToTable("${plural}");\n    }\n}`,
    );
  }

  if (includeTests) {
    const sampleArgs = props.map((p) => sampleCsharpValue(p)).join(', ');
    const usingList = Array.from(
      new Set([
        'NSubstitute',
        'Xunit',
        layout.entityNs,
        layout.repoInterfaceNs,
        layout.dtoNs,
        layout.serviceNs,
      ]),
    )
      .map((u) => `using ${u};`)
      .join('\n');

    pushFile(
      layout.testFolder,
      `${name}ServiceTests.cs`,
      `${usingList}\n\nnamespace ${layout.testNs};\n\npublic sealed class ${name}ServiceTests\n{\n    private readonly I${name}Repository _repository = Substitute.For<I${name}Repository>();\n    private readonly ${name}Service _sut;\n\n    public ${name}ServiceTests()\n    {\n        _sut = new ${name}Service(_repository);\n    }\n\n    [Fact]\n    public async Task GetByIdAsync_ReturnsNull_WhenEntityDoesNotExist()\n    {\n        _repository.GetByIdAsync(42, Arg.Any<CancellationToken>()).Returns((${name}?)null);\n\n        var result = await _sut.GetByIdAsync(42);\n\n        Assert.Null(result);\n    }\n\n    [Fact]\n    public async Task CreateAsync_PersistsAndReturnsDto()\n    {\n        var request = new Create${name}Dto(${sampleArgs});\n        _repository\n            .AddAsync(Arg.Any<${name}>(), Arg.Any<CancellationToken>())\n            .Returns(call =>\n            {\n                var entity = call.Arg<${name}>();\n                entity.Id = 1;\n                return entity;\n            });\n\n        var created = await _sut.CreateAsync(request);\n\n        Assert.Equal(1, created.Id);\n        await _repository.Received(1).AddAsync(Arg.Any<${name}>(), Arg.Any<CancellationToken>());\n    }\n}`,
    );
  }

  if (includeFrontend) {
    const tsProps = props
      .map((p) => `  ${camelCase(p.name)}: ${mapCsharpTypeToTs(p.type)};`)
      .join('\n');

    pushFile(
      layout.frontendFolder,
      `${name.toLowerCase()}.model.ts`,
      `export interface ${name} {\n  id: number;\n${tsProps}\n}\n\nexport type Create${name}Dto = Omit<${name}, 'id'>;\nexport type Update${name}Dto = Partial<Create${name}Dto>;`,
      'typescript',
    );

    if (frontendFramework === 'angular') {
      pushFile(
        layout.frontendFolder,
        `${name.toLowerCase()}.service.ts`,
        `import { Injectable, inject } from '@angular/core';\nimport { HttpClient } from '@angular/common/http';\nimport { Observable } from 'rxjs';\nimport { ${name}, Create${name}Dto, Update${name}Dto } from './${name.toLowerCase()}.model';\n\n@Injectable({ providedIn: 'root' })\nexport class ${name}Service {\n  private readonly http = inject(HttpClient);\n  private readonly url = '/api/${routeSlug}';\n\n  getAll(): Observable<${name}[]> {\n    return this.http.get<${name}[]>(this.url);\n  }\n\n  getById(id: number): Observable<${name}> {\n    return this.http.get<${name}>(\`\${this.url}/\${id}\`);\n  }\n\n  create(dto: Create${name}Dto): Observable<${name}> {\n    return this.http.post<${name}>(this.url, dto);\n  }\n\n  update(id: number, dto: Update${name}Dto): Observable<${name}> {\n    return this.http.put<${name}>(\`\${this.url}/\${id}\`, dto);\n  }\n\n  delete(id: number): Observable<void> {\n    return this.http.delete<void>(\`\${this.url}/\${id}\`);\n  }\n}`,
        'typescript',
      );
    } else if (frontendFramework === 'react') {
      pushFile(
        layout.frontendFolder,
        `${name.toLowerCase()}.api.ts`,
        `import { ${name}, Create${name}Dto, Update${name}Dto } from './${name.toLowerCase()}.model';\n\nconst BASE_URL = '/api/${routeSlug}';\n\nexport async function fetch${plural}(): Promise<${name}[]> {\n  const res = await fetch(BASE_URL);\n  if (!res.ok) throw new Error('Failed to fetch ${plural.toLowerCase()}');\n  return res.json();\n}\n\nexport async function fetch${name}ById(id: number): Promise<${name}> {\n  const res = await fetch(\`\${BASE_URL}/\${id}\`);\n  if (!res.ok) throw new Error('Failed to fetch ${name.toLowerCase()}');\n  return res.json();\n}\n\nexport async function create${name}(dto: Create${name}Dto): Promise<${name}> {\n  const res = await fetch(BASE_URL, {\n    method: 'POST',\n    headers: { 'Content-Type': 'application/json' },\n    body: JSON.stringify(dto),\n  });\n  if (!res.ok) throw new Error('Failed to create ${name.toLowerCase()}');\n  return res.json();\n}\n\nexport async function update${name}(id: number, dto: Update${name}Dto): Promise<${name}> {\n  const res = await fetch(\`\${BASE_URL}/\${id}\`, {\n    method: 'PUT',\n    headers: { 'Content-Type': 'application/json' },\n    body: JSON.stringify(dto),\n  });\n  if (!res.ok) throw new Error('Failed to update ${name.toLowerCase()}');\n  return res.json();\n}\n\nexport async function delete${name}(id: number): Promise<void> {\n  const res = await fetch(\`\${BASE_URL}/\${id}\`, { method: 'DELETE' });\n  if (!res.ok) throw new Error('Failed to delete ${name.toLowerCase()}');\n}`,
        'typescript',
      );

      pushFile(
        layout.frontendFolder,
        `use${plural}.ts`,
        `import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';\nimport { ${name}, Create${name}Dto, Update${name}Dto } from './${name.toLowerCase()}.model';\nimport * as api from './${name.toLowerCase()}.api';\n\nexport const ${name.toLowerCase()}Keys = {\n  all: ['${plural.toLowerCase()}'] as const,\n  lists: () => [...${name.toLowerCase()}Keys.all, 'list'] as const,\n  details: () => [...${name.toLowerCase()}Keys.all, 'detail'] as const,\n  detail: (id: number) => [...${name.toLowerCase()}Keys.details(), id] as const,\n};\n\nexport function use${plural}() {\n  return useQuery({\n    queryKey: ${name.toLowerCase()}Keys.lists(),\n    queryFn: api.fetch${plural},\n  });\n}\n\nexport function use${name}(id: number, enabled = true) {\n  return useQuery({\n    queryKey: ${name.toLowerCase()}Keys.detail(id),\n    queryFn: () => api.fetch${name}ById(id),\n    enabled: Boolean(id) && enabled,\n  });\n}\n\nexport function useCreate${name}() {\n  const queryClient = useQueryClient();\n  return useMutation({\n    mutationFn: (dto: Create${name}Dto) => api.create${name}(dto),\n    onSuccess: () => queryClient.invalidateQueries({ queryKey: ${name.toLowerCase()}Keys.lists() }),\n  });\n}\n\nexport function useUpdate${name}() {\n  const queryClient = useQueryClient();\n  return useMutation({\n    mutationFn: ({ id, dto }: { id: number; dto: Update${name}Dto }) => api.update${name}(id, dto),\n    onSuccess: (_, { id }) => {\n      queryClient.invalidateQueries({ queryKey: ${name.toLowerCase()}Keys.detail(id) });\n      queryClient.invalidateQueries({ queryKey: ${name.toLowerCase()}Keys.lists() });\n    },\n  });\n}\n\nexport function useDelete${name}() {\n  const queryClient = useQueryClient();\n  return useMutation({\n    mutationFn: (id: number) => api.delete${name}(id),\n    onSuccess: () => queryClient.invalidateQueries({ queryKey: ${name.toLowerCase()}Keys.lists() }),\n  });\n}`,
        'typescript',
      );
    } else if (frontendFramework === 'vue') {
      pushFile(
        layout.frontendFolder,
        `use${name}Store.ts`,
        `import { defineStore } from 'pinia';\nimport { ref } from 'vue';\nimport { ${name}, Create${name}Dto, Update${name}Dto } from './${name.toLowerCase()}.model';\n\nconst BASE_URL = '/api/${routeSlug}';\n\nexport const use${name}Store = defineStore('${name.toLowerCase()}Store', () => {\n  const items = ref<${name}[]>([]);\n  const currentItem = ref<${name} | null>(null);\n  const loading = ref<boolean>(false);\n  const error = ref<string | null>(null);\n\n  async function fetchAll() {\n    loading.value = true;\n    error.value = null;\n    try {\n      const res = await fetch(BASE_URL);\n      if (!res.ok) throw new Error('Failed to fetch items');\n      items.value = await res.json();\n    } catch (err: any) {\n      error.value = err.message;\n    } finally {\n      loading.value = false;\n    }\n  }\n\n  async function fetchById(id: number) {\n    loading.value = true;\n    error.value = null;\n    try {\n      const res = await fetch(\`\${BASE_URL}/\${id}\`);\n      if (!res.ok) throw new Error('Failed to fetch item');\n      currentItem.value = await res.json();\n      return currentItem.value;\n    } catch (err: any) {\n      error.value = err.message;\n    } finally {\n      loading.value = false;\n    }\n  }\n\n  async function create(dto: Create${name}Dto) {\n    loading.value = true;\n    error.value = null;\n    try {\n      const res = await fetch(BASE_URL, {\n        method: 'POST',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify(dto),\n      });\n      if (!res.ok) throw new Error('Failed to create item');\n      const created: ${name} = await res.json();\n      items.value.push(created);\n      return created;\n    } catch (err: any) {\n      error.value = err.message;\n      throw err;\n    } finally {\n      loading.value = false;\n    }\n  }\n\n  async function update(id: number, dto: Update${name}Dto) {\n    loading.value = true;\n    error.value = null;\n    try {\n      const res = await fetch(\`\${BASE_URL}/\${id}\`, {\n        method: 'PUT',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify(dto),\n      });\n      if (!res.ok) throw new Error('Failed to update item');\n      const updated: ${name} = await res.json();\n      const idx = items.value.findIndex(i => i.id === id);\n      if (idx !== -1) items.value[idx] = updated;\n      return updated;\n    } catch (err: any) {\n      error.value = err.message;\n      throw err;\n    } finally {\n      loading.value = false;\n    }\n  }\n\n  async function remove(id: number) {\n    loading.value = true;\n    error.value = null;\n    try {\n      const res = await fetch(\`\${BASE_URL}/\${id}\`, { method: 'DELETE' });\n      if (!res.ok) throw new Error('Failed to delete item');\n      items.value = items.value.filter(i => i.id !== id);\n    } catch (err: any) {\n      error.value = err.message;\n      throw err;\n    } finally {\n      loading.value = false;\n    }\n  }\n\n  return {\n    items,\n    currentItem,\n    loading,\n    error,\n    fetchAll,\n    fetchById,\n    create,\n    update,\n    remove,\n  };\n});`,
        'typescript',
      );
    }
  }

  return files;
}

export function formatFeatureBundle(files: GeneratedFile[]): string {
  if (!files.length) {
    return 'Select at least one output artifact to generate files.';
  }
  return files
    .map(
      (f) =>
        `// ==========================================\n// ${f.path || f.fileName}\n// ==========================================\n${f.content}`,
    )
    .join('\n\n');
}
