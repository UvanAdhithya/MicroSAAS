ALTER TABLE "saved_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "saved_reports_owner_only" ON "saved_reports" AS PERMISSIVE FOR ALL TO "authenticated" USING ((select auth.uid())::text = "saved_reports"."user_id") WITH CHECK ((select auth.uid())::text = "saved_reports"."user_id");--> statement-breakpoint
CREATE POLICY "users_owner_only" ON "users" AS PERMISSIVE FOR ALL TO "authenticated" USING ((select auth.uid())::text = "users"."id") WITH CHECK ((select auth.uid())::text = "users"."id");