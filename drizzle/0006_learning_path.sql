CREATE TABLE "lesson_progress" (
	"user_id" text NOT NULL,
	"lesson_key" text NOT NULL,
	"status" text NOT NULL,
	"session_id" text,
	"introduced_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "lesson_progress_user_id_lesson_key_pk" PRIMARY KEY("user_id","lesson_key")
);
--> statement-breakpoint
ALTER TABLE "learner_profiles" ADD COLUMN "starting_level" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
-- Profiles created before the learning path practised every A2–B1 concept: place them at B1 so nothing they had is locked.
UPDATE "learner_profiles" SET "starting_level" = 'B1';
