import { Component, Injector, Input, OnInit, computed, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import { copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { defaultToolStateFor } from '../../../core/tool/tool-state-defaults';

type CliAction = 'add' | 'update' | 'script' | 'remove' | 'scaffold' | 'bundle';
type CliMode = 'dotnet' | 'pmc';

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
  commandOutputLines = computed(() => this.result().split('\n'));
  executableCommands = computed(() =>
    this.commandOutputLines()
      .filter((line) => line.trim().length > 0 && !this.isCommentLine(line))
      .join('\n'),
  );
  copied = signal(false);
  copiedExecutable = signal(false);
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

  copyResult(): void {
    copyWithSignal(this.result(), this.copied, 1500);
  }

  copyExecutable(): void {
    copyWithSignal(this.executableCommands(), this.copiedExecutable, 1500);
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
    const commands =
      this.cliMode() === 'dotnet'
        ? this.generateDotnetCli(action)
        : this.generatePmc(action);

    this.result.set(commands.join('\n'));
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

  private generateDotnetCli(action: CliAction): string[] {
    const common = this.dotnetFlags();

    switch (action) {
      case 'add': {
        const name = this.quotePowerShell(this.migrationName.trim() || 'InitialMigration');
        const o = this.outputDir.trim()
          ? `-o ${this.quotePowerShell(this.outputDir.trim())}`
          : '';
        return [
          '# Add a new migration',
          `dotnet ef migrations add ${name} ${[common, o].filter(Boolean).join(' ')}`.trim(),
          '',
          '# Verify build and pending migrations list:',
          `dotnet ef migrations list ${common}`.trim(),
        ];
      }
      case 'update': {
        const target = this.targetMigration.trim();
        const conn = this.connectionString.trim()
          ? `--connection ${this.quotePowerShell(this.connectionString.trim())}`
          : '';
        const lines = [
          '# Update database to the latest (or specific) migration',
          `dotnet ef database update ${target ? `${this.quotePowerShell(target)} ` : ''}${[common, conn].filter(Boolean).join(' ')}`.trim(),
          '',
          '# Useful Rollback Tips:',
          `# Rollback to initial empty DB: dotnet ef database update 0 ${common}`.trim(),
        ];
        if (target) {
          const commentTarget = this.safeCommentText(target);
          lines.push(
            `# Rollback to target '${commentTarget}': dotnet ef database update ${this.quotePowerShell(target)} ${common}`.trim(),
          );
        }
        return lines;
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
        return [
          '# Generate idempotent SQL deployment script for CI/CD or DBA review',
          `dotnet ef migrations script ${range ? range + ' ' : ''}${[idemp, out, common].filter(Boolean).join(' ')}`.trim(),
        ];
      }
      case 'remove': {
        const f = this.force ? '--force' : '';
        return [
          '# Revert the last created migration (before applying to DB)',
          `dotnet ef migrations remove ${[f, common].filter(Boolean).join(' ')}`.trim(),
        ];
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
        return [
          '# Reverse Engineer (Scaffold) entities & DbContext from existing database',
          `dotnet ef dbcontext scaffold ${conn} ${this.quotePowerShell(prov)} ${[o, this.dotnetFlags(true, true), da, f].filter(Boolean).join(' ')}`.trim(),
        ];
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
        return [
          '# Create a self-contained migration executable bundle (for container startup / pipelines)',
          `dotnet ef migrations bundle ${[out, r, f, common].filter(Boolean).join(' ')}`.trim(),
          '',
          '# Run the generated bundle against target database:',
          `& ${this.quotePowerShell(this.bundleExecutablePath())}${connection}`,
        ];
      }
    }
  }

  private generatePmc(action: CliAction): string[] {
    const common = this.pmcFlags();

    switch (action) {
      case 'add': {
        const name = this.quotePowerShell(this.migrationName.trim() || 'InitialMigration');
        const o = this.outputDir.trim()
          ? `-OutputDir ${this.quotePowerShell(this.outputDir.trim())}`
          : '';
        return [
          '# Package Manager Console (PMC) - Add Migration',
          `Add-Migration ${name} ${[common, o].filter(Boolean).join(' ')}`.trim(),
        ];
      }
      case 'update': {
        const target = this.targetMigration.trim();
        const conn = this.connectionString.trim()
          ? `-Connection ${this.quotePowerShell(this.connectionString.trim())}`
          : '';
        return [
          '# Package Manager Console (PMC) - Update Database',
          `Update-Database ${target ? `-TargetMigration ${this.quotePowerShell(target)} ` : ''}${[common, conn].filter(Boolean).join(' ')}`.trim(),
        ];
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
        return [
          '# Package Manager Console (PMC) - Script Migration',
          `Script-Migration ${[from, to, idemp, out, common].filter(Boolean).join(' ')}`.trim(),
        ];
      }
      case 'remove': {
        const f = this.force ? '-Force' : '';
        return [
          '# Package Manager Console (PMC) - Remove Migration',
          `Remove-Migration ${[f, common].filter(Boolean).join(' ')}`.trim(),
        ];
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
        return [
          '# Package Manager Console (PMC) - Scaffold DbContext',
          `Scaffold-DbContext ${conn} ${prov} ${[o, common, da, f].filter(Boolean).join(' ')}`.trim(),
        ];
      }
      case 'bundle': {
        const out = this.bundleOutputFile.trim()
          ? `-o ${this.quotePowerShell(this.bundleOutputFile.trim())}`
          : '';
        const r = this.runtime.trim()
          ? `-r ${this.quotePowerShell(this.runtime.trim())}`
          : '';
        const f = this.force ? '--force' : '';
        return [
          '# Note: Migration bundles are created via the dotnet CLI tool:',
          `dotnet ef migrations bundle ${[out, r, f, this.dotnetFlags(true, true)].filter(Boolean).join(' ')}`.trim(),
        ];
      }
    }
  }
}
