import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EfMigrations } from './ef-migrations';
import { InstanceService } from '../../../core/tool/tool-instance';

describe('EfMigrations', () => {
  let component: EfMigrations;
  let fixture: ComponentFixture<EfMigrations>;
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EfMigrations],
    }).compileComponents();

    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
    const instance = instanceService.open('ef-migrations');
    fixture = TestBed.createComponent(EfMigrations);
    component = fixture.componentInstance;
    component.instanceId = instance.id;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create and generate add migration command on init', () => {
    expect(component).toBeTruthy();
    expect(component.result()).toContain("dotnet ef migrations add 'AddCustomerAddressAndIndexes'");
    expect(component.result()).toContain("-p 'src/Infrastructure'");
    expect(component.result()).toContain("-s 'src/WebApi'");
  });

  it('renders generated commands in CLI cheatsheet-style command cards without a code editor', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-code-editor')).toBeNull();
    const commandBoxes = fixture.nativeElement.querySelectorAll(
      '.command-card .console-command-box',
    ) as NodeListOf<HTMLElement>;
    expect(commandBoxes.length).toBe(2);
    expect(commandBoxes[0].textContent).toContain("dotnet ef migrations add 'AddCustomerAddressAndIndexes'");
    expect(commandBoxes[1].textContent).toContain('dotnet ef migrations list');
    expect(commandBoxes[0].querySelector('.prompt-prefix')?.textContent?.trim()).toBe('PS>');

    const fullScript = fixture.nativeElement.querySelector('.full-script-output') as HTMLElement;
    expect(fullScript.querySelector('.command-comment')?.textContent?.trim()).toContain(
      '# Add a new migration',
    );
    expect(fullScript.querySelector('.command-executable')?.textContent?.trim()).toContain(
      'dotnet ef migrations add',
    );
  });

  it('shows Copy all steps only when multiple executable commands exist', () => {
    // 'add' has 2 executable commands (add + list)
    expect(fixture.nativeElement.querySelector('.copy-all-btn')?.textContent).toContain(
      'Copy all steps (2)',
    );

    // 'script' has 1 executable command
    component.setAction('script');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.copy-all-btn')).toBeNull();

    // 'bundle' in dotnet mode has 2 executable commands (build + run)
    component.setAction('bundle');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.copy-all-btn')?.textContent).toContain(
      'Copy all steps (2)',
    );
  });

  it('exposes individual rollback tip cards on database update', () => {
    component.setAction('update');
    component.targetMigration = '20260901_Initial';
    component.generate();
    fixture.detectChanges();

    const tipItems = component.tipCommands();
    expect(tipItems.length).toBe(2);
    expect(tipItems[0].command).toContain('dotnet ef database update 0');
    expect(tipItems[1].command).toContain("dotnet ef database update '20260901_Initial'");

    const promptPrefixes = Array.from(
      fixture.nativeElement.querySelectorAll('.prompt-prefix') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent?.trim());
    expect(promptPrefixes.every((p) => p === 'PS>')).toBe(true);
  });

  it('switches prompt prefix and flag labels in PMC mode', () => {
    component.setMode('pmc');
    fixture.detectChanges();

    expect(component.promptPrefix()).toBe('PM>');
    const flagHints = Array.from(
      fixture.nativeElement.querySelectorAll('.flag-hint') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent?.trim());
    expect(flagHints).toContain('-Project');
    expect(flagHints).toContain('-StartupProject');
    expect(flagHints).toContain('-Context');
    expect(flagHints).not.toContain('--no-build');
  });

  it('exposes selected command and CLI mode states to assistive technology', () => {
    const actionButtons = fixture.nativeElement.querySelectorAll(
      '.action-tab',
    ) as NodeListOf<HTMLButtonElement>;
    expect(actionButtons[0].getAttribute('aria-pressed')).toBe('true');

    component.setAction('update');
    component.setMode('pmc');
    fixture.detectChanges();

    expect(actionButtons[0].getAttribute('aria-pressed')).toBe('false');
    expect(actionButtons[1].getAttribute('aria-pressed')).toBe('true');
    expect(
      (fixture.nativeElement.querySelector('.mode-btn.active') as HTMLButtonElement).getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
  });

  it('should generate dotnet ef database update and script commands with proper ranges', () => {
    component.setAction('update');
    component.targetMigration = '20260901_Initial';
    component.generate();
    expect(component.result()).toContain("dotnet ef database update '20260901_Initial'");

    component.setAction('script');
    component.fromMigration = '';
    component.toMigration = 'AddOrders';
    component.generate();
    expect(component.result()).toContain("dotnet ef migrations script 0 'AddOrders'");

    component.fromMigration = 'Initial';
    component.toMigration = 'AddOrders';
    component.generate();
    expect(component.result()).toContain("dotnet ef migrations script 'Initial' 'AddOrders'");
  });

  it('should switch to PMC mode and generate PowerShell cmdlet syntax', () => {
    component.setMode('pmc');
    component.setAction('add');
    expect(component.result()).toContain("Add-Migration 'AddCustomerAddressAndIndexes'");
    expect(component.result()).toContain("-Project 'src/Infrastructure'");

    component.setAction('update');
    component.targetMigration = 'TargetStep';
    component.generate();
    expect(component.result()).toContain("Update-Database -TargetMigration 'TargetStep'");

    component.setAction('scaffold');
    component.force = true;
    component.generate();
    expect(component.result()).toContain('Scaffold-DbContext');
    expect(component.result()).toContain('-Force');
  });

  it('should sync project options with ToolState', () => {
    component.project = 'src/Data';
    component.startupProject = 'src/Api';
    component.contextName = 'MainDbContext';
    component.syncOptions();

    expect(instanceService.getState(component.instanceId)?.options).toMatchObject({
      project: 'src/Data',
      startupProject: 'src/Api',
      contextName: 'MainDbContext',
      provider: component.provider,
    });
  });

  it('should copy result, all executable steps, and individual command cards to clipboard', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = navigator.clipboard;
    Object.assign(navigator, {
      clipboard: {
        ...originalClipboard,
        writeText: writeTextSpy,
      },
    });

    try {
      await component.copyResult();
      expect(writeTextSpy).toHaveBeenCalledWith(component.result());

      await component.copyExecutable();
      expect(writeTextSpy).toHaveBeenCalledWith(component.executableCommands());
      expect(component.executableCommands()).not.toContain('#');
      expect(component.executableCommands()).toContain('dotnet ef migrations add');

      const primary = component.primaryCommand()!;
      await component.copyCommandItem(primary);
      expect(writeTextSpy).toHaveBeenCalledWith(primary.command);
      expect(component.copiedCommandKey()).toBe(primary.id);
    } finally {
      Object.assign(navigator, { clipboard: originalClipboard });
    }
  });

  it('should include --no-build on scaffold when enabled', () => {
    component.setAction('scaffold');
    component.noBuild = true;
    component.generate();
    expect(component.result()).toContain('dotnet ef dbcontext scaffold');
    expect(component.result()).toContain('--no-build');
  });

  it('persists connection strings and generated command output in local tool state', () => {
    const connectionString = 'Server=db.example;Database=app;User Id=admin;Password=saved-locally';
    component.connectionString = connectionString;
    component.setAction('update');

    expect(component.result()).toContain(`--connection '${connectionString}'`);
    const savedState = instanceService.getState(component.instanceId);
    expect(savedState?.input['connectionString']).toBe(connectionString);
    expect(savedState?.output['document']).toContain(connectionString);
  });

  it('quotes user-provided command arguments as PowerShell literals', () => {
    component.project = "src/$(throw 'x')/O'Brien";
    component.migrationName = "Add 'users'";
    component.generate();

    expect(component.result()).toContain("-p 'src/$(throw ''x'')/O''Brien'");
    expect(component.result()).toContain("migrations add 'Add ''users'''");

    component.migrationName = 'Add\n# ignored';
    component.generate();
    expect(component.result()).toContain("migrations add 'Add # ignored'");
    expect(component.executableCommands()).not.toContain('\n# ignored');
  });

  it('quotes bundle paths and omits an empty optional bundle connection string', () => {
    component.setAction('bundle');
    component.bundleOutputFile = 'C:\\tools\\ef bundle.exe';
    component.connectionString = '';
    component.generate();

    expect(component.result()).toContain("& 'C:\\tools\\ef bundle.exe'");
    expect(component.result()).not.toContain('--connection');
  });
});
