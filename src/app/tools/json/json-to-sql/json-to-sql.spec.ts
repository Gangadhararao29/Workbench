import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import { JsonToSql } from './json-to-sql';

describe('JsonToSql', () => {
  let component: JsonToSql;
  let fixture: ComponentFixture<JsonToSql>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [JsonToSql] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('json-to-sql');
    fixture = TestBed.createComponent(JsonToSql);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('parses default JSON array and renders INSERT, UPDATE, and UPSERT tabs', () => {
    const tabLabels = Array.from(
      fixture.nativeElement.querySelectorAll('.out-tab span') as NodeListOf<HTMLSpanElement>,
    ).map((el) => el.textContent?.trim());

    expect(tabLabels).toEqual(['INSERT', 'UPDATE', 'UPSERT']);
    expect(component.records()).toHaveLength(2);
    expect(component.activeOutputTab()).toBe('insert');
    expect(component.generatedSql()).toContain('INSERT INTO');

    component.setOutputTab('update');
    expect(component.generatedSql()).toContain('UPDATE');

    component.setOutputTab('upsert');
    expect(component.generatedSql()).toContain('IF EXISTS');
  });

  it('supports single JSON object input, table name changes, and SQL dialect switching', () => {
    component.jsonInput.set(JSON.stringify({ id: 7, name: 'Ada', active: true }));
    component.parseJsonNow();
    component.tableName.set('public.accounts');
    component.setDialect('postgres');
    component.setOutputFormat('minified');

    expect(component.generatedSql()).toContain('INSERT INTO "public"."accounts"');
    expect(component.generatedSql()).toMatch(/VALUES\s*\(\s*7,\s*'Ada',\s*TRUE\s*\)/);
  });

  it('keeps UPDATE SET and WHERE column selections independent and supports composite WHERE', () => {
    component.jsonInput.set(
      JSON.stringify([
        { tenantId: 10, userId: 1, role: 'Admin', status: 'Active' },
        { tenantId: 10, userId: 2, role: 'Editor', status: 'Pending' },
      ]),
    );
    component.parseJsonNow();
    component.setOutputTab('update');
    component.setOutputFormat('minified');

    // Make tenantId and userId both WHERE keys, and independently allow role + status in SET
    component.updateColumnFlag(0, 'selectedInWhere', true);
    component.updateColumnFlag(1, 'selectedInWhere', true);
    component.updateColumnFlag(1, 'selectedInSet', false);

    const sql = component.generatedSql();
    expect(sql).toContain("SET [role] = N'Admin', [status] = N'Active'");
    expect(sql).toContain('WHERE [tenantId] = 10 AND [userId] = 1');
    expect(sql).toContain('WHERE [tenantId] = 10 AND [userId] = 2');

    // Toggling SET does not alter WHERE
    component.updateColumnFlag(1, 'selectedInSet', true);
    expect(component.columns()[1].selectedInWhere).toBe(true);
    expect(component.columns()[1].selectedInSet).toBe(true);
  });

  it('blocks UPDATE when no WHERE column is selected and reports invalid JSON cleanly', () => {
    component.setOutputTab('update');
    component.toggleAllWhere(false);
    expect(component.generatedSql()).toContain('BLOCKED');

    component.onJsonInputChange('{ invalid');
    component.parseJsonNow();
    expect(component.parseError()).toBeTruthy();
    expect(component.columns()).toEqual([]);
  });
});
