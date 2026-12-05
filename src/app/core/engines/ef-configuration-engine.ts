import { pluralize } from './code-naming';

export interface PropertyInfo {
  name: string;
  type: string;
  rawType: string;
  nullable: boolean;
  isCollection: boolean;
  collectionItemType?: string;
  isKey?: boolean;
  isForeignKey?: boolean;
  foreignKeyFor?: string;
  isNavigation?: boolean;
  isEnum?: boolean;
  attributes: string[];
  comment?: string;
}

export interface EntityInfo {
  name: string;
  namespace?: string;
  tableName: string;
  schema?: string;
  isOwned?: boolean;
  properties: PropertyInfo[];
  keys: PropertyInfo[];
  foreignKeys: PropertyInfo[];
  navigations: PropertyInfo[];
  collections: PropertyInfo[];
}

export interface EfConfigurationOptions {
  tableNaming?: 'plural' | 'singular' | 'exact';
  schema?: string;
  defaultStringLength?: number;
  deleteBehavior?: 'Restrict' | 'Cascade' | 'SetNull' | 'NoAction' | 'ClientSetNull';
  enableSoftDelete?: boolean;
  enablePrecision?: boolean;
  enableEnumConversion?: boolean;
}

export const PRESET_CUSTOMER_ORDERS = `public class Customer
{
    public int Id { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public decimal CreditLimit { get; set; }
    public CustomerStatus Status { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime CreatedAtUtc { get; set; }

    // Navigation properties
    public ICollection<Order> Orders { get; set; } = new List<Order>();
    public Address? BillingAddress { get; set; }
}

public class Order
{
    public Guid Id { get; set; }
    public string OrderNumber { get; set; } = string.Empty;
    public DateTime OrderDate { get; set; }
    public decimal TotalAmount { get; set; }
    public byte[]? RowVersion { get; set; }

    // Foreign Key & Navigation
    public int CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
}

public enum CustomerStatus
{
    Active = 1,
    Suspended = 2,
    Archived = 3
}

public class Address
{
    public string Street { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string? PostalCode { get; set; }
    public string Country { get; set; } = string.Empty;
}`;

export const PRESET_BLOG_POST = `public class Blog
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Rating { get; set; }
    public bool IsDeleted { get; set; }

    public ICollection<Post> Posts { get; set; } = new List<Post>();
}

public class Post
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public DateTime PublishedAtUtc { get; set; }
    public int BlogId { get; set; }
    public Blog Blog { get; set; } = null!;
}`;

function splitTopLevelAttributes(raw: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inQuote = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (inQuote && ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuote = !inQuote;
      current += ch;
      continue;
    }
    if (!inQuote) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractForeignKeyTarget(attr: string): string | null {
  const match = attr.match(/^ForeignKey\s*\(\s*(?:nameof\s*\(\s*(\w+)\s*\)|"([^"]+)")\s*\)$/i);
  if (!match) return null;
  return match[1] || match[2] || null;
}

function extractCSharpClassBlocks(
  source: string,
): Array<{ rawAttrs: string; name: string; body: string }> {
  const blocks: Array<{ rawAttrs: string; name: string; body: string }> = [];
  const declRegex =
    /((?:\s*\[[^\]]+\]\s*)*)(?:public|internal|sealed|abstract|partial|\s)*(?:class|record)\s+(\w+)(?:<[^>]+>)?(?:\s*:\s*[^{]+)?\s*\{/g;
  let m: RegExpExecArray | null;

  while ((m = declRegex.exec(source)) !== null) {
    const rawAttrs = m[1] || '';
    const name = m[2];
    let idx = m.index + m[0].length;
    let depth = 1;
    let inString = false;
    let inLineComment = false;
    let inBlockComment = false;
    let escaped = false;
    const bodyStart = idx;

    while (idx < source.length && depth > 0) {
      const ch = source[idx];
      const next = source[idx + 1];
      if (inLineComment) {
        if (ch === '\n') inLineComment = false;
      } else if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          idx++;
        }
      } else if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
      } else {
        if (ch === '/' && next === '/') {
          inLineComment = true;
          idx++;
        } else if (ch === '/' && next === '*') {
          inBlockComment = true;
          idx++;
        } else if (ch === '"') {
          inString = true;
        } else if (ch === '{') {
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0) break;
        }
      }
      idx++;
    }

    if (depth === 0) {
      blocks.push({
        rawAttrs,
        name,
        body: source.slice(bodyStart, idx),
      });
      declRegex.lastIndex = idx + 1;
    }
  }
  return blocks;
}

