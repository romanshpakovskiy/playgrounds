CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"city" text NOT NULL,
	"name" text,
	"location" geography(Point, 4326) NOT NULL,
	"equipment" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_tags" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sites_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE INDEX "sites_city_idx" ON "sites" USING btree ("city");--> statement-breakpoint
CREATE INDEX "sites_location_gist_idx" ON "sites" USING gist ("location");