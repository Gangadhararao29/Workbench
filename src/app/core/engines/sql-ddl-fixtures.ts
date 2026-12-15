/**
 * Real-world SQL DDL test fixtures spanning SQL Server (SSMS), PostgreSQL (pg_dump),
 * MySQL (mysqldump), SQLite (sqlite3 .dump), and unsupported/incomplete edge cases.
 */

export const TSQL_ECOMMERCE_V1 = `
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

CREATE TABLE [dbo].[Customers] (
  [Id] [int] IDENTITY(1,1) NOT NULL,
  [Email] [nvarchar](255) NOT NULL,
  [FullName] [nvarchar](120) NOT NULL,
  [Status] [varchar](20) NOT NULL CONSTRAINT [DF_Customers_Status] DEFAULT ('Active'),
  [LegacyTier] [int] NULL,
  [CreatedAt] [datetime2](7) NOT NULL CONSTRAINT [DF_Customers_CreatedAt] DEFAULT (getutcdate()),
  CONSTRAINT [PK_Customers] PRIMARY KEY CLUSTERED ([Id] ASC) WITH (PAD_INDEX = OFF, STATISTICS_NORECOMPUTE = OFF) ON [PRIMARY],
  CONSTRAINT [UQ_Customers_Email] UNIQUE NONCLUSTERED ([Email] ASC),
  CONSTRAINT [CK_Customers_Status] CHECK ([Status] IN ('Active', 'Suspended', 'Closed'))
) ON [PRIMARY]
GO

CREATE TABLE [dbo].[Orders] (
  [Id] [int] IDENTITY(1,1) NOT NULL,
  [CustomerId] [int] NOT NULL,
  [OrderNumber] [nvarchar](40) NOT NULL,
  [TotalAmount] [decimal](18, 2) NOT NULL DEFAULT ((0)),
  [IsDeleted] [bit] NOT NULL DEFAULT ((0)),
  CONSTRAINT [PK_Orders] PRIMARY KEY CLUSTERED ([Id] ASC) ON [PRIMARY],
  CONSTRAINT [UQ_Orders_OrderNumber] UNIQUE ([OrderNumber]),
  CONSTRAINT [CK_Orders_Total] CHECK ([TotalAmount] >= (0))
) ON [PRIMARY]
GO

ALTER TABLE [dbo].[Orders] WITH CHECK ADD CONSTRAINT [FK_Orders_Customers] FOREIGN KEY ([CustomerId])
REFERENCES [dbo].[Customers] ([Id]) ON DELETE NO ACTION
GO
ALTER TABLE [dbo].[Orders] CHECK CONSTRAINT [FK_Orders_Customers]
GO

CREATE NONCLUSTERED INDEX [IX_Orders_CustomerId] ON [dbo].[Orders] ([CustomerId] ASC)
INCLUDE ([OrderNumber], [TotalAmount])
WHERE ([IsDeleted] = (0))
WITH (ONLINE = OFF) ON [PRIMARY]
GO

CREATE TABLE [dbo].[LegacyAuditLog] (
  [Id] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
  [Payload] [nvarchar](MAX) NULL
)
GO
`;