export function parseCSharpEntities(
  source: string,
  options: { tableNaming?: string; schema?: string } = {},
): { entities: EntityInfo[]; enums: string[] } {
  const entities: EntityInfo[] = [];
  const enums: string[] = [];

  // Extract enums
  const enumRegex = /enum\s+(\w+)\s*\{([^}]*)\}/g;
  let enumMatch: RegExpExecArray | null;
  while ((enumMatch = enumRegex.exec(source)) !== null) {
    enums.push(enumMatch[1]);
  }

  // Extract classes / records with brace-depth balancing
  const classBlocks = extractCSharpClassBlocks(source);

  const tableNaming = options.tableNaming || 'plural';
  const defaultSchema = options.schema?.trim() || '';

  for (const block of classBlocks) {
    const rawAttrs = block.rawAttrs;
    const className = block.name;
    const body = block.body;

    let tableName = className;
    if (tableNaming === 'plural') {
      tableName = pluralize(className);
    } else if (tableNaming === 'singular') {
      tableName = className;
    }

    let schema = defaultSchema;
    const isOwned = /\[\s*Owned\s*\]/i.test(rawAttrs);
    const tableAttrMatch = rawAttrs.match(
      /Table\s*\(\s*"([^"]+)"(?:\s*,\s*Schema\s*=\s*"([^"]+)")?\s*\)/,
    );
    if (tableAttrMatch) {
      tableName = tableAttrMatch[1];
      if (tableAttrMatch[2]) {
        schema = tableAttrMatch[2];
      }
    }

    const properties: PropertyInfo[] = [];
    const propRegex =
      /((?:\s*\[[^\]]+\]\s*)*)(?:public|protected|internal)?\s*(?:virtual\s+|override\s+|required\s+)*([\w<>?,.\[\]]+)\s+(\w+)\s*\{\s*get;\s*(?:set|init)?;\s*\}(?:\s*=\s*[^;]+;)?/g;
    let propMatch: RegExpExecArray | null;

    while ((propMatch = propRegex.exec(body)) !== null) {
      const rawAttrBlock = propMatch[1] || '';
      const rawType = propMatch[2].trim();
      const propName = propMatch[3].trim();

      const attributes: string[] = [];
      const bracketRegex = /\[([^\]]+)\]/g;
      let bm: RegExpExecArray | null;
      while ((bm = bracketRegex.exec(rawAttrBlock)) !== null) {
        attributes.push(...splitTopLevelAttributes(bm[1]));
      }
      const nullable = rawType.includes('?') || rawType.endsWith('?');
      const cleanType = rawType.replace(/\?/g, '').trim();

      const colMatch = cleanType.match(
        /^(?:ICollection|IList|List|HashSet|IEnumerable|ISet)<(\w+)>$/,
      );
      const isCollection = Boolean(colMatch);
      const collectionItemType = colMatch ? colMatch[1] : undefined;

      properties.push({
        name: propName,
        type: cleanType,
        rawType,
        nullable,
        isCollection,
        collectionItemType,
        isEnum: enums.includes(cleanType),
        attributes,
      });
    }

    const keys = properties.filter(
      (p) =>
        p.attributes.some((a) => /^Key$/i.test(a)) ||
        /^id$/i.test(p.name) ||
        new RegExp(`^${className}id$`, 'i').test(p.name),
    );
    if (!isOwned && keys.length === 0 && properties.length > 0) {
      keys.push(properties[0]);
    }
    keys.forEach((k) => (k.isKey = true));

    // Apply explicit [ForeignKey(...)] attributes on either scalar FK or navigation property
    const scalarOrPrimitive = (p: PropertyInfo) =>
      /^(int|long|short|byte|guid|string|bool|datetime|datetimeoffset|dateonly|timeonly|decimal|double|float|char|byte\[\])$/i.test(
        p.type,
      ) || Boolean(p.isEnum);

    properties.forEach((p) => {
      for (const attr of p.attributes) {
        const target = extractForeignKeyTarget(attr);
        if (!target) continue;
        if (scalarOrPrimitive(p)) {
          p.isForeignKey = true;
          p.foreignKeyFor = target;
        } else {
          const fkProp = properties.find((cand) => cand.name.toLowerCase() === target.toLowerCase());
          if (fkProp) {
            fkProp.isForeignKey = true;
            fkProp.foreignKeyFor = p.name;
          }
        }
      }
    });

    // Convention fallback for <Nav>Id
    properties.forEach((p) => {
      if (!p.isKey && !p.isCollection && !p.isForeignKey && scalarOrPrimitive(p)) {
        if (p.name.endsWith('Id') && p.name.length > 2) {
          const targetNavName = p.name.slice(0, -2);
          p.isForeignKey = true;
          p.foreignKeyFor = targetNavName;
        }
      }
    });

    properties.forEach((p) => {
      if (!p.isKey && !p.isCollection && !p.isForeignKey && !scalarOrPrimitive(p)) {
        p.isNavigation = true;
      }
    });

    const foreignKeys = properties.filter((p) => p.isForeignKey);
    const navigations = properties.filter((p) => p.isNavigation);
    const collections = properties.filter((p) => p.isCollection);

    entities.push({
      name: className,
      tableName,
      schema,
      isOwned,
      properties,
      keys,
      foreignKeys,
      navigations,
      collections,
    });
  }

  return { entities, enums };
}

