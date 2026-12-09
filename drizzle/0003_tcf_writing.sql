CREATE TABLE "official_rules" (
	"key" text PRIMARY KEY NOT NULL,
	"summary" text NOT NULL,
	"value" jsonb NOT NULL,
	"publisher" text NOT NULL,
	"source_url" text NOT NULL,
	"source_date" text,
	"last_verified_at" text NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "writing_assessments" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"exercise_id" text NOT NULL,
	"attempt_id" text,
	"task_number" integer NOT NULL,
	"task_key" text NOT NULL,
	"word_count" integer NOT NULL,
	"duration_sec" integer,
	"verdict" text NOT NULL,
	"checks" jsonb NOT NULL,
	"assessment" jsonb,
	"score_low" integer,
	"score_high" integer,
	"nclc_low" integer,
	"nclc_high" integer,
	"rules_used" jsonb NOT NULL,
	"model_run_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "writing_assessments" ADD CONSTRAINT "writing_assessments_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_assessments" ADD CONSTRAINT "writing_assessments_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_assessments" ADD CONSTRAINT "writing_assessments_model_run_id_model_runs_id_fk" FOREIGN KEY ("model_run_id") REFERENCES "public"."model_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "writing_assessments_user_idx" ON "writing_assessments" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "writing_assessments_exercise_idx" ON "writing_assessments" USING btree ("exercise_id");