CREATE TYPE "public"."system_tag" AS ENUM('investment_in_subsidiaries', 'share_capital', 'retained_earnings', 'translation_reserve', 'nci_equity', 'nci_profit', 'goodwill');--> statement-breakpoint
ALTER TABLE "group_accounts" ADD COLUMN "system_tag" "system_tag";--> statement-breakpoint
CREATE UNIQUE INDEX "group_account_org_tag_uq" ON "group_accounts" USING btree ("org_id","system_tag");