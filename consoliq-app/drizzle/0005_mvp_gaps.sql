ALTER TABLE "periods" ADD COLUMN "special_period" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DROP INDEX IF EXISTS "period_org_ym_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "period_org_ym_sp_uq" ON "periods" USING btree ("org_id","year","month","special_period");--> statement-breakpoint
CREATE TYPE "public"."cash_flow_class" AS ENUM('none','cash','operating','investing','financing');--> statement-breakpoint
ALTER TABLE "group_accounts" ADD COLUMN "cash_flow_class" "cash_flow_class" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "trial_balances" ADD COLUMN "source" text DEFAULT 'upload' NOT NULL;--> statement-breakpoint
CREATE TABLE "api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_prefix" text NOT NULL,
	"scopes" text[] NOT NULL,
	"created_by" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_token_hash_uq" ON "api_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "api_token_org_idx" ON "api_tokens" USING btree ("org_id");--> statement-breakpoint
UPDATE "group_accounts" SET "cash_flow_class" = 'cash' WHERE "code" = '1800';--> statement-breakpoint
UPDATE "group_accounts" SET "cash_flow_class" = 'operating' WHERE "code" IN ('1500','1600','1650','1700','2500','2550','2600','2700','4000','4100','4500','4600','4700','5000','5100','6000','6100','6200','6300','6400','7000','8000','8900');--> statement-breakpoint
UPDATE "group_accounts" SET "cash_flow_class" = 'investing' WHERE "code" IN ('1000','1100','1200','1250','1300','1350','1400');--> statement-breakpoint
UPDATE "group_accounts" SET "cash_flow_class" = 'financing' WHERE "code" IN ('2000','2100','2150','2200','2800','3000','3100','3200','3300','3900');
