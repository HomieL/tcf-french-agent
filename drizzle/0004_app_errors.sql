CREATE TABLE "app_errors" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"route" text NOT NULL,
	"method" text,
	"message" text NOT NULL,
	"digest" text,
	"stack" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "app_errors_created_idx" ON "app_errors" USING btree ("created_at");