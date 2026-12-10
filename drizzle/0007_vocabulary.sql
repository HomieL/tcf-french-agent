CREATE TABLE "vocab_cards" (
	"user_id" text NOT NULL,
	"word_key" text NOT NULL,
	"lemma" text NOT NULL,
	"source" text NOT NULL,
	"card" jsonb NOT NULL,
	"due" timestamp with time zone NOT NULL,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"introduced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "vocab_cards_user_id_word_key_pk" PRIMARY KEY("user_id","word_key")
);
--> statement-breakpoint
CREATE TABLE "vocab_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"word_key" text NOT NULL,
	"rating" integer NOT NULL,
	"previous_due" timestamp with time zone NOT NULL,
	"next_due" timestamp with time zone NOT NULL,
	"reviewed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "vocab_cards_due_idx" ON "vocab_cards" USING btree ("user_id","due");--> statement-breakpoint
CREATE INDEX "vocab_reviews_user_idx" ON "vocab_reviews" USING btree ("user_id","reviewed_at");