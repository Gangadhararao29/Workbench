import { describe, it, expect } from 'vitest';
import { parseCsprojPackages } from './nuget-catalog';

describe('nuget-catalog', () => {
  it('parses PackageReference items from a .csproj snippet', () => {
    const csproj = `
      <Project Sdk="Microsoft.NET.Sdk.Web">
        <ItemGroup>
          <PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" Version="9.0.2" />
          <PackageReference Include="Serilog.AspNetCore" Version="9.0.0" />
        </ItemGroup>
      </Project>
    `;
    expect(parseCsprojPackages(csproj)).toEqual([
      { include: 'Microsoft.EntityFrameworkCore.SqlServer', version: '9.0.2' },
      { include: 'Serilog.AspNetCore', version: '9.0.0' },
    ]);
  });
});

