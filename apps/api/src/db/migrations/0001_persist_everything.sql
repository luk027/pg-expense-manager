CREATE TYPE "public"."settlement_type" AS ENUM('monthly', 'immediate');--> statement-breakpoint
ALTER TYPE "public"."member_status" ADD VALUE 'archived';--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"sender_user_id" uuid,
	"event_type" varchar(50) NOT NULL,
	"title" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"url" varchar(300) NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rent_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"previous_rent_paise" bigint NOT NULL,
	"new_rent_paise" bigint NOT NULL,
	"effective_period" varchar(7) NOT NULL,
	"reason" varchar(200),
	"changed_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "settlement_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"amount_paise" bigint NOT NULL,
	"description" varchar(300) NOT NULL,
	"original_period" varchar(7) NOT NULL,
	"settlement_period" varchar(7) NOT NULL,
	"settlement_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_idempotency_key_unique";--> statement-breakpoint
ALTER TABLE "water_deliveries" DROP CONSTRAINT "water_deliveries_idempotency_key_unique";--> statement-breakpoint
DROP INDEX "settlements_room_period_unique";--> statement-breakpoint
ALTER TABLE "landlord_payments" ALTER COLUMN "settlement_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "idempotency_key" SET DATA TYPE varchar(100);--> statement-breakpoint
ALTER TABLE "rooms" ALTER COLUMN "settlement_day" SET DEFAULT 31;--> statement-breakpoint
ALTER TABLE "water_deliveries" ALTER COLUMN "idempotency_key" SET DATA TYPE varchar(100);--> statement-breakpoint
ALTER TABLE "landlord_payments" ADD COLUMN "period" varchar(7);--> statement-breakpoint
ALTER TABLE "settlement_member_shares" ADD COLUMN "adjustment_paise" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "settlement_member_shares" ADD COLUMN "expense_paid_paise" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "settlement_member_shares" ADD COLUMN "carried_to_settlement_id" uuid;--> statement-breakpoint
ALTER TABLE "settlements" ADD COLUMN "type" "settlement_type" DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "settlements" ADD COLUMN "expense_id" uuid;--> statement-breakpoint
ALTER TABLE "settlements" ADD COLUMN "total_services_paise" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "settlements" ADD COLUMN "total_adjustments_paise" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "settlements" ADD COLUMN "statement" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "water_deliveries" ADD COLUMN "settlement_period" varchar(7);--> statement-breakpoint
ALTER TABLE "water_deliveries" ADD COLUMN "settlement_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rent_history" ADD CONSTRAINT "rent_history_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rent_history" ADD CONSTRAINT "rent_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_adjustments" ADD CONSTRAINT "settlement_adjustments_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_adjustments" ADD CONSTRAINT "settlement_adjustments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_adjustments" ADD CONSTRAINT "settlement_adjustments_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_adjustments" ADD CONSTRAINT "settlement_adjustments_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_recipient_idx" ON "notifications" USING btree ("recipient_user_id","room_id","created_at");--> statement-breakpoint
CREATE INDEX "rent_history_room_idx" ON "rent_history" USING btree ("room_id","effective_period");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "settlement_adjustments_period_idx" ON "settlement_adjustments" USING btree ("room_id","settlement_period");--> statement-breakpoint
ALTER TABLE "settlement_member_shares" ADD CONSTRAINT "settlement_member_shares_carried_to_settlement_id_settlements_id_fk" FOREIGN KEY ("carried_to_settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "water_deliveries" ADD CONSTRAINT "water_deliveries_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "landlord_payments_period_idx" ON "landlord_payments" USING btree ("room_id","period");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_room_idempotency_unique" ON "payments" USING btree ("room_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_one_pending_per_share" ON "payments" USING btree ("settlement_id","payer_user_id") WHERE "payments"."status" = 'sent';--> statement-breakpoint
CREATE UNIQUE INDEX "room_members_one_open_per_user" ON "room_members" USING btree ("user_id") WHERE "room_members"."status" in ('active', 'pending');--> statement-breakpoint
CREATE UNIQUE INDEX "settlements_room_month_unique" ON "settlements" USING btree ("room_id","period") WHERE "settlements"."type" = 'monthly';--> statement-breakpoint
CREATE UNIQUE INDEX "settlements_expense_unique" ON "settlements" USING btree ("expense_id");--> statement-breakpoint
CREATE UNIQUE INDEX "water_deliveries_room_idempotency_unique" ON "water_deliveries" USING btree ("room_id","idempotency_key");