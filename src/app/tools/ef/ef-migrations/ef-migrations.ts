import { Component, Injector, Input, OnInit, computed, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import { copyWithKeySignal, copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

type CliAction = 'add' | 'update' | 'script' | 'remove' | 'scaffold' | 'bundle';
type CliMode = 'dotnet' | 'pmc';

export interface GeneratedCommandItem {
  id: string;
  label: string;
  description?: string;
  command: string;
  kind: 'primary' | 'secondary' | 'tip';
  caution?: boolean;
}

interface ActionMeta {
  title: string;
  summary: string;
  caution?: boolean;
}

const ACTION_META: Record<CliAction, ActionMeta> = {
  add: {
    title: 'Add Migration',
    summary: 'Scaffold a new EF Core migration file and check pending migrations.',
  },
  update: {
    title: 'Database Update',
    summary: 'Apply pending migrations to the latest version or a specific target.',
  },
  script: {
    title: 'Generate SQL Script',
    summary: 'Produce a SQL deployment script for CI/CD pipelines or DBA review.',
  },
  remove: {
    title: 'Remove Last Migration',
    summary: 'Revert the most recently added migration files before applying to the database.',
    caution: true,
  },
  scaffold: {
    title: 'Scaffold DbContext',
    summary: 'Reverse-engineer entity classes and a DbContext from an existing database.',
  },
  bundle: {
    title: 'Migration Bundle',
    summary: 'Build a self-contained executable bundle for container startup or deployments.',
  },
};

const DEFAULT_CONNECTION_STRING =
  defaultToolStateFor('ef-migrations')?.input['connectionString'] ??
  'Server=localhost;Database=AppDb;Trusted_Connection=True;TrustServerCertificate=True;';

@Component({
  selector: 'app-ef-migrations',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatSlideToggleModule,
    BrowserLimitationBanner,
    HighlightedCode,
  ],
  templateUrl: './ef-migrations.html',
  styleUrls: ['./ef-migrations.css'],
})
export class EfMigrations implements OnInit {
  @Input({ required: true }) instanceId!: string;

  readonly knownProviders = [
    'Microsoft.EntityFrameworkCore.SqlServer',
    'Npgsql.EntityFrameworkCore.PostgreSQL',
    'Pomelo.EntityFrameworkCore.MySql',
    'Microsoft.EntityFrameworkCore.Sqlite',
  ];

  activeAction = signal<CliAction>('add');
  cliMode = signal<CliMode>('dotnet');

  // Form Fields
  migrationName = 'AddCustomerAddressAndIndexes';
  targetMigration = '';
  fromMigration = '';
  toMigration = '';
  project = 'src/Infrastructure';
  startupProject = 'src/WebApi';
  contextName = 'AppDbContext';
  outputDir = 'Data/Migrations';
  connectionString = DEFAULT_CONNECTION_STRING;
  provider = 'Microsoft.EntityFrameworkCore.SqlServer';
  runtime = 'linux-x64';
  scriptOutputFile = 'migrations.sql';
  bundleOutputFile = 'efbundle.exe';

  // Flags
  idempotent = true;
  noBuild = false;
  verbose = false;
  force = false;
  useDataAnnotations = false;

  result = signal('');
  commandItems = signal<GeneratedCommandItem[]>([]);
  primaryCommand = computed(
    () => this.commandItems().find((item) => item.kind === 'primary') ?? null,
  );
  secondaryCommands = computed(() =>
    this.commandItems().filter((item) => item.kind === 'secondary'),
  );
  tipCommands = computed(() => this.commandItems().filter((item) => item.kind === 'tip'));
  actionMeta = computed<ActionMeta>(() => {
    const meta = ACTION_META[this.activeAction()];
    const caution =
      meta.caution || (this.activeAction() === 'scaffold' && this.force);
    return { ...meta, caution };
  });
  shellLabel = computed(() =>
    this.cliMode() === 'dotnet' || this.activeAction() === 'bundle'
      ? 'PowerShell at repo root'
      : 'Package Manager Console',
  );
  modeLabel = computed(() =>
    this.cliMode() === 'dotnet' || this.activeAction() === 'bundle' ? 'dotnet ef' : 'PMC',
  );
  promptPrefix = computed(() =>
    this.cliMode() === 'dotnet' || this.activeAction() === 'bundle' ? 'PS>' : 'PM>',
  );
  commandOutputLines = computed(() => this.result().split('\n'));
  executableCommands = computed(() =>
    this.commandOutputLines()
      .filter((line) => line.trim().length > 0 && !this.isCommentLine(line))
      .join('\n'),
  );
  executableCommandCount = computed(
    () =>
      this.executableCommands()
        .split('\n')
        .filter((line) => line.trim().length > 0).length,
  );
  copied = signal(false);
  copiedExecutable = signal(false);
  copiedCommandKey = signal<string | null>(null);
  liveAnnouncement = signal('');
  private lastAnnouncement = '';
  private toolState = signal<ToolState | null>(null);
  private lastGenerationSignature: string | null = null;

  constructor(
    private instanceService: InstanceService,
    private injector: Injector,
  ) {}

  options = computed(
    () => this.toolState()?.state().options ?? defaultToolStateFor('ef-migrations')!.options,
  );

  ngOnInit(): void {
    const toolState = new ToolState(this.instanceService, this.instanceId, 'ef-migrations');
    this.toolState.set(toolState);
    toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
    this.applyOptions(this.options());
    this.generate();
  }

  syncOptions(): void {
    this.toolState()?.updateOptions({
      project: this.project,
      startupProject: this.startupProject,
      contextName: this.contextName,
      provider: this.provider,
    });
    this.generate();
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        migrationName: this.migrationName,
        targetMigration: this.targetMigration,
        fromMigration: this.fromMigration,
        toMigration: this.toMigration,
        outputDir: this.outputDir,
        connectionString: this.connectionString,
        runtime: this.runtime,
        scriptOutputFile: this.scriptOutputFile,
        bundleOutputFile: this.bundleOutputFile,
      },
      output: { document: this.result() },
      options: {
        ...this.options(),
        project: this.project,
        startupProject: this.startupProject,
        contextName: this.contextName,
        provider: this.provider,
        activeAction: this.activeAction(),
        cliMode: this.cliMode(),
        idempotent: this.idempotent,
        noBuild: this.noBuild,
        verbose: this.verbose,
        force: this.force,
        useDataAnnotations: this.useDataAnnotations,
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.migrationName = state.input['migrationName'] ?? this.migrationName;
    this.targetMigration = state.input['targetMigration'] ?? '';
    this.fromMigration = state.input['fromMigration'] ?? '';
    this.toMigration = state.input['toMigration'] ?? '';
    this.outputDir = state.input['outputDir'] ?? this.outputDir;
    this.connectionString =
      typeof state.input['connectionString'] === 'string'
        ? state.input['connectionString']
        : DEFAULT_CONNECTION_STRING;
    this.runtime = state.input['runtime'] ?? this.runtime;
    this.scriptOutputFile = state.input['scriptOutputFile'] ?? this.scriptOutputFile;
    this.bundleOutputFile = state.input['bundleOutputFile'] ?? this.bundleOutputFile;
    const savedAction = state.options['activeAction'];
    this.activeAction.set(
      ['add', 'update', 'script', 'remove', 'scaffold', 'bundle'].includes(savedAction)
        ? savedAction
        : 'add',
    );
    this.cliMode.set(state.options['cliMode'] ?? 'dotnet');
    this.idempotent = state.options['idempotent'] ?? true;
    this.noBuild = state.options['noBuild'] ?? false;
    this.verbose = state.options['verbose'] ?? false;
    this.force = state.options['force'] ?? false;
    this.useDataAnnotations = state.options['useDataAnnotations'] ?? false;
    this.result.set(state.output['document'] ?? '');
  }

  private applyOptions(options: Record<string, any>): void {
    this.project = options['project'] ?? this.project;
    this.startupProject = options['startupProject'] ?? this.startupProject;
    this.contextName = options['contextName'] ?? this.contextName;
    this.provider = options['provider'] ?? this.provider;
  }

  async copyResult(): Promise<boolean> {
    const ok = await copyWithSignal(this.result(), this.copied, 1500);
    this.announce(ok ? 'Full script copied' : 'Copy failed');
    return ok;
  }

  async copyExecutable(): Promise<boolean> {
    const ok = await copyWithSignal(this.executableCommands(), this.copiedExecutable, 1500);
    this.announce(ok ? 'All commands copied' : 'Copy failed');
    return ok;
  }

  async copyCommandItem(item: GeneratedCommandItem, event?: Event): Promise<boolean> {
    if (event) event.stopPropagation();
    const ok = await copyWithKeySignal(item.command, item.id, this.copiedCommandKey, 1500);
    this.announce(ok ? `${item.label} copied` : 'Copy failed');
    return ok;
  }

  private announce(message: string): void {
    const next = message === this.lastAnnouncement ? `${message}\u00A0` : message;
    this.lastAnnouncement = message;
    this.liveAnnouncement.set('');
    queueMicrotask(() => this.liveAnnouncement.set(next));
  }

  setAction(action: CliAction): void {
    this.activeAction.set(action);
    this.generate();
  }

  setMode(mode: CliMode): void {
    this.cliMode.set(mode);
    this.generate();
  }

  isCommentLine(line: string): boolean {
    return line.trimStart().startsWith('#');
  }

  private quotePowerShell(value: string): string {
    const singleLine = value.replace(/[\r\n\u0085\u2028\u2029]/g, ' ');
    return `'${singleLine.replace(/'/g, "''")}'`;
  }

  private safeCommentText(value: string): string {
    return value.replace(/[\r\n\u0085\u2028\u2029]/g, ' ');
  }

  private bundleExecutablePath(): string {
    const path = this.bundleOutputFile.trim() || 'efbundle';
    return /^(?:[A-Za-z]:[\\/]|\\\\|\/|\.{1,2}[\\/])/.test(path) ? path : `./${path}`;
  }

  generate(): void {
    const snapshot = untracked(() => this.readToolState());
    const signature = JSON.stringify([snapshot.input, snapshot.options, this.connectionString]);
    if (signature === this.lastGenerationSignature) return;
    this.lastGenerationSignature = signature;

    const action = this.activeAction();
    const { scriptLines, items } =
      this.cliMode() === 'dotnet'
        ? this.generateDotnetCli(action)
        : this.generatePmc(action);

    this.commandItems.set(items);
    this.result.set(scriptLines.join('\n'));
    this.toolState()?.save(this.readToolState());
  }

  private dotnetFlags(includeNoBuild = true, includeContext = true): string {
    const p = this.project.trim() ? `-p ${this.quotePowerShell(this.project.trim())}` : '';
    const s = this.startupProject.trim() ? `-s ${this.quotePowerShell(this.startupProject.trim())}` : '';
    const c =
      includeContext && this.contextName.trim()
        ? `-c ${this.quotePowerShell(this.contextName.trim())}`
        : '';
    const nb = includeNoBuild && this.noBuild ? '--no-build' : '';
    const v = this.verbose ? '-v' : '';
    return [p, s, c, nb, v].filter(Boolean).join(' ');
  }

  private pmcFlags(): string {
    const p = this.project.trim()
      ? `-Project ${this.quotePowerShell(this.project.trim())}`
      : '';
    const s = this.startupProject.trim()
      ? `-StartupProject ${this.quotePowerShell(this.startupProject.trim())}`
      : '';
    const c = this.contextName.trim()
      ? `-Context ${this.quotePowerShell(this.contextName.trim())}`
      : '';
    const v = this.verbose ? '-Verbose' : '';
    return [p, s, c, v].filter(Boolean).join(' ');
  }

  private generateDotnetCli(action: CliAction): {
    scriptLines: string[];
    items: GeneratedCommandItem[];
  } {
    const common = this.dotnetFlags();

    switch (action) {
      case 'add': {
        const name = this.quotePowerShell(this.migrationName.trim() || 'InitialMigration');
        const o = this.outputDir.trim()
          ? `-o ${this.quotePowerShell(this.outputDir.trim())}`
          : '';
        const addCmd = `dotnet ef migrations add ${name} ${[common, o].filter(Boolean).join(' ')}`.trim();
        const listCmd = `dotnet ef migrations list ${common}`.trim();
        return {
          scriptLines: [
            '# Add a new migration',
            addCmd,
            '',
            '# Verify build and pending migrations list:',
            listCmd,
          ],
          items: [
            {
              id: 'add-primary',
              label: 'Add Migration',
              description: 'Creates the migration file and updates the model snapshot.',
              command: addCmd,
              kind: 'primary',
            },
            {
              id: 'add-list',
              label: 'Verify Pending Migrations',
              description: 'Verify the project builds and inspect applied vs pending migrations.',
              command: listCmd,
              kind: 'secondary',
            },
          ],
        };
      }
      case 'update': {
        const target = this.targetMigration.trim();
        const conn = this.connectionString.trim()
          ? `--connection ${this.quotePowerShell(this.connectionString.trim())}`
          : '';
        const updateCmd =
          `dotnet ef database update ${target ? `${this.quotePowerShell(target)} ` : ''}${[common, conn].filter(Boolean).join(' ')}`.trim();
        const rollbackEmptyCmd = `dotnet ef database update 0 ${common}`.trim();
        const scriptLines = [
          '# Update database to the latest (or specific) migration',
          updateCmd,
          '',
          '# Useful Rollback Tips:',
          `# Rollback to initial empty DB: ${rollbackEmptyCmd}`,
        ];
        const items: GeneratedCommandItem[] = [
          {
            id: 'update-primary',
            label: target ? `Update to '${this.safeCommentText(target)}'` : 'Update to Latest',
            description: target
              ? 'Migrates the database up or down to the specified target migration.'
              : 'Applies all pending migrations to the database.',
            command: updateCmd,
            kind: 'primary',
          },
          {
            id: 'update-rollback-empty',
            label: 'Rollback to Empty DB (0)',
            description: 'Reverts all applied migrations back to an empty schema.',
            command: rollbackEmptyCmd,
            kind: 'tip',
            caution: true,
          },
        ];
        if (target) {
          const commentTarget = this.safeCommentText(target);
          const rollbackTargetCmd =
            `dotnet ef database update ${this.quotePowerShell(target)} ${common}`.trim();
          scriptLines.push(`# Rollback to target '${commentTarget}': ${rollbackTargetCmd}`);
          items.push({
            id: 'update-rollback-target',
            label: `Target '${commentTarget}' (default connection)`,
            description: 'Same target migration using the project’s configured connection string.',
            command: rollbackTargetCmd,
            kind: 'tip',
          });
        }
        return { scriptLines, items };
      }
      case 'script': {
        const out = this.scriptOutputFile.trim()
          ? `-o ${this.quotePowerShell(this.scriptOutputFile.trim())}`
          : '';
        const idemp = this.idempotent ? '--idempotent' : '';
        const from = this.fromMigration.trim();
        const to = this.toMigration.trim();
        const range =
          from && to
            ? `${this.quotePowerShell(from)} ${this.quotePowerShell(to)}`
            : from
              ? this.quotePowerShell(from)
              : to
                ? `0 ${this.quotePowerShell(to)}`
                : '';
        const scriptCmd =
          `dotnet ef migrations script ${range ? range + ' ' : ''}${[idemp, out, common].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: [
            '# Generate idempotent SQL deployment script for CI/CD or DBA review',
            scriptCmd,
          ],
          items: [
            {
              id: 'script-primary',
              label: this.idempotent ? 'Generate Idempotent SQL Script' : 'Generate SQL Script',
              description: this.idempotent
                ? 'Wraps each migration in an existence check so the script is safe to re-run.'
                : 'Outputs raw SQL statements for the selected migration range.',
              command: scriptCmd,
              kind: 'primary',
            },
          ],
        };
      }
      case 'remove': {
        const f = this.force ? '--force' : '';
        const removeCmd = `dotnet ef migrations remove ${[f, common].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: [
            '# Revert the last created migration (before applying to DB)',
            removeCmd,
          ],
          items: [
            {
              id: 'remove-primary',
              label: 'Remove Last Migration',
              description: this.force
                ? 'Force-removes the last migration even if already applied. Database schema is not automatically rolled back.'
                : 'Deletes the last migration files if it has not been applied to the database.',
              command: removeCmd,
              kind: 'primary',
              caution: true,
            },
          ],
        };
      }
      case 'scaffold': {
        const conn = this.quotePowerShell(
          this.connectionString.trim() || 'Server=localhost;Database=AppDb;',
        );
        const prov = this.provider.trim() || 'Microsoft.EntityFrameworkCore.SqlServer';
        const o = this.outputDir.trim()
          ? `-o ${this.quotePowerShell(this.outputDir.trim())}`
          : `-o ${this.quotePowerShell('Models')}`;
        const da = this.useDataAnnotations ? '--data-annotations' : '';
        const f = this.force ? '--force' : '';
        const scaffoldCmd =
          `dotnet ef dbcontext scaffold ${conn} ${this.quotePowerShell(prov)} ${[o, this.dotnetFlags(true, true), da, f].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: [
            '# Reverse Engineer (Scaffold) entities & DbContext from existing database',
            scaffoldCmd,
          ],
          items: [
            {
              id: 'scaffold-primary',
              label: 'Scaffold Entities & DbContext',
              description: this.force
                ? 'Regenerates model files and overwrites existing files in the output directory.'
                : 'Generates entity classes and DbContext code from the target database schema.',
              command: scaffoldCmd,
              kind: 'primary',
              caution: this.force,
            },
          ],
        };
      }
      case 'bundle': {
        const out = this.bundleOutputFile.trim()
          ? `-o ${this.quotePowerShell(this.bundleOutputFile.trim())}`
          : '';
        const r = this.runtime.trim()
          ? `-r ${this.quotePowerShell(this.runtime.trim())}`
          : '';
        const f = this.force ? '--force' : '';
        const connection = this.connectionString.trim()
          ? ` --connection ${this.quotePowerShell(this.connectionString.trim())}`
          : '';
        const buildCmd =
          `dotnet ef migrations bundle ${[out, r, f, common].filter(Boolean).join(' ')}`.trim();
        const runCmd = `& ${this.quotePowerShell(this.bundleExecutablePath())}${connection}`;
        return {
          scriptLines: [
            '# Create a self-contained migration executable bundle (for container startup / pipelines)',
            buildCmd,
            '',
            '# Run the generated bundle against target database:',
            runCmd,
          ],
          items: [
            {
              id: 'bundle-build',
              label: 'Build Bundle Executable',
              description: 'Compiles migrations into a standalone executable you can ship with deployments.',
              command: buildCmd,
              kind: 'primary',
            },
            {
              id: 'bundle-run',
              label: 'Run Bundle Executable',
              description: 'Executes the built bundle against the target database.',
              command: runCmd,
              kind: 'secondary',
            },
          ],
        };
      }
    }
  }

  private generatePmc(action: CliAction): {
    scriptLines: string[];
    items: GeneratedCommandItem[];
  } {
    const common = this.pmcFlags();

    switch (action) {
      case 'add': {
        const name = this.quotePowerShell(this.migrationName.trim() || 'InitialMigration');
        const o = this.outputDir.trim()
          ? `-OutputDir ${this.quotePowerShell(this.outputDir.trim())}`
          : '';
        const addCmd = `Add-Migration ${name} ${[common, o].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: ['# Package Manager Console (PMC) - Add Migration', addCmd],
          items: [
            {
              id: 'pmc-add-primary',
              label: 'Add-Migration',
              description: 'Scaffolds a new migration class in Visual Studio Package Manager Console.',
              command: addCmd,
              kind: 'primary',
            },
          ],
        };
      }
      case 'update': {
        const target = this.targetMigration.trim();
        const conn = this.connectionString.trim()
          ? `-Connection ${this.quotePowerShell(this.connectionString.trim())}`
          : '';
        const updateCmd =
          `Update-Database ${target ? `-TargetMigration ${this.quotePowerShell(target)} ` : ''}${[common, conn].filter(Boolean).join(' ')}`.trim();
        const rollbackEmptyCmd = `Update-Database -TargetMigration 0 ${common}`.trim();
        return {
          scriptLines: ['# Package Manager Console (PMC) - Update Database', updateCmd],
          items: [
            {
              id: 'pmc-update-primary',
              label: target ? `Update-Database (${this.safeCommentText(target)})` : 'Update-Database',
              description: target
                ? 'Applies or rolls back migrations to match the specified target migration.'
                : 'Applies all pending migrations to the configured database.',
              command: updateCmd,
              kind: 'primary',
            },
            {
              id: 'pmc-update-rollback-empty',
              label: 'Rollback to Empty DB (0)',
              description: 'Reverts all applied migrations back to an empty schema.',
              command: rollbackEmptyCmd,
              kind: 'tip',
              caution: true,
            },
          ],
        };
      }
      case 'script': {
        const out = this.scriptOutputFile.trim()
          ? `-Output ${this.quotePowerShell(this.scriptOutputFile.trim())}`
          : '';
        const idemp = this.idempotent ? '-Idempotent' : '';
        const from = this.fromMigration.trim()
          ? `-From ${this.quotePowerShell(this.fromMigration.trim())}`
          : '';
        const to = this.toMigration.trim()
          ? `-To ${this.quotePowerShell(this.toMigration.trim())}`
          : '';
        const scriptCmd =
          `Script-Migration ${[from, to, idemp, out, common].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: ['# Package Manager Console (PMC) - Script Migration', scriptCmd],
          items: [
            {
              id: 'pmc-script-primary',
              label: this.idempotent ? 'Script-Migration (Idempotent)' : 'Script-Migration',
              description: 'Generates a SQL script for the selected migration range.',
              command: scriptCmd,
              kind: 'primary',
            },
          ],
        };
      }
      case 'remove': {
        const f = this.force ? '-Force' : '';
        const removeCmd = `Remove-Migration ${[f, common].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: ['# Package Manager Console (PMC) - Remove Migration', removeCmd],
          items: [
            {
              id: 'pmc-remove-primary',
              label: 'Remove-Migration',
              description: this.force
                ? 'Force-removes the last migration even if already applied.'
                : 'Removes the last unapplied migration files.',
              command: removeCmd,
              kind: 'primary',
              caution: true,
            },
          ],
        };
      }
      case 'scaffold': {
        const conn = this.quotePowerShell(
          this.connectionString.trim() || 'Server=localhost;Database=AppDb;',
        );
        const prov = this.quotePowerShell(
          this.provider.trim() || 'Microsoft.EntityFrameworkCore.SqlServer',
        );
        const o = this.outputDir.trim()
          ? `-OutputDir ${this.quotePowerShell(this.outputDir.trim())}`
          : `-OutputDir ${this.quotePowerShell('Models')}`;
        const da = this.useDataAnnotations ? '-DataAnnotations' : '';
        const f = this.force ? '-Force' : '';
        const scaffoldCmd =
          `Scaffold-DbContext ${conn} ${prov} ${[o, common, da, f].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: ['# Package Manager Console (PMC) - Scaffold DbContext', scaffoldCmd],
          items: [
            {
              id: 'pmc-scaffold-primary',
              label: 'Scaffold-DbContext',
              description: this.force
                ? 'Overwrites existing entity and DbContext files in the output directory.'
                : 'Generates entity classes and DbContext code from the target database.',
              command: scaffoldCmd,
              kind: 'primary',
              caution: this.force,
            },
          ],
        };
      }
      case 'bundle': {
        const out = this.bundleOutputFile.trim()
          ? `-o ${this.quotePowerShell(this.bundleOutputFile.trim())}`
          : '';
        const r = this.runtime.trim()
          ? `-r ${this.quotePowerShell(this.runtime.trim())}`
          : '';
        const f = this.force ? '--force' : '';
        const buildCmd =
          `dotnet ef migrations bundle ${[out, r, f, this.dotnetFlags(true, true)].filter(Boolean).join(' ')}`.trim();
        return {
          scriptLines: [
            '# Note: Migration bundles are created via the dotnet CLI tool:',
            buildCmd,
          ],
          items: [
            {
              id: 'pmc-bundle-build',
              label: 'Build Bundle Executable (dotnet CLI)',
              description:
                'Migration bundles have no PMC cmdlet — run this command via the dotnet ef CLI tool.',
              command: buildCmd,
              kind: 'primary',
            },
          ],
        };
      }
    }
  }
}
