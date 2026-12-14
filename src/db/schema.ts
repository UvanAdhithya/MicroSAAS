import { sql } from 'drizzle-orm';
import { pgPolicy, pgTable, text, timestamp, jsonb, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';

// Row Level Security: the policies below guard Supabase's public REST API, where a
// signed-in user may only touch their own rows. This app connects as the table owner,
// which bypasses RLS, so route handlers must still filter by userId themselves.
// Do not remove them: `drizzle-kit push` drops policies (and disables RLS) when they
// are missing from this file.

// Users table representation (Clerk & Supabase migration compatible)
export const users = pgTable('users', {
  id: text('id').primaryKey(), // Unconstrained text ID: supports Supabase UUIDs or Clerk 'user_...' string IDs
  email: text('email').notNull(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  pgPolicy('users_owner_only', {
    for: 'all',
    to: authenticatedRole,
    using: sql`(select auth.uid())::text = ${table.id}`,
    withCheck: sql`(select auth.uid())::text = ${table.id}`,
  }),
]);

// Saved Reports table (Clerk & Supabase migration compatible)
export const savedReports = pgTable('saved_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: text('user_id').notNull(), // Plain text user_id without FK constraints for zero-friction Clerk migration
  toolName: text('tool_name').notNull(),
  reportTitle: text('report_title'),
  reportData: jsonb('report_data').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  pgPolicy('saved_reports_owner_only', {
    for: 'all',
    to: authenticatedRole,
    using: sql`(select auth.uid())::text = ${table.userId}`,
    withCheck: sql`(select auth.uid())::text = ${table.userId}`,
  }),
]);