export function generateEfConfiguration(
  source: string,
  options: EfConfigurationOptions = {},
  mode: 'fluent' | 'annotations' | 'both' = 'fluent',
): string {
  const { entities, enums } = parseCSharpEntities(source, options);

  if (entities.length === 0) {
    return '// No C# class or record definitions found.\n// Please paste one or more C# entity classes above.';
  }

  const defaultStringLength =
    options.defaultStringLength !== undefined ? Number(options.defaultStringLength) : 200;
  const deleteBehavior = options.deleteBehavior || 'Restrict';
  const enableSoftDelete = options.enableSoftDelete ?? true;
  const enablePrecision = options.enablePrecision ?? true;
  const enableEnumConversion = options.enableEnumConversion ?? true;

  const sections: string[] = [];

  if (mode === 'fluent' || mode === 'both') {
    const fluentOutputs = entities.map((entity) => {
      const lines: string[] = [];
      lines.push(
        `public sealed class ${entity.name}Configuration : IEntityTypeConfiguration<${entity.name}>`,
      );
      lines.push('{');
      lines.push(`    public void Configure(EntityTypeBuilder<${entity.name}> builder)`);
      lines.push('    {');

      if (entity.isOwned) {
        lines.push(`        // Owned value object type (configure via builder.OwnsOne(...) on the owner entity)`);
      } else if (entity.schema) {
        lines.push(`        builder.ToTable("${entity.tableName}", "${entity.schema}");`);
      } else {
        lines.push(`        builder.ToTable("${entity.tableName}");`);
      }
      lines.push('');

      if (!entity.isOwned) {
        if (entity.keys.length === 1) {
          lines.push(`        // Primary Key`);
          lines.push(`        builder.HasKey(e => e.${entity.keys[0].name});`);
        } else if (entity.keys.length > 1) {
          lines.push(`        // Composite Primary Key`);
          const keyProps = entity.keys.map((k) => `e.${k.name}`).join(', ');
          lines.push(`        builder.HasKey(e => new { ${keyProps} });`);
        }
        lines.push('');
      }

      lines.push(`        // Property Configurations`);
      entity.properties.forEach((prop) => {
        if (prop.isKey || prop.isNavigation || prop.isCollection) {
          return;
        }

        const propAccess = `builder.Property(e => e.${prop.name})`;
        const chain: string[] = [];
        const typeLower = prop.type.toLowerCase();

        if (typeLower === 'string') {
          if (!prop.nullable) {
            chain.push('.IsRequired()');
          }
          if (defaultStringLength > 0) {
            if (/description|content|notes|body|summary|json|xml/i.test(prop.name)) {
              chain.push('.HasMaxLength(4000)');
            } else if (/email/i.test(prop.name)) {
              chain.push('.HasMaxLength(256)');
            } else if (/phone|mobile/i.test(prop.name)) {
              chain.push('.HasMaxLength(32)');
            } else if (/code|sku|slug|zip|postal/i.test(prop.name)) {
              chain.push('.HasMaxLength(50)');
            } else {
              chain.push(`.HasMaxLength(${defaultStringLength})`);
            }
          }
        } else if (typeLower === 'decimal') {
          if (enablePrecision) {
            if (/rate|percentage|discount/i.test(prop.name)) {
              chain.push('.HasPrecision(5, 4)');
            } else {
              chain.push('.HasPrecision(18, 2)');
            }
          }
          if (!prop.nullable) {
            chain.push('.IsRequired()');
          }
        } else if (typeLower === 'byte[]' && /rowversion|timestamp|version/i.test(prop.name)) {
          chain.push('.IsRowVersion()');
        } else if (prop.isEnum || enums.includes(prop.type)) {
          if (enableEnumConversion) {
            chain.push('.HasConversion<string>()');
            chain.push('.HasMaxLength(50)');
          }
          if (!prop.nullable) {
            chain.push('.IsRequired()');
          }
        } else {
          if (
            !prop.nullable &&
            (typeLower === 'guid' || typeLower === 'datetime' || typeLower === 'datetimeoffset')
          ) {
            chain.push('.IsRequired()');
          }
        }

        if (chain.length > 0) {
          lines.push(`        ${propAccess}${chain.join('')};`);
        }
      });
      lines.push('');

      const indexProps = entity.properties.filter(
        (p) =>
          /email|username|normalizedname|slug|code|sku|ordernumber|invoice/i.test(p.name) &&
          !p.isKey &&
          !p.isCollection &&
          !p.isNavigation,
      );

      if (indexProps.length > 0) {
        lines.push(`        // Indexes & Constraints`);
        indexProps.forEach((idx) => {
          lines.push(`        builder.HasIndex(e => e.${idx.name})`);
          lines.push(`            .IsUnique();`);
        });
        lines.push('');
      }

      if (
        entity.foreignKeys.length > 0 ||
        entity.navigations.length > 0 ||
        entity.collections.length > 0
      ) {
        lines.push(`        // Relationships & Foreign Keys`);
        entity.navigations.forEach((nav) => {
          const matchingFk = entity.foreignKeys.find(
            (fk) => fk.foreignKeyFor?.toLowerCase() === nav.name.toLowerCase(),
          );
          const matchingEntity = entities.find(
            (e) => e.name.toLowerCase() === nav.type.toLowerCase(),
          );
          if (matchingEntity?.isOwned) {
            lines.push(`        builder.OwnsOne(e => e.${nav.name});`);
            return;
          }

          const fkExpr = matchingFk ? `e => e.${matchingFk.name}` : `"${nav.name}Id"`;
          const isOptional = nav.nullable || Boolean(matchingFk?.nullable);
          const inverseCollection = matchingEntity?.collections.find(
            (c) => c.collectionItemType?.toLowerCase() === entity.name.toLowerCase(),
          );
          const inverseOne = !inverseCollection
            ? matchingEntity?.navigations.find(
                (n) => n.type.toLowerCase() === entity.name.toLowerCase(),
              )
            : undefined;

          if (inverseCollection) {
            lines.push(`        builder.HasOne(e => e.${nav.name})`);
            lines.push(`            .WithMany(p => p.${inverseCollection.name})`);
            lines.push(`            .HasForeignKey(${fkExpr})`);
          } else if (inverseOne) {
            const oneToOneFkExpr = matchingFk
              ? `<${entity.name}>(e => e.${matchingFk.name})`
              : `<${entity.name}>("${nav.name}Id")`;
            lines.push(`        builder.HasOne(e => e.${nav.name})`);
            lines.push(`            .WithOne(p => p.${inverseOne.name})`);
            lines.push(`            .HasForeignKey${oneToOneFkExpr}`);
          } else {
            lines.push(`        builder.HasOne(e => e.${nav.name})`);
            lines.push(`            .WithMany()`);
            lines.push(`            .HasForeignKey(${fkExpr})`);
          }
          if (isOptional) {
            lines.push(`            .IsRequired(false)`);
          }
          lines.push(`            .OnDelete(DeleteBehavior.${deleteBehavior});`);
        });

        entity.collections.forEach((col) => {
          const itemType = col.collectionItemType || '';
          const targetEntity = entities.find((e) => e.name.toLowerCase() === itemType.toLowerCase());
          const inverseNav = targetEntity?.navigations.find(
            (n) => n.type.toLowerCase() === entity.name.toLowerCase(),
          );

          if (!inverseNav) {
            lines.push(`        builder.HasMany(e => e.${col.name})`);
            lines.push(`            .WithOne()`);
            lines.push(`            .HasForeignKey("${entity.name}Id")`);
            lines.push(`            .OnDelete(DeleteBehavior.${deleteBehavior});`);
          }
        });
        lines.push('');
      }

      if (enableSoftDelete) {
        const softDeleteProp = entity.properties.find(
          (p) => /^isdeleted$/i.test(p.name) || /^isactive$/i.test(p.name),
        );
        if (softDeleteProp) {
          lines.push(`        // Global Query Filter (Soft Delete)`);
          if (/^isdeleted$/i.test(softDeleteProp.name)) {
            lines.push(`        builder.HasQueryFilter(e => !e.${softDeleteProp.name});`);
          } else {
            lines.push(`        builder.HasQueryFilter(e => e.${softDeleteProp.name});`);
          }
          lines.push('');
        }
      }

      lines.push('    }');
      lines.push('}');
      return lines.join('\n');
    });

    sections.push(fluentOutputs.join('\n\n'));
  }

  if (mode === 'annotations' || mode === 'both') {
    const annotOutputs = entities.map((entity) => {
      const lines: string[] = [];
      if (entity.schema) {
        lines.push(`[Table("${entity.tableName}", Schema = "${entity.schema}")]`);
      } else {
        lines.push(`[Table("${entity.tableName}")]`);
      }

      const indexProps = entity.properties.filter(
        (p) =>
          /email|username|slug|code|sku/i.test(p.name) &&
          !p.isKey &&
          !p.isCollection &&
          !p.isNavigation,
      );
      indexProps.forEach((idx) => {
        lines.push(`[Index(nameof(${idx.name}), IsUnique = true)]`);
      });

      lines.push(`public class ${entity.name}`);
      lines.push('{');

      entity.properties.forEach((prop) => {
        const attrs: string[] = [];
        if (prop.isKey) {
          attrs.push('[Key]');
        }
        if (prop.type.toLowerCase() === 'string') {
          if (!prop.nullable) {
            attrs.push('[Required]');
          }
          if (defaultStringLength > 0) {
            attrs.push(`[MaxLength(${defaultStringLength})]`);
          }
        }
        if (prop.type.toLowerCase() === 'decimal' && enablePrecision) {
          attrs.push('[Precision(18, 2)]');
        }
        if (prop.type.toLowerCase() === 'byte[]' && /rowversion|timestamp/i.test(prop.name)) {
          attrs.push('[Timestamp]');
        }
        if (prop.isForeignKey && prop.foreignKeyFor) {
          attrs.push(`[ForeignKey(nameof(${prop.foreignKeyFor}))]`);
        }

        attrs.forEach((a) => lines.push(`    ${a}`));
        lines.push(`    public ${prop.rawType} ${prop.name} { get; set; }`);
        lines.push('');
      });

      lines.push('}');
      return lines.join('\n');
    });

    if (mode === 'both') {
      sections.push(
        '\n/* ==========================================\n   DATA ANNOTATIONS EQUIVALENT\n   ========================================== */\n\n' +
          annotOutputs.join('\n\n'),
      );
    } else {
      sections.push(annotOutputs.join('\n\n'));
    }
  }

  const usings = [
    'using System;',
    'using System.Collections.Generic;',
    'using Microsoft.EntityFrameworkCore;',
    'using Microsoft.EntityFrameworkCore.Metadata.Builders;',
    mode !== 'fluent'
      ? 'using System.ComponentModel.DataAnnotations;\nusing System.ComponentModel.DataAnnotations.Schema;'
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `${usings}\n\n${sections.join('\n\n')}`;
}
