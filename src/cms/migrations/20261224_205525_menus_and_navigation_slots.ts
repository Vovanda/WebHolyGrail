// @safe-bluegreen — миграция expand-only, безопасна в blue-green deploy
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`menus_items_children\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` text NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`href\` text,
  	\`external\` integer,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`menus_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `);
  await db.run(
    sql`CREATE INDEX \`menus_items_children_order_idx\` ON \`menus_items_children\` (\`_order\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`menus_items_children_parent_id_idx\` ON \`menus_items_children\` (\`_parent_id\`);`,
  );
  await db.run(sql`CREATE TABLE \`menus_items\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`kind\` text DEFAULT 'link' NOT NULL,
  	\`label\` text,
  	\`href\` text,
  	\`external\` integer,
  	\`source_key\` text,
  	\`mode\` text DEFAULT 'children',
  	\`prefix\` text,
  	\`limit\` numeric DEFAULT 20,
  	\`collection_slug\` text,
  	\`label_field\` text,
  	\`href_template\` text,
  	\`parent_field\` text,
  	\`sort\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `);
  await db.run(sql`CREATE INDEX \`menus_items_order_idx\` ON \`menus_items\` (\`_order\`);`);
  await db.run(
    sql`CREATE INDEX \`menus_items_parent_id_idx\` ON \`menus_items\` (\`_parent_id\`);`,
  );
  await db.run(sql`CREATE TABLE \`menus\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text NOT NULL,
  	\`slug\` text NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `);
  await db.run(sql`CREATE UNIQUE INDEX \`menus_slug_idx\` ON \`menus\` (\`slug\`);`);
  await db.run(sql`CREATE INDEX \`menus_updated_at_idx\` ON \`menus\` (\`updated_at\`);`);
  await db.run(sql`CREATE INDEX \`menus_created_at_idx\` ON \`menus\` (\`created_at\`);`);
  await db.run(sql`ALTER TABLE \`pages\` ADD \`navigation_header_mode\` text DEFAULT 'inherit';`);
  await db.run(
    sql`ALTER TABLE \`pages\` ADD \`navigation_header_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(sql`ALTER TABLE \`pages\` ADD \`navigation_drawer_mode\` text DEFAULT 'inherit';`);
  await db.run(
    sql`ALTER TABLE \`pages\` ADD \`navigation_drawer_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(sql`ALTER TABLE \`pages\` ADD \`navigation_footer_mode\` text DEFAULT 'inherit';`);
  await db.run(
    sql`ALTER TABLE \`pages\` ADD \`navigation_footer_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`CREATE INDEX \`pages_navigation_navigation_header_menu_idx\` ON \`pages\` (\`navigation_header_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`pages_navigation_navigation_drawer_menu_idx\` ON \`pages\` (\`navigation_drawer_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`pages_navigation_navigation_footer_menu_idx\` ON \`pages\` (\`navigation_footer_menu_id\`);`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_header_mode\` text DEFAULT 'inherit';`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_header_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_drawer_mode\` text DEFAULT 'inherit';`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_drawer_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_footer_mode\` text DEFAULT 'inherit';`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_footer_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_header_me_idx\` ON \`_pages_v\` (\`version_navigation_header_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_drawer_me_idx\` ON \`_pages_v\` (\`version_navigation_drawer_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_footer_me_idx\` ON \`_pages_v\` (\`version_navigation_footer_menu_id\`);`,
  );
  await db.run(
    sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`menus_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_menus_id_idx\` ON \`payload_locked_documents_rels\` (\`menus_id\`);`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_header_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_drawer_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_footer_menu_id\` integer REFERENCES menus(id);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_header_m_idx\` ON \`site_settings\` (\`navigation_slots_header_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_drawer_m_idx\` ON \`site_settings\` (\`navigation_slots_drawer_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_footer_m_idx\` ON \`site_settings\` (\`navigation_slots_footer_menu_id\`);`,
  );
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`menus_items_children\`;`);
  await db.run(sql`DROP TABLE \`menus_items\`;`);
  await db.run(sql`DROP TABLE \`menus\`;`);
  await db.run(sql`PRAGMA foreign_keys=OFF;`);
  await db.run(sql`CREATE TABLE \`__new_pages\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text,
  	\`slug\` text,
  	\`seo_title\` text,
  	\`seo_description\` text,
  	\`seo_og_image_id\` integer,
  	\`seo_canonical\` text,
  	\`seo_noindex\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`_status\` text DEFAULT 'draft',
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new_pages\`("id", "title", "slug", "seo_title", "seo_description", "seo_og_image_id", "seo_canonical", "seo_noindex", "updated_at", "created_at", "_status") SELECT "id", "title", "slug", "seo_title", "seo_description", "seo_og_image_id", "seo_canonical", "seo_noindex", "updated_at", "created_at", "_status" FROM \`pages\`;`,
  );
  await db.run(sql`DROP TABLE \`pages\`;`);
  await db.run(sql`ALTER TABLE \`__new_pages\` RENAME TO \`pages\`;`);
  await db.run(sql`PRAGMA foreign_keys=ON;`);
  await db.run(sql`CREATE UNIQUE INDEX \`pages_slug_idx\` ON \`pages\` (\`slug\`);`);
  await db.run(
    sql`CREATE INDEX \`pages_seo_seo_og_image_idx\` ON \`pages\` (\`seo_og_image_id\`);`,
  );
  await db.run(sql`CREATE INDEX \`pages_updated_at_idx\` ON \`pages\` (\`updated_at\`);`);
  await db.run(sql`CREATE INDEX \`pages_created_at_idx\` ON \`pages\` (\`created_at\`);`);
  await db.run(sql`CREATE INDEX \`pages__status_idx\` ON \`pages\` (\`_status\`);`);
  await db.run(sql`CREATE TABLE \`__new__pages_v\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`parent_id\` integer,
  	\`version_title\` text,
  	\`version_slug\` text,
  	\`version_seo_title\` text,
  	\`version_seo_description\` text,
  	\`version_seo_og_image_id\` integer,
  	\`version_seo_canonical\` text,
  	\`version_seo_noindex\` integer,
  	\`version_updated_at\` text,
  	\`version_created_at\` text,
  	\`version__status\` text DEFAULT 'draft',
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`latest\` integer,
  	\`autosave\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new__pages_v\`("id", "parent_id", "version_title", "version_slug", "version_seo_title", "version_seo_description", "version_seo_og_image_id", "version_seo_canonical", "version_seo_noindex", "version_updated_at", "version_created_at", "version__status", "created_at", "updated_at", "latest", "autosave") SELECT "id", "parent_id", "version_title", "version_slug", "version_seo_title", "version_seo_description", "version_seo_og_image_id", "version_seo_canonical", "version_seo_noindex", "version_updated_at", "version_created_at", "version__status", "created_at", "updated_at", "latest", "autosave" FROM \`_pages_v\`;`,
  );
  await db.run(sql`DROP TABLE \`_pages_v\`;`);
  await db.run(sql`ALTER TABLE \`__new__pages_v\` RENAME TO \`_pages_v\`;`);
  await db.run(sql`CREATE INDEX \`_pages_v_parent_idx\` ON \`_pages_v\` (\`parent_id\`);`);
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_version_slug_idx\` ON \`_pages_v\` (\`version_slug\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_seo_version_seo_og_image_idx\` ON \`_pages_v\` (\`version_seo_og_image_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_version_updated_at_idx\` ON \`_pages_v\` (\`version_updated_at\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_version_created_at_idx\` ON \`_pages_v\` (\`version_created_at\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_version__status_idx\` ON \`_pages_v\` (\`version__status\`);`,
  );
  await db.run(sql`CREATE INDEX \`_pages_v_created_at_idx\` ON \`_pages_v\` (\`created_at\`);`);
  await db.run(sql`CREATE INDEX \`_pages_v_updated_at_idx\` ON \`_pages_v\` (\`updated_at\`);`);
  await db.run(sql`CREATE INDEX \`_pages_v_latest_idx\` ON \`_pages_v\` (\`latest\`);`);
  await db.run(sql`CREATE INDEX \`_pages_v_autosave_idx\` ON \`_pages_v\` (\`autosave\`);`);
  await db.run(sql`CREATE TABLE \`__new_payload_locked_documents_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`pages_id\` integer,
  	\`reusable_blocks_id\` integer,
  	\`faq_groups_id\` integer,
  	\`media_id\` integer,
  	\`playlists_id\` integer,
  	\`form_submissions_id\` integer,
  	\`offers_id\` integer,
  	\`catalog_sections_id\` integer,
  	\`search_misses_id\` integer,
  	\`orders_id\` integer,
  	\`invoices_id\` integer,
  	\`articles_id\` integer,
  	\`threads_id\` integer,
  	\`authors_id\` integer,
  	\`tags_id\` integer,
  	\`media_accesses_id\` integer,
  	\`media_access_rights_id\` integer,
  	\`media_access_codes_id\` integer,
  	\`media_access_links_id\` integer,
  	\`specialists_id\` integer,
  	\`cities_id\` integer,
  	\`social_posts_id\` integer,
  	\`comments_id\` integer,
  	\`users_id\` integer,
  	\`feature_toggles_id\` integer,
  	\`engine_notices_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`pages_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`reusable_blocks_id\`) REFERENCES \`reusable_blocks\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`faq_groups_id\`) REFERENCES \`faq_groups\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`playlists_id\`) REFERENCES \`playlists\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`form_submissions_id\`) REFERENCES \`form_submissions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`offers_id\`) REFERENCES \`offers\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`catalog_sections_id\`) REFERENCES \`catalog_sections\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`search_misses_id\`) REFERENCES \`search_misses\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`orders_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`invoices_id\`) REFERENCES \`invoices\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`articles_id\`) REFERENCES \`articles\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`threads_id\`) REFERENCES \`threads\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`authors_id\`) REFERENCES \`authors\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`tags_id\`) REFERENCES \`tags\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_accesses_id\`) REFERENCES \`media_accesses\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_access_rights_id\`) REFERENCES \`media_access_rights\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_access_codes_id\`) REFERENCES \`media_access_codes\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_access_links_id\`) REFERENCES \`media_access_links\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`specialists_id\`) REFERENCES \`specialists\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`cities_id\`) REFERENCES \`cities\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`social_posts_id\`) REFERENCES \`social_posts\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`comments_id\`) REFERENCES \`comments\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`feature_toggles_id\`) REFERENCES \`feature_toggles\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`engine_notices_id\`) REFERENCES \`engine_notices\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "pages_id", "reusable_blocks_id", "faq_groups_id", "media_id", "playlists_id", "form_submissions_id", "offers_id", "catalog_sections_id", "search_misses_id", "orders_id", "invoices_id", "articles_id", "threads_id", "authors_id", "tags_id", "media_accesses_id", "media_access_rights_id", "media_access_codes_id", "media_access_links_id", "specialists_id", "cities_id", "social_posts_id", "comments_id", "users_id", "feature_toggles_id", "engine_notices_id") SELECT "id", "order", "parent_id", "path", "pages_id", "reusable_blocks_id", "faq_groups_id", "media_id", "playlists_id", "form_submissions_id", "offers_id", "catalog_sections_id", "search_misses_id", "orders_id", "invoices_id", "articles_id", "threads_id", "authors_id", "tags_id", "media_accesses_id", "media_access_rights_id", "media_access_codes_id", "media_access_links_id", "specialists_id", "cities_id", "social_posts_id", "comments_id", "users_id", "feature_toggles_id", "engine_notices_id" FROM \`payload_locked_documents_rels\`;`,
  );
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`);
  await db.run(
    sql`ALTER TABLE \`__new_payload_locked_documents_rels\` RENAME TO \`payload_locked_documents_rels\`;`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_pages_id_idx\` ON \`payload_locked_documents_rels\` (\`pages_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_reusable_blocks_id_idx\` ON \`payload_locked_documents_rels\` (\`reusable_blocks_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_faq_groups_id_idx\` ON \`payload_locked_documents_rels\` (\`faq_groups_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_media_id_idx\` ON \`payload_locked_documents_rels\` (\`media_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_playlists_id_idx\` ON \`payload_locked_documents_rels\` (\`playlists_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_form_submissions_id_idx\` ON \`payload_locked_documents_rels\` (\`form_submissions_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_offers_id_idx\` ON \`payload_locked_documents_rels\` (\`offers_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_catalog_sections_id_idx\` ON \`payload_locked_documents_rels\` (\`catalog_sections_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_search_misses_id_idx\` ON \`payload_locked_documents_rels\` (\`search_misses_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_orders_id_idx\` ON \`payload_locked_documents_rels\` (\`orders_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_invoices_id_idx\` ON \`payload_locked_documents_rels\` (\`invoices_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_articles_id_idx\` ON \`payload_locked_documents_rels\` (\`articles_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_threads_id_idx\` ON \`payload_locked_documents_rels\` (\`threads_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_authors_id_idx\` ON \`payload_locked_documents_rels\` (\`authors_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_tags_id_idx\` ON \`payload_locked_documents_rels\` (\`tags_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_media_accesses_id_idx\` ON \`payload_locked_documents_rels\` (\`media_accesses_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_media_access_rights_id_idx\` ON \`payload_locked_documents_rels\` (\`media_access_rights_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_media_access_codes_id_idx\` ON \`payload_locked_documents_rels\` (\`media_access_codes_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_media_access_links_id_idx\` ON \`payload_locked_documents_rels\` (\`media_access_links_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_specialists_id_idx\` ON \`payload_locked_documents_rels\` (\`specialists_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_cities_id_idx\` ON \`payload_locked_documents_rels\` (\`cities_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_social_posts_id_idx\` ON \`payload_locked_documents_rels\` (\`social_posts_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_comments_id_idx\` ON \`payload_locked_documents_rels\` (\`comments_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_feature_toggles_id_idx\` ON \`payload_locked_documents_rels\` (\`feature_toggles_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`payload_locked_documents_rels_engine_notices_id_idx\` ON \`payload_locked_documents_rels\` (\`engine_notices_id\`);`,
  );
  await db.run(sql`CREATE TABLE \`__new_site_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`site_name\` text DEFAULT 'Новый сайт' NOT NULL,
  	\`logo_id\` integer,
  	\`contacts_phone\` text,
  	\`contacts_email\` text,
  	\`contacts_address\` text,
  	\`contacts_hours\` text,
  	\`contacts_map_embed_url\` text,
  	\`header_sticky\` integer DEFAULT false,
  	\`block_space_narrow\` text,
  	\`block_space_wide\` text,
  	\`page_background_image_id\` integer,
  	\`page_background_image_dark_id\` integer,
  	\`page_background_veil\` numeric,
  	\`page_background_veil_dark\` numeric,
  	\`theme_mode\` text DEFAULT 'light' NOT NULL,
  	\`theme_user_toggle\` integer DEFAULT true,
  	\`theme_palette_preset\` text DEFAULT 'whg-default',
  	\`theme_palette_light_primary\` text,
  	\`theme_palette_light_primary_hover\` text,
  	\`theme_palette_light_foreground\` text,
  	\`theme_palette_light_foreground_muted\` text,
  	\`theme_palette_light_background\` text,
  	\`theme_palette_light_surface\` text,
  	\`theme_palette_light_success\` text,
  	\`theme_palette_light_danger\` text,
  	\`theme_palette_dark_primary\` text,
  	\`theme_palette_dark_primary_hover\` text,
  	\`theme_palette_dark_foreground\` text,
  	\`theme_palette_dark_foreground_muted\` text,
  	\`theme_palette_dark_background\` text,
  	\`theme_palette_dark_surface\` text,
  	\`theme_palette_dark_success\` text,
  	\`theme_palette_dark_danger\` text,
  	\`layout\` text,
  	\`video_denied_title\` text DEFAULT 'Откроется по коду доступа',
  	\`video_denied_note\` text,
  	\`video_denied_action_label\` text,
  	\`video_denied_action_href\` text,
  	\`video_denied_not_ready_title\` text DEFAULT 'Видео ещё готовится к показу',
  	\`video_code_length\` text DEFAULT '6',
  	\`video_code_ttl_minutes\` numeric DEFAULT 5,
  	\`video_access_days\` numeric DEFAULT 30,
  	\`video_purge_after_days\` numeric DEFAULT 30,
  	\`video_crypto_period\` numeric DEFAULT 15,
  	\`blog_show_author\` integer DEFAULT true,
  	\`blog_show_date\` integer DEFAULT true,
  	\`blog_show_reading_time\` integer DEFAULT true,
  	\`blog_show_tags\` integer DEFAULT true,
  	\`blog_posts_per_page\` numeric DEFAULT 10,
  	\`blog_default_sort\` text DEFAULT 'newest',
  	\`blog_column_width\` text DEFAULT 'page',
  	\`payment_note\` text,
  	\`shop_payee_name\` text,
  	\`shop_payee_inn\` text,
  	\`shop_payee_bik\` text,
  	\`shop_payee_account\` text,
  	\`shop_payee_corr_account\` text,
  	\`shop_payee_bank\` text,
  	\`shop_sbp_phone\` text,
  	\`shop_sbp_bank\` text,
  	\`shop_card\` text,
  	\`shop_order_hold_hours\` numeric DEFAULT 72,
  	\`shop_invoice_due_days\` numeric DEFAULT 3,
  	\`shop_menu_title\` text DEFAULT 'Магазин',
  	\`shop_cart_href\` text DEFAULT '/cart',
  	\`shop_checkout_phone\` text DEFAULT 'optional',
  	\`shop_checkout_email\` text DEFAULT 'optional',
  	\`shop_checkout_phone_format\` text DEFAULT 'intl',
  	\`shop_checkout_comment\` integer DEFAULT true,
  	\`personal_data_operator_name\` text,
  	\`personal_data_operator_inn\` text,
  	\`personal_data_operator_address\` text,
  	\`personal_data_contact_email\` text,
  	\`personal_data_rkn_status\` text DEFAULT 'not_sent',
  	\`personal_data_rkn_submission_number\` text,
  	\`personal_data_rkn_submission_key\` text,
  	\`personal_data_rkn_registry_number\` text,
  	\`personal_data_rkn_notified\` integer DEFAULT false,
  	\`personal_data_policy_updated_at\` text,
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`page_background_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`page_background_image_dark_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new_site_settings\`("id", "site_name", "logo_id", "contacts_phone", "contacts_email", "contacts_address", "contacts_hours", "contacts_map_embed_url", "header_sticky", "block_space_narrow", "block_space_wide", "page_background_image_id", "page_background_image_dark_id", "page_background_veil", "page_background_veil_dark", "theme_mode", "theme_user_toggle", "theme_palette_preset", "theme_palette_light_primary", "theme_palette_light_primary_hover", "theme_palette_light_foreground", "theme_palette_light_foreground_muted", "theme_palette_light_background", "theme_palette_light_surface", "theme_palette_light_success", "theme_palette_light_danger", "theme_palette_dark_primary", "theme_palette_dark_primary_hover", "theme_palette_dark_foreground", "theme_palette_dark_foreground_muted", "theme_palette_dark_background", "theme_palette_dark_surface", "theme_palette_dark_success", "theme_palette_dark_danger", "layout", "video_denied_title", "video_denied_note", "video_denied_action_label", "video_denied_action_href", "video_denied_not_ready_title", "video_code_length", "video_code_ttl_minutes", "video_access_days", "video_purge_after_days", "video_crypto_period", "blog_show_author", "blog_show_date", "blog_show_reading_time", "blog_show_tags", "blog_posts_per_page", "blog_default_sort", "blog_column_width", "payment_note", "shop_payee_name", "shop_payee_inn", "shop_payee_bik", "shop_payee_account", "shop_payee_corr_account", "shop_payee_bank", "shop_sbp_phone", "shop_sbp_bank", "shop_card", "shop_order_hold_hours", "shop_invoice_due_days", "shop_menu_title", "shop_cart_href", "shop_checkout_phone", "shop_checkout_email", "shop_checkout_phone_format", "shop_checkout_comment", "personal_data_operator_name", "personal_data_operator_inn", "personal_data_operator_address", "personal_data_contact_email", "personal_data_rkn_status", "personal_data_rkn_submission_number", "personal_data_rkn_submission_key", "personal_data_rkn_registry_number", "personal_data_rkn_notified", "personal_data_policy_updated_at", "updated_at", "created_at") SELECT "id", "site_name", "logo_id", "contacts_phone", "contacts_email", "contacts_address", "contacts_hours", "contacts_map_embed_url", "header_sticky", "block_space_narrow", "block_space_wide", "page_background_image_id", "page_background_image_dark_id", "page_background_veil", "page_background_veil_dark", "theme_mode", "theme_user_toggle", "theme_palette_preset", "theme_palette_light_primary", "theme_palette_light_primary_hover", "theme_palette_light_foreground", "theme_palette_light_foreground_muted", "theme_palette_light_background", "theme_palette_light_surface", "theme_palette_light_success", "theme_palette_light_danger", "theme_palette_dark_primary", "theme_palette_dark_primary_hover", "theme_palette_dark_foreground", "theme_palette_dark_foreground_muted", "theme_palette_dark_background", "theme_palette_dark_surface", "theme_palette_dark_success", "theme_palette_dark_danger", "layout", "video_denied_title", "video_denied_note", "video_denied_action_label", "video_denied_action_href", "video_denied_not_ready_title", "video_code_length", "video_code_ttl_minutes", "video_access_days", "video_purge_after_days", "video_crypto_period", "blog_show_author", "blog_show_date", "blog_show_reading_time", "blog_show_tags", "blog_posts_per_page", "blog_default_sort", "blog_column_width", "payment_note", "shop_payee_name", "shop_payee_inn", "shop_payee_bik", "shop_payee_account", "shop_payee_corr_account", "shop_payee_bank", "shop_sbp_phone", "shop_sbp_bank", "shop_card", "shop_order_hold_hours", "shop_invoice_due_days", "shop_menu_title", "shop_cart_href", "shop_checkout_phone", "shop_checkout_email", "shop_checkout_phone_format", "shop_checkout_comment", "personal_data_operator_name", "personal_data_operator_inn", "personal_data_operator_address", "personal_data_contact_email", "personal_data_rkn_status", "personal_data_rkn_submission_number", "personal_data_rkn_submission_key", "personal_data_rkn_registry_number", "personal_data_rkn_notified", "personal_data_policy_updated_at", "updated_at", "created_at" FROM \`site_settings\`;`,
  );
  await db.run(sql`DROP TABLE \`site_settings\`;`);
  await db.run(sql`ALTER TABLE \`__new_site_settings\` RENAME TO \`site_settings\`;`);
  await db.run(sql`CREATE INDEX \`site_settings_logo_idx\` ON \`site_settings\` (\`logo_id\`);`);
  await db.run(
    sql`CREATE INDEX \`site_settings_page_background_page_background_image_idx\` ON \`site_settings\` (\`page_background_image_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_page_background_page_background_image_dark_idx\` ON \`site_settings\` (\`page_background_image_dark_id\`);`,
  );
}
