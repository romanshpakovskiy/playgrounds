CREATE TABLE "proposal_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "proposal_rate_limits_window_idx" ON "proposal_rate_limits" USING btree ("window_started_at");