import { describe, it, expect } from 'vitest';
import { convertJsonToTypescript } from './json-typescript-engine';
import { convertJsonToCsharp } from './json-csharp-engine';

describe('JSON to TypeScript & C# Engines with QuickType', () => {
  const sampleJson = JSON.stringify({
    id: 101,
    name: 'Ada Lovelace',
    active: true,
    roles: ['admin', 'researcher'],
    profile: {
      bio: 'Mathematician',
      age: 36
    }
  });

  describe('JSON to TypeScript', () => {
    it('generates TypeScript interfaces with root name', async () => {
      const output = await convertJsonToTypescript('User', sampleJson, false);
      expect(output).toContain('export interface User {');
      expect(output).toContain('id: number;');
      expect(output).toContain('name: string;');
      expect(output).toContain('active: boolean;');
      expect(output).toContain('roles: string[];');
      expect(output).toContain('profile: Profile;');
      expect(output).toContain('export interface Profile {');
    }, 15_000);

    it('generates TypeScript type aliases when asType is true', async () => {
      const output = await convertJsonToTypescript('User', sampleJson, true);
      expect(output).toContain('export type User = {');
      expect(output).toContain('id: number;');
      expect(output).toContain('profile: Profile;');
      expect(output).toContain('export type Profile = {');
    });

    it('handles union types accurately', async () => {
      const mixedJson = JSON.stringify({
        items: [1, 'text', false]
      });
      const output = await convertJsonToTypescript('MixedData', mixedJson, false);
      expect(output).toContain('export interface MixedData {');
      expect(output).toMatch(/items:\s*(Array<boolean \| number \| string>|\(boolean \| number \| string\)\[\]);?/);
    });

    it('accepts parsed object as value', async () => {
      const output = await convertJsonToTypescript('Simple', { count: 42 }, false);
      expect(output).toContain('export interface Simple {');
      expect(output).toContain('count: number;');
    });
  });

  describe('JSON to C#', () => {
    it('generates C# class models with proper types and PascalCase properties', async () => {
      const output = await convertJsonToCsharp({ rootName: 'User', namespace: 'App.Models', arrayType: 'list' }, sampleJson);
      expect(output).toContain('namespace App.Models');
      expect(output).toContain('public partial class User');
      expect(output).toContain('public long Id { get; set; }');
      expect(output).toContain('public string Name { get; set; }');
      expect(output).toContain('public bool Active { get; set; }');
      expect(output).toContain('public List<string> Roles { get; set; }');
      expect(output).toContain('public Profile Profile { get; set; }');
      expect(output).toContain('public partial class Profile');
    });

    it('supports array collection type', async () => {
      const output = await convertJsonToCsharp({ rootName: 'User', namespace: 'App.Models', arrayType: 'array' }, sampleJson);
      expect(output).toContain('public string[] Roles { get; set; }');
    });

    it('supports legacy string name argument', async () => {
      const output = await convertJsonToCsharp('Simple', JSON.stringify({ title: 'Engineer' }));
      expect(output).toContain('public partial class Simple');
      expect(output).toContain('public string Title { get; set; }');
    });

    it('generates C# List<T> data initializer when outputMode is data', async () => {
      const usersJson = JSON.stringify([
        { id: 1, name: 'John' },
        { id: 2, name: 'David' },
      ]);
      const output = await convertJsonToCsharp(
        { rootName: 'User', arrayType: 'list', outputMode: 'data' },
        usersJson,
      );
      expect(output).toBe(
        [
          'var users = new List<User>',
          '{',
          '    new User',
          '    {',
          '        Id = 1,',
          '        Name = "John"',
          '    },',
          '    new User',
          '    {',
          '        Id = 2,',
          '        Name = "David"',
          '    }',
          '};',
        ].join('\n'),
      );
    });

    it('supports arrayType array, custom variableName, and useVar=false in data mode', async () => {
      const usersJson = JSON.stringify([{ id: 1, name: 'John' }]);
      const output = await convertJsonToCsharp(
        {
          rootName: 'User',
          arrayType: 'array',
          outputMode: 'data',
          variableName: 'seedUsers',
          useVar: false,
        },
        usersJson,
      );
      expect(output).toContain('User[] seedUsers = new User[]');
      expect(output).toContain('Id = 1');
      expect(output).toContain('Name = "John"');
    });

    it('generates nested objects, lists, and special types in data mode', async () => {
      const output = await convertJsonToCsharp(
        { rootName: 'User', arrayType: 'list', outputMode: 'data' },
        sampleJson,
      );
      expect(output).toContain('var user = new User');
      expect(output).toContain('Id = 101');
      expect(output).toContain('Name = "Ada Lovelace"');
      expect(output).toContain('Active = true');
      expect(output).toContain('Roles = new List<string> { "admin", "researcher" }');
      expect(output).toContain('Profile = new Profile');
      expect(output).toContain('Bio = "Mathematician"');
    });

    it('generates both data and model classes when outputMode is both', async () => {
      const usersJson = JSON.stringify([{ id: 1, name: 'John' }]);
      const output = await convertJsonToCsharp(
        { rootName: 'User', namespace: 'App.Models', outputMode: 'both' },
        usersJson,
      );
      expect(output).toContain('// Data');
      expect(output).toContain('var users = new List<User>');
      expect(output).toContain('// Models');
      expect(output).toContain('namespace App.Models');
      expect(output).toContain('public partial class User');
    });
  });
});
