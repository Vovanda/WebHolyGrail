// @safe-bluegreen — миграция expand-only, безопасна в blue-green deploy
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`pages\` ADD \`navigation_sidebar_mode\` text DEFAULT 'inherit';`);
  await db.run(
    sql`ALTER TABLE \`pages\` ADD \`navigation_sidebar_menu_id\` integer REFERENCES menus(id) ON DELETE SET NULL;`,
  );
  await db.run(
    sql`CREATE INDEX \`pages_navigation_navigation_sidebar_menu_idx\` ON \`pages\` (\`navigation_sidebar_menu_id\`);`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_sidebar_mode\` text DEFAULT 'inherit';`,
  );
  await db.run(
    sql`ALTER TABLE \`_pages_v\` ADD \`version_navigation_sidebar_menu_id\` integer REFERENCES menus(id) ON DELETE SET NULL;`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_sidebar_m_idx\` ON \`_pages_v\` (\`version_navigation_sidebar_menu_id\`);`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_sidebar_menu_id\` integer REFERENCES menus(id) ON DELETE SET NULL;`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_context_panel_side\` text DEFAULT 'left';`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_context_panel_articles\` text DEFAULT 'auto';`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_context_panel_threads\` text DEFAULT 'auto';`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`navigation_slots_context_panel_pages\` text DEFAULT 'auto';`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_sidebar__idx\` ON \`site_settings\` (\`navigation_slots_sidebar_menu_id\`);`,
  );
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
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
  	\`navigation_header_mode\` text DEFAULT 'inherit',
  	\`navigation_header_menu_id\` integer,
  	\`navigation_drawer_mode\` text DEFAULT 'inherit',
  	\`navigation_drawer_menu_id\` integer,
  	\`navigation_footer_mode\` text DEFAULT 'inherit',
  	\`navigation_footer_menu_id\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`_status\` text DEFAULT 'draft',
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`navigation_header_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`navigation_drawer_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`navigation_footer_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new_pages\`("id", "title", "slug", "seo_title", "seo_description", "seo_og_image_id", "seo_canonical", "seo_noindex", "navigation_header_mode", "navigation_header_menu_id", "navigation_drawer_mode", "navigation_drawer_menu_id", "navigation_footer_mode", "navigation_footer_menu_id", "updated_at", "created_at", "_status") SELECT "id", "title", "slug", "seo_title", "seo_description", "seo_og_image_id", "seo_canonical", "seo_noindex", "navigation_header_mode", "navigation_header_menu_id", "navigation_drawer_mode", "navigation_drawer_menu_id", "navigation_footer_mode", "navigation_footer_menu_id", "updated_at", "created_at", "_status" FROM \`pages\`;`,
  );
  await db.run(sql`DROP TABLE \`pages\`;`);
  await db.run(sql`ALTER TABLE \`__new_pages\` RENAME TO \`pages\`;`);
  await db.run(sql`CREATE UNIQUE INDEX \`pages_slug_idx\` ON \`pages\` (\`slug\`);`);
  await db.run(
    sql`CREATE INDEX \`pages_seo_seo_og_image_idx\` ON \`pages\` (\`seo_og_image_id\`);`,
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
  	\`version_navigation_header_mode\` text DEFAULT 'inherit',
  	\`version_navigation_header_menu_id\` integer,
  	\`version_navigation_drawer_mode\` text DEFAULT 'inherit',
  	\`version_navigation_drawer_menu_id\` integer,
  	\`version_navigation_footer_mode\` text DEFAULT 'inherit',
  	\`version_navigation_footer_menu_id\` integer,
  	\`version_updated_at\` text,
  	\`version_created_at\` text,
  	\`version__status\` text DEFAULT 'draft',
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`latest\` integer,
  	\`autosave\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_navigation_header_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_navigation_drawer_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_navigation_footer_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new__pages_v\`("id", "parent_id", "version_title", "version_slug", "version_seo_title", "version_seo_description", "version_seo_og_image_id", "version_seo_canonical", "version_seo_noindex", "version_navigation_header_mode", "version_navigation_header_menu_id", "version_navigation_drawer_mode", "version_navigation_drawer_menu_id", "version_navigation_footer_mode", "version_navigation_footer_menu_id", "version_updated_at", "version_created_at", "version__status", "created_at", "updated_at", "latest", "autosave") SELECT "id", "parent_id", "version_title", "version_slug", "version_seo_title", "version_seo_description", "version_seo_og_image_id", "version_seo_canonical", "version_seo_noindex", "version_navigation_header_mode", "version_navigation_header_menu_id", "version_navigation_drawer_mode", "version_navigation_drawer_menu_id", "version_navigation_footer_mode", "version_navigation_footer_menu_id", "version_updated_at", "version_created_at", "version__status", "created_at", "updated_at", "latest", "autosave" FROM \`_pages_v\`;`,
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
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_header_me_idx\` ON \`_pages_v\` (\`version_navigation_header_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_drawer_me_idx\` ON \`_pages_v\` (\`version_navigation_drawer_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_navigation_version_navigation_footer_me_idx\` ON \`_pages_v\` (\`version_navigation_footer_menu_id\`);`,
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
  await db.run(sql`CREATE TABLE \`__new_site_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`site_name\` text DEFAULT 'Новый сайт' NOT NULL,
  	\`logo_id\` integer,
  	\`contacts_phone\` text,
  	\`contacts_email\` text,
  	\`contacts_address\` text,
  	\`contacts_hours\` text,
  	\`contacts_map_embed_url\` text,
  	\`navigation_slots_header_menu_id\` integer,
  	\`navigation_slots_drawer_menu_id\` integer,
  	\`navigation_slots_footer_menu_id\` integer,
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
  	FOREIGN KEY (\`navigation_slots_header_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`navigation_slots_drawer_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`navigation_slots_footer_menu_id\`) REFERENCES \`menus\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`page_background_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`page_background_image_dark_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `);
  await db.run(
    sql`INSERT INTO \`__new_site_settings\`("id", "site_name", "logo_id", "contacts_phone", "contacts_email", "contacts_address", "contacts_hours", "contacts_map_embed_url", "navigation_slots_header_menu_id", "navigation_slots_drawer_menu_id", "navigation_slots_footer_menu_id", "header_sticky", "block_space_narrow", "block_space_wide", "page_background_image_id", "page_background_image_dark_id", "page_background_veil", "page_background_veil_dark", "theme_mode", "theme_user_toggle", "theme_palette_preset", "theme_palette_light_primary", "theme_palette_light_primary_hover", "theme_palette_light_foreground", "theme_palette_light_foreground_muted", "theme_palette_light_background", "theme_palette_light_surface", "theme_palette_light_success", "theme_palette_light_danger", "theme_palette_dark_primary", "theme_palette_dark_primary_hover", "theme_palette_dark_foreground", "theme_palette_dark_foreground_muted", "theme_palette_dark_background", "theme_palette_dark_surface", "theme_palette_dark_success", "theme_palette_dark_danger", "layout", "video_denied_title", "video_denied_note", "video_denied_action_label", "video_denied_action_href", "video_denied_not_ready_title", "video_code_length", "video_code_ttl_minutes", "video_access_days", "video_purge_after_days", "video_crypto_period", "blog_show_author", "blog_show_date", "blog_show_reading_time", "blog_show_tags", "blog_posts_per_page", "blog_default_sort", "blog_column_width", "payment_note", "shop_payee_name", "shop_payee_inn", "shop_payee_bik", "shop_payee_account", "shop_payee_corr_account", "shop_payee_bank", "shop_sbp_phone", "shop_sbp_bank", "shop_card", "shop_order_hold_hours", "shop_invoice_due_days", "shop_menu_title", "shop_cart_href", "shop_checkout_phone", "shop_checkout_email", "shop_checkout_phone_format", "shop_checkout_comment", "personal_data_operator_name", "personal_data_operator_inn", "personal_data_operator_address", "personal_data_contact_email", "personal_data_rkn_status", "personal_data_rkn_submission_number", "personal_data_rkn_submission_key", "personal_data_rkn_registry_number", "personal_data_rkn_notified", "personal_data_policy_updated_at", "updated_at", "created_at") SELECT "id", "site_name", "logo_id", "contacts_phone", "contacts_email", "contacts_address", "contacts_hours", "contacts_map_embed_url", "navigation_slots_header_menu_id", "navigation_slots_drawer_menu_id", "navigation_slots_footer_menu_id", "header_sticky", "block_space_narrow", "block_space_wide", "page_background_image_id", "page_background_image_dark_id", "page_background_veil", "page_background_veil_dark", "theme_mode", "theme_user_toggle", "theme_palette_preset", "theme_palette_light_primary", "theme_palette_light_primary_hover", "theme_palette_light_foreground", "theme_palette_light_foreground_muted", "theme_palette_light_background", "theme_palette_light_surface", "theme_palette_light_success", "theme_palette_light_danger", "theme_palette_dark_primary", "theme_palette_dark_primary_hover", "theme_palette_dark_foreground", "theme_palette_dark_foreground_muted", "theme_palette_dark_background", "theme_palette_dark_surface", "theme_palette_dark_success", "theme_palette_dark_danger", "layout", "video_denied_title", "video_denied_note", "video_denied_action_label", "video_denied_action_href", "video_denied_not_ready_title", "video_code_length", "video_code_ttl_minutes", "video_access_days", "video_purge_after_days", "video_crypto_period", "blog_show_author", "blog_show_date", "blog_show_reading_time", "blog_show_tags", "blog_posts_per_page", "blog_default_sort", "blog_column_width", "payment_note", "shop_payee_name", "shop_payee_inn", "shop_payee_bik", "shop_payee_account", "shop_payee_corr_account", "shop_payee_bank", "shop_sbp_phone", "shop_sbp_bank", "shop_card", "shop_order_hold_hours", "shop_invoice_due_days", "shop_menu_title", "shop_cart_href", "shop_checkout_phone", "shop_checkout_email", "shop_checkout_phone_format", "shop_checkout_comment", "personal_data_operator_name", "personal_data_operator_inn", "personal_data_operator_address", "personal_data_contact_email", "personal_data_rkn_status", "personal_data_rkn_submission_number", "personal_data_rkn_submission_key", "personal_data_rkn_registry_number", "personal_data_rkn_notified", "personal_data_policy_updated_at", "updated_at", "created_at" FROM \`site_settings\`;`,
  );
  await db.run(sql`DROP TABLE \`site_settings\`;`);
  await db.run(sql`ALTER TABLE \`__new_site_settings\` RENAME TO \`site_settings\`;`);
  await db.run(sql`CREATE INDEX \`site_settings_logo_idx\` ON \`site_settings\` (\`logo_id\`);`);
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_header_m_idx\` ON \`site_settings\` (\`navigation_slots_header_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_drawer_m_idx\` ON \`site_settings\` (\`navigation_slots_drawer_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_navigation_slots_navigation_slots_footer_m_idx\` ON \`site_settings\` (\`navigation_slots_footer_menu_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_page_background_page_background_image_idx\` ON \`site_settings\` (\`page_background_image_id\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_page_background_page_background_image_dark_idx\` ON \`site_settings\` (\`page_background_image_dark_id\`);`,
  );
  await db.run(sql`PRAGMA foreign_keys=ON;`);
}