export const TSQL_ECOMMERCE_V2 = `
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

CREATE TABLE [dbo].[Customers] (
  [Id] [int] IDENTITY(1,1) NOT NULL,
  [TenantId] [uniqueidentifier] NOT NULL,
  [Email] [nvarchar](320) NOT NULL,
  [FullName] [nvarchar](120) NOT NULL,
  [Status] [varchar](20) NOT NULL CONSTRAINT [DF_Customers_Status] DEFAULT ('Active'),
  [CreatedAt] [datetime2](7) NOT NULL CONSTRAINT [DF_Customers_CreatedAt] DEFAULT (getutcdate()),
  CONSTRAINT [PK_Customers] PRIMARY KEY CLUSTERED ([Id] ASC) ON [PRIMARY],
  CONSTRAINT [UQ_Customers_Email] UNIQUE NONCLUSTERED ([TenantId] ASC, [Email] ASC),
  CONSTRAINT [CK_Customers_Status] CHECK ([Status] IN ('Active', 'Suspended', 'Closed', 'Pending'))
) ON [PRIMARY]
GO

CREATE TABLE [dbo].[Orders] (
  [Id] [int] IDENTITY(1,1) NOT NULL,
  [CustomerId] [int] NOT NULL,
  [OrderNumber] [nvarchar](40) NOT NULL,
  [TotalAmount] [decimal](18, 2) NOT NULL DEFAULT ((0)),
  [CurrencyCode] [char](3) NOT NULL DEFAULT ('USD'),
  [IsDeleted] [bit] NOT NULL DEFAULT ((0)),
  CONSTRAINT [PK_Orders] PRIMARY KEY CLUSTERED ([Id] ASC) ON [PRIMARY],
  CONSTRAINT [UQ_Orders_OrderNumber] UNIQUE ([OrderNumber]),
  CONSTRAINT [CK_Orders_Total] CHECK ([TotalAmount] >= (0))
) ON [PRIMARY]
GO

ALTER TABLE [dbo].[Orders] WITH CHECK ADD CONSTRAINT [FK_Orders_Customers] FOREIGN KEY ([CustomerId])
REFERENCES [dbo].[Customers] ([Id]) ON DELETE CASCADE
GO
ALTER TABLE [dbo].[Orders] CHECK CONSTRAINT [FK_Orders_Customers]
GO

CREATE NONCLUSTERED INDEX [IX_Orders_CustomerId] ON [dbo].[Orders] ([CustomerId] ASC, [IsDeleted] ASC)
INCLUDE ([OrderNumber], [TotalAmount], [CurrencyCode])
WHERE ([IsDeleted] = (0))
GO

CREATE TABLE [dbo].[Invoices] (
  [Id] [int] IDENTITY(1,1) NOT NULL,
  [OrderId] [int] NOT NULL,
  [IssuedAt] [datetime2](7) NOT NULL DEFAULT (getutcdate()),
  CONSTRAINT [PK_Invoices] PRIMARY KEY CLUSTERED ([Id] ASC),
  CONSTRAINT [FK_Invoices_Orders] FOREIGN KEY ([OrderId]) REFERENCES [dbo].[Orders] ([Id])
)
GO
`;

export const POSTGRES_SAAS_V1 = `
SET statement_timeout = 0;
SET client_encoding = 'UTF8';
SELECT pg_catalog.set_config('search_path', '', false);

CREATE TABLE public.organizations (
  id BIGSERIAL NOT NULL,
  slug VARCHAR(64) NOT NULL,
  plan VARCHAR(32) NOT NULL DEFAULT 'free'::character varying,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMP WITH TIME ZONE NULL
);

ALTER TABLE ONLY public.organizations OWNER TO postgres;

ALTER TABLE ONLY public.organizations
  ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.organizations
  ADD CONSTRAINT uq_organizations_slug UNIQUE (slug);

ALTER TABLE ONLY public.organizations
  ADD CONSTRAINT ck_organizations_plan CHECK (plan IN ('free', 'pro', 'enterprise'));

CREATE UNIQUE INDEX idx_organizations_active_slug
  ON public.organizations USING btree (slug)
  WHERE (deleted_at IS NULL);

COMMENT ON TABLE public.organizations IS 'Tenant organizations';
`;

export const POSTGRES_SAAS_V2 = `
SET statement_timeout = 0;
SET client_encoding = 'UTF8';
SELECT pg_catalog.set_config('search_path', '', false);

CREATE TABLE public.organizations (
  id BIGSERIAL NOT NULL,
  slug VARCHAR(80) NOT NULL,
  plan VARCHAR(32) NOT NULL DEFAULT 'starter'::character varying,
  tags TEXT[] NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMP WITH TIME ZONE NULL
);

ALTER TABLE ONLY public.organizations OWNER TO postgres;

ALTER TABLE ONLY public.organizations
  ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.organizations
  ADD CONSTRAINT uq_organizations_slug UNIQUE (slug);

ALTER TABLE ONLY public.organizations
  ADD CONSTRAINT ck_organizations_plan CHECK (plan IN ('starter', 'pro', 'enterprise'));

CREATE UNIQUE INDEX idx_organizations_active_slug
  ON public.organizations USING btree (slug)
  WHERE (deleted_at IS NULL);

CREATE INDEX idx_organizations_created_desc
  ON public.organizations USING btree (created_at DESC);

CREATE TABLE public.api_keys (
  id UUID NOT NULL,
  org_id BIGINT NOT NULL,
  key_hash VARCHAR(128) NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NULL,
  CONSTRAINT api_keys_pkey PRIMARY KEY (id),
  CONSTRAINT fk_api_keys_org FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE,
  CONSTRAINT uq_api_keys_hash UNIQUE (key_hash)
);
`;

