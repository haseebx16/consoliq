CREATE TYPE "public"."fx_source" AS ENUM('manual', 'auto');--> statement-breakpoint
ALTER TABLE "fx_rates" ADD COLUMN "source" "fx_source" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "fx_rates" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "fx_rates" ADD COLUMN "fetched_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE "fx_rate_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"period_id" uuid NOT NULL,
	"currency" char(3) NOT NULL,
	"source" "fx_source" NOT NULL,
	"provider" text,
	"closing" numeric(20, 10) NOT NULL,
	"average" numeric(20, 10) NOT NULL,
	"historical" numeric(20, 10) NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "fx_rate_logs" ADD CONSTRAINT "fx_rate_logs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_rate_logs" ADD CONSTRAINT "fx_rate_logs_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_rate_logs" ADD CONSTRAINT "fx_rate_logs_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fx_rate_log_period_idx" ON "fx_rate_logs" USING btree ("period_id","created_at");
