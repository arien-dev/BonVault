import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  text,
  uniqueIndex
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  plan: text("plan").notNull().default("free"),
  stripeCustomerId: text("stripe_customer_id"),
  createdAt: text("created_at").notNull()
}, (table) => ({
  emailUnique: uniqueIndex("users_email_unique").on(table.email)
}));

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull()
}, (table) => ({
  tokenUnique: uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
  userIdx: index("sessions_user_idx").on(table.userId)
}));

export const workspaces = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  inboundEmailToken: text("inbound_email_token").notNull(),
  createdAt: text("created_at").notNull()
});

export const workspaceMembers = pgTable("workspace_members", {
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  joinedAt: text("joined_at").notNull()
}, (table) => ({
  memberPk: uniqueIndex("workspace_members_pk").on(table.workspaceId, table.userId),
  userIdx: index("workspace_members_user_idx").on(table.userId)
}));

export const receipts = pgTable("receipts", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  uploadedByUserId: text("uploaded_by_user_id").references(() => users.id, { onDelete: "set null" }),
  merchantName: text("merchant_name"),
  purchaseDate: text("purchase_date"),
  totalAmountCents: integer("total_amount_cents"),
  vatAmountCents: integer("vat_amount_cents"),
  currency: text("currency").notNull().default("EUR"),
  originalFileKey: text("original_file_key").notNull(),
  processedImageKey: text("processed_image_key"),
  mimeType: text("mime_type").notNull(),
  ocrStatus: text("ocr_status").notNull().default("pending"),
  ocrRawText: text("ocr_raw_text"),
  ocrConfidence: real("ocr_confidence"),
  returnDeadlineAt: text("return_deadline_at"),
  warrantyEndsAt: text("warranty_ends_at"),
  burdenReversalEndsAt: text("burden_reversal_ends_at"),
  manufacturerWarrantyEndsAt: text("manufacturer_warranty_ends_at"),
  category: text("category"),
  tags: text("tags").notNull().default("[]"),
  notes: text("notes"),
  paymentMethodLast4: text("payment_method_last4"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull()
}, (table) => ({
  workspaceIdx: index("receipts_workspace_idx").on(table.workspaceId),
  purchaseDateIdx: index("receipts_purchase_date_idx").on(table.workspaceId, table.purchaseDate)
}));

export const receiptItems = pgTable("receipt_items", {
  id: text("id").primaryKey(),
  receiptId: text("receipt_id").notNull().references(() => receipts.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  quantity: real("quantity").notNull().default(1),
  unitPriceCents: integer("unit_price_cents"),
  serialNumber: text("serial_number"),
  modelNumber: text("model_number"),
  serialPhotoKey: text("serial_photo_key"),
  manualFileKey: text("manual_file_key"),
  consumablesNote: text("consumables_note"),
  isInsuredAsset: boolean("is_insured_asset").notNull().default(true)
}, (table) => ({
  workspaceIdx: index("receipt_items_workspace_idx").on(table.workspaceId),
  receiptIdx: index("receipt_items_receipt_idx").on(table.receiptId)
}));

export const notificationChannels = pgTable("notification_channels", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  configJson: text("config_json").notNull(),
  daysBeforeExpiry: text("days_before_expiry").notNull().default("[30,7,1]"),
  enabled: boolean("enabled").notNull().default(true)
});

export const notificationLogs = pgTable("notification_logs", {
  id: text("id").primaryKey(),
  receiptId: text("receipt_id").notNull().references(() => receipts.id, { onDelete: "cascade" }),
  channelId: text("channel_id").notNull().references(() => notificationChannels.id, { onDelete: "cascade" }),
  triggerType: text("trigger_type").notNull(),
  reminderKey: text("reminder_key").notNull(),
  sentAt: text("sent_at").notNull()
}, (table) => ({
  deDupeIdx: uniqueIndex("notification_logs_dedupe_idx").on(table.receiptId, table.channelId, table.reminderKey)
}));

export const jobs = pgTable("jobs", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  payloadJson: text("payload_json").notNull(),
  status: text("status").notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  runAfter: text("run_after").notNull(),
  lockedAt: text("locked_at"),
  createdAt: text("created_at").notNull()
}, (table) => ({
  queueIdx: index("jobs_queue_idx").on(table.status, table.runAfter)
}));

export const workspaceInvitations = pgTable("workspace_invitations", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull()
});