export const MYSQL_INVENTORY_V1 = `
/*!40101 SET NAMES utf8mb4 */;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE \`categories\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`code\` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  \`name\` VARCHAR(100) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_categories_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`products\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`category_id\` INT UNSIGNED NOT NULL,
  \`sku\` VARCHAR(64) NOT NULL,
  \`status\` ENUM('draft', 'active', 'archived') NOT NULL DEFAULT 'draft',
  \`unit_price\` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_products_sku\` (\`sku\`),
  KEY \`idx_products_status\` (\`status\`),
  CONSTRAINT \`ck_products_price\` CHECK ((\`unit_price\` >= 0)),
  CONSTRAINT \`fk_products_category\` FOREIGN KEY (\`category_id\`) REFERENCES \`categories\` (\`id\`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

export const MYSQL_INVENTORY_V2 = `
/*!40101 SET NAMES utf8mb4 */;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE \`categories\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`code\` VARCHAR(48) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_categories_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE \`products\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`category_id\` INT UNSIGNED NOT NULL,
  \`sku\` VARCHAR(64) NOT NULL,
  \`status\` ENUM('draft', 'active', 'discontinued', 'archived') NOT NULL DEFAULT 'draft',
  \`unit_price\` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  \`weight_grams\` INT UNSIGNED NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_products_sku\` (\`sku\`),
  KEY \`idx_products_cat_status\` (\`category_id\`, \`status\`),
  CONSTRAINT \`ck_products_price\` CHECK ((\`unit_price\` > 0)),
  CONSTRAINT \`fk_products_category\` FOREIGN KEY (\`category_id\`) REFERENCES \`categories\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

export const SQLITE_SYNC_V1 = `
PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;

CREATE TABLE "workspaces" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "quota_mb" INTEGER NOT NULL DEFAULT 100,
  CONSTRAINT "ck_workspaces_quota" CHECK ("quota_mb" > 0)
);

CREATE TABLE "notes" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "workspace_id" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NULL,
  "is_archived" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "fk_notes_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE
);

CREATE INDEX "idx_notes_workspace" ON "notes" ("workspace_id");
CREATE UNIQUE INDEX "idx_notes_active_title" ON "notes" ("workspace_id", "title") WHERE ("is_archived" = 0);

COMMIT;
`;

export const SQLITE_SYNC_V2 = `
PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;

CREATE TABLE "workspaces" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "quota_mb" INTEGER NOT NULL DEFAULT 500,
  "is_active" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "ck_workspaces_quota" CHECK ("quota_mb" >= 50)
);

CREATE TABLE "notes" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  "workspace_id" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NULL,
  "is_archived" INTEGER NOT NULL DEFAULT 0,
  "synced_at" TEXT NULL,
  CONSTRAINT "fk_notes_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE
);

CREATE INDEX "idx_notes_workspace_archived" ON "notes" ("workspace_id", "is_archived");
CREATE UNIQUE INDEX "idx_notes_active_title" ON "notes" ("workspace_id", "title") WHERE ("is_archived" = 0);

COMMIT;
`;

export const UNSUPPORTED_POSTGRES_WITH_VIEWS_AND_TRIGGERS = `
CREATE TABLE public.accounts (
  id SERIAL PRIMARY KEY,
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE VIEW public.positive_accounts AS
  SELECT id, balance FROM public.accounts WHERE balance > 0;
`;

