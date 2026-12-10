import {sql} from 'drizzle-orm';
import {text,integer,sqliteTable,primaryKey,foreignKey,index,uniqueIndex,check} from 'drizzle-orm/sqlite-core';
export const products=sqliteTable('products',{owner:text('owner').notNull(),id:text('id').notNull(),data:text('data').notNull()},t=>[primaryKey({columns:[t.owner,t.id]})]);
export const orders=sqliteTable('orders',{owner:text('owner').notNull(),id:text('id').notNull(),data:text('data').notNull(),created:text('created').notNull()},t=>[primaryKey({columns:[t.owner,t.id]})]);
export const companies=sqliteTable('companies',{id:text('id').primaryKey(),name:text('name').notNull(),created:text('created').notNull()});
export const memberships=sqliteTable('memberships',{userId:text('user_id').notNull(),companyId:text('company_id').notNull().references(()=>companies.id),role:text('role').notNull()},t=>[primaryKey({columns:[t.userId,t.companyId]})]);
export const removedOrders=sqliteTable('removed_orders',{companyId:text('company_id').notNull(),orderId:text('order_id').notNull(),removedBy:text('removed_by').notNull(),removedAt:text('removed_at').notNull()},t=>[primaryKey({columns:[t.companyId,t.orderId]})]);
export const paymentCustomers=sqliteTable('payment_customers',{companyId:text('company_id').notNull(),providerScope:text('provider_scope').notNull(),customerId:text('customer_id').notNull()},t=>[primaryKey({columns:[t.companyId,t.providerScope]})]);
export const inventory=sqliteTable('inventory',{companyId:text('company_id').notNull(),productId:text('product_id').notNull(),data:text('data').notNull(),version:integer('version').notNull()},t=>[primaryKey({columns:[t.companyId,t.productId]})]);
export const inventoryEvents=sqliteTable('inventory_events',{companyId:text('company_id').notNull(),id:text('id').notNull(),productId:text('product_id').notNull(),data:text('data').notNull(),created:text('created').notNull()},t=>[primaryKey({columns:[t.companyId,t.id]})]);
export const recipes=sqliteTable('recipes',{companyId:text('company_id').notNull(),id:text('id').notNull(),data:text('data').notNull()},t=>[primaryKey({columns:[t.companyId,t.id]})]);
export const salesImports=sqliteTable('sales_imports',{companyId:text('company_id').notNull(),reference:text('reference').notNull(),data:text('data').notNull(),created:text('created').notNull()},t=>[primaryKey({columns:[t.companyId,t.reference]})]);
export const vendorConnections=sqliteTable('vendor_connections',{companyId:text('company_id').notNull(),id:text('id').notNull(),data:text('data').notNull(),secret:text('secret').notNull().default('')},t=>[primaryKey({columns:[t.companyId,t.id]})]);
export const automationSettings=sqliteTable('automation_settings',{companyId:text('company_id').primaryKey(),data:text('data').notNull(),lastRun:text('last_run'),schedulerHash:text('scheduler_hash'),leaseUntil:text('lease_until')});
export const purchasingJobs=sqliteTable('purchasing_jobs',{companyId:text('company_id').notNull(),id:text('id').notNull(),fingerprint:text('fingerprint').notNull(),status:text('status').notNull(),spendDay:text('spend_day'),amount:integer('amount').notNull(),data:text('data').notNull(),created:text('created').notNull()},t=>[primaryKey({columns:[t.companyId,t.fingerprint]})]);

export const registerMappings=sqliteTable('register_mappings',{companyId:text('company_id').notNull(),externalKey:text('external_key').notNull(),data:text('data').notNull()},t=>[primaryKey({columns:[t.companyId,t.externalKey]})]);

export const cloverConnections=sqliteTable('clover_connections',{companyId:text('company_id').primaryKey(),merchantId:text('merchant_id').notNull(),environment:text('environment').notNull(),secret:text('secret').notNull(),connected:text('connected').notNull(),lastChecked:text('last_checked'),leaseUntil:integer('lease_until').notNull().default(0)},t=>[uniqueIndex('clover_merchant_one_company').on(t.environment,t.merchantId)]);
export const cloverOauthStates=sqliteTable('clover_oauth_states',{stateHash:text('state_hash').primaryKey(),companyId:text('company_id').notNull(),userId:text('user_id').notNull(),environment:text('environment').notNull(),expires:integer('expires').notNull()});
export const cloverWebhookChallenges=sqliteTable('clover_webhook_challenges',{companyId:text('company_id').primaryKey().references(()=>companies.id),codeEncrypted:text('code_encrypted').notNull(),capturedAt:integer('captured_at').notNull(),expiresAt:integer('expires_at').notNull()});
export const cloverSyncState=sqliteTable('clover_sync_state',{
 companyId:text('company_id').primaryKey().references(()=>companies.id),environment:text('environment').notNull(),merchantId:text('merchant_id').notNull(),startedAt:integer('started_at').notNull(),checkpoint:integer('checkpoint').notNull(),lastAttempt:text('last_attempt'),lastSuccess:text('last_success'),lastError:text('last_error'),leaseUntil:integer('lease_until').notNull().default(0),
});
export const cloverItemMappings=sqliteTable('clover_item_mappings',{
 companyId:text('company_id').notNull().references(()=>companies.id),environment:text('environment').notNull(),merchantId:text('merchant_id').notNull(),itemId:text('item_id').notNull(),recipeId:text('recipe_id').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.environment,t.merchantId,t.itemId]})]);
export const cloverModifierMappings=sqliteTable('clover_modifier_mappings',{
 companyId:text('company_id').notNull().references(()=>companies.id),environment:text('environment').notNull(),merchantId:text('merchant_id').notNull(),itemId:text('item_id').notNull(),modifierId:text('modifier_id').notNull(),inventoryModifierId:text('inventory_modifier_id').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.environment,t.merchantId,t.itemId,t.modifierId]})]);

export const registerSettings=sqliteTable('register_settings',{companyId:text('company_id').primaryKey(),data:text('data').notNull(),tokenHash:text('token_hash'),lastReceived:text('last_received')});

export const authFence=sqliteTable('auth_fence',{id:integer('id').primaryKey(),epoch:integer('epoch').notNull()});
export const authUsers=sqliteTable('auth_users',{id:text('id').primaryKey(),email:text('email').notNull(),verifiedAt:integer('verified_at').notNull(),sessionEpoch:integer('session_epoch').notNull().default(0),recoveryId:text('recovery_id'),recoveryUntil:integer('recovery_until').notNull().default(0)});
export const authSessions=sqliteTable('auth_sessions',{hash:text('hash').primaryKey(),userId:text('user_id').notNull().references(()=>authUsers.id),token:text('token').notNull(),expires:integer('expires').notNull(),reauthenticatedAt:integer('reauthenticated_at').notNull(),recovery:integer('recovery').notNull(),epoch:integer('epoch').notNull().default(-1)});
export const companyInvitations=sqliteTable('company_invitations',{id:text('id').primaryKey(),companyId:text('company_id').notNull().references(()=>companies.id),email:text('email').notNull(),role:text('role').notNull(),tokenHash:text('token_hash').notNull(),invitedBy:text('invited_by').notNull(),expires:integer('expires').notNull(),consumedBy:text('consumed_by'),consumedAt:integer('consumed_at'),revokedAt:integer('revoked_at')});
export const ownershipTransfers=sqliteTable('ownership_transfers',{id:text('id').primaryKey(),companyId:text('company_id').notNull().references(()=>companies.id),fromUser:text('from_user').notNull(),toUser:text('to_user').notNull(),expires:integer('expires').notNull(),acceptedAt:integer('accepted_at'),canceledAt:integer('canceled_at')});
export const securityAudit=sqliteTable('security_audit',{id:text('id').primaryKey(),companyId:text('company_id'),actor:text('actor').notNull(),action:text('action').notNull(),target:text('target').notNull(),created:integer('created').notNull()});

export const productUnitVersions=sqliteTable('product_unit_versions',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 productId:text('product_id').notNull(),
 unitId:text('unit_id').notNull(),
 version:integer('version').notNull(),
 kind:text('kind').notNull(),
 dimension:text('dimension'),
 label:text('label').notNull(),
 numerator:text('numerator'),
 denominator:text('denominator'),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
 retiredAt:text('retired_at'),
},t=>[
 primaryKey({columns:[t.companyId,t.productId,t.unitId,t.version]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
]);

export const inventoryConfigVersions=sqliteTable('inventory_config_versions',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 productId:text('product_id').notNull(),
 id:text('id').notNull(),
 version:integer('version').notNull(),
 status:text('status').notNull(),
 stockUnitId:text('stock_unit_id').notNull(),
 stockUnitVersion:integer('stock_unit_version').notNull(),
 purchaseUnitLabel:text('purchase_unit_label').notNull(),
 purchaseQuantityMinor:text('purchase_quantity_minor'),
 purchaseEnteredAmount:text('purchase_entered_amount'),
 purchaseEnteredUnitId:text('purchase_entered_unit_id'),
 legacyUnitsPerPack:text('legacy_units_per_pack'),
 effectiveFrom:text('effective_from').notNull(),
 replacedAt:text('replaced_at'),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.productId,t.id]}),
 uniqueIndex('inventory_config_company_product_version').on(t.companyId,t.productId,t.version),
 uniqueIndex('inventory_config_one_active').on(t.companyId,t.productId).where(sql`status = 'active'`),
 index('inventory_config_effective_lookup').on(t.companyId,t.productId,t.effectiveFrom),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 foreignKey({columns:[t.companyId,t.productId,t.stockUnitId,t.stockUnitVersion],foreignColumns:[productUnitVersions.companyId,productUnitVersions.productId,productUnitVersions.unitId,productUnitVersions.version]}),
]);

export const replenishmentSettingsVersions=sqliteTable('replenishment_settings_versions',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 productId:text('product_id').notNull(),
 version:integer('version').notNull(),
 changeId:text('change_id').notNull(),
 inventoryConfigId:text('inventory_config_id').notNull(),
 inventoryConfigVersion:integer('inventory_config_version').notNull(),
 dimension:text('dimension').notNull(),
 settingsJson:text('settings_json').notNull(),
 changedBy:text('changed_by').notNull(),
 changeReason:text('change_reason').notNull(),
 changedAt:text('changed_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.productId,t.version]}),
 uniqueIndex('replenishment_settings_change_id').on(t.companyId,t.productId,t.changeId),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 foreignKey({columns:[t.companyId,t.productId,t.inventoryConfigId],foreignColumns:[inventoryConfigVersions.companyId,inventoryConfigVersions.productId,inventoryConfigVersions.id]}),
]);

export const replenishmentProposalOrigins=sqliteTable('replenishment_proposal_origins',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 createId:text('create_id').notNull(),
 productId:text('product_id').notNull(),
 initialStatus:text('initial_status').notNull(),
 snapshotJson:text('snapshot_json').notNull(),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 uniqueIndex('replenishment_proposal_create_id').on(t.companyId,t.createId),
 index('replenishment_proposal_product').on(t.companyId,t.productId),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
]);

export const replenishmentProposalStates=sqliteTable('replenishment_proposal_states',{
 companyId:text('company_id').notNull(),
 proposalId:text('proposal_id').notNull(),
 productId:text('product_id').notNull(),
 revision:integer('revision').notNull(),
 status:text('status').notNull(),
 packs:text('packs').notNull(),
 changeId:text('change_id').notNull(),
 kind:text('kind').notNull(),
 changedBy:text('changed_by').notNull(),
 reason:text('reason').notNull(),
 changedAt:text('changed_at').notNull(),
 invalidationReason:text('invalidation_reason'),
},t=>[
 primaryKey({columns:[t.companyId,t.proposalId]}),
 index('replenishment_proposal_active_product').on(t.companyId,t.productId,t.status),
 foreignKey({columns:[t.companyId,t.proposalId],foreignColumns:[replenishmentProposalOrigins.companyId,replenishmentProposalOrigins.id]}),
]);

export const replenishmentProposalEvents=sqliteTable('replenishment_proposal_events',{
 companyId:text('company_id').notNull(),
 proposalId:text('proposal_id').notNull(),
 revision:integer('revision').notNull(),
 changeId:text('change_id').notNull(),
 kind:text('kind').notNull(),
 fromStatus:text('from_status'),
 status:text('status').notNull(),
 packs:text('packs').notNull(),
 actor:text('actor').notNull(),
 reason:text('reason').notNull(),
 at:text('at').notNull(),
 invalidationReason:text('invalidation_reason'),
},t=>[
 primaryKey({columns:[t.companyId,t.proposalId,t.revision]}),
 uniqueIndex('replenishment_proposal_change_id').on(t.companyId,t.changeId),
 foreignKey({columns:[t.companyId,t.proposalId],foreignColumns:[replenishmentProposalOrigins.companyId,replenishmentProposalOrigins.id]}),
]);

export const inventoryBalancesExact=sqliteTable('inventory_balances_exact',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 productId:text('product_id').notNull(),
 configId:text('config_id').notNull(),
 dimension:text('dimension').notNull(),
 onHandMinor:text('on_hand_minor').notNull(),
 incomingMinor:text('incoming_minor').notNull(),
 estimatedUsedMinor:text('estimated_used_minor').notNull(),
 version:integer('version').notNull(),
 latestCountEffectiveAt:text('latest_count_effective_at'),
 updatedAt:text('updated_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.productId]}),
 foreignKey({columns:[t.companyId,t.productId,t.configId],foreignColumns:[inventoryConfigVersions.companyId,inventoryConfigVersions.productId,inventoryConfigVersions.id]}),
]);

export const inventoryConsumptionApplications=sqliteTable('inventory_consumption_applications',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 idempotencyKey:text('idempotency_key').notNull(),
 contract:text('contract').notNull(),
 requestFingerprint:text('request_fingerprint').notNull(),
 occurredAt:text('occurred_at').notNull(),
 resultJson:text('result_json').notNull(),
 appliedAt:text('applied_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.idempotencyKey]}),
]);

export const inventoryEventsExact=sqliteTable('inventory_events_exact',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 productId:text('product_id').notNull(),
 configId:text('config_id').notNull(),
 action:text('action').notNull(),
 dimension:text('dimension').notNull(),
 quantityMinor:text('quantity_minor'),
 enteredAmount:text('entered_amount'),
 enteredUnitId:text('entered_unit_id'),
 balanceVersionBefore:integer('balance_version_before').notNull(),
 balanceVersionAfter:integer('balance_version_after').notNull(),
 effectiveAt:text('effective_at').notNull(),
 recordedAt:text('recorded_at').notNull(),
 actor:text('actor').notNull(),
 note:text('note').notNull(),
 consumptionKey:text('consumption_key'),
 wasteReason:text('waste_reason'),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 index('inventory_events_exact_product_time').on(t.companyId,t.productId,t.effectiveAt),
 foreignKey({columns:[t.companyId,t.productId,t.configId],foreignColumns:[inventoryConfigVersions.companyId,inventoryConfigVersions.productId,inventoryConfigVersions.id]}),
 foreignKey({columns:[t.companyId,t.consumptionKey],foreignColumns:[inventoryConsumptionApplications.companyId,inventoryConsumptionApplications.idempotencyKey]}),
]);

// A's order-linked incoming port: confirmed supplier-order quantities in exact stock units.
// Written only by the port inside its caller's batch; received grows through later receiving.
export const inventoryOrderIncoming=sqliteTable('inventory_order_incoming',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 confirmationId:text('confirmation_id').notNull(),
 lineId:text('line_id').notNull(),
 productId:text('product_id').notNull(),
 configId:text('config_id').notNull(),
 dimension:text('dimension').notNull(),
 quantityMinor:text('quantity_minor').notNull(),
 receivedMinor:text('received_minor').notNull(),
 releasedMinor:text('released_minor').notNull().default('0'),
 eventId:text('event_id').notNull(),
 actor:text('actor').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.confirmationId,t.lineId]}),
 index('inventory_order_incoming_product').on(t.companyId,t.productId),
 foreignKey({columns:[t.companyId,t.productId,t.configId],foreignColumns:[inventoryConfigVersions.companyId,inventoryConfigVersions.productId,inventoryConfigVersions.id]}),
]);
// Approved delivery receipts, one row per order line per receipt. Inserting a row grows the line's
// received/released totals; the ledger and the line totals always agree.
export const inventoryOrderReceipts=sqliteTable('inventory_order_receipts',{
 companyId:text('company_id').notNull(),
 receiptId:text('receipt_id').notNull(),
 confirmationId:text('confirmation_id').notNull(),
 lineId:text('line_id').notNull(),
 productId:text('product_id').notNull(),
 acceptedMinor:text('accepted_minor').notNull(),
 releasedMinor:text('released_minor').notNull(),
 excessMinor:text('excess_minor').notNull(),
 stockAdded:integer('stock_added').notNull(),
 deliveredAt:text('delivered_at').notNull(),
 eventId:text('event_id').notNull(),
 actor:text('actor').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.receiptId,t.lineId]}),
 index('inventory_order_receipts_line').on(t.companyId,t.confirmationId,t.lineId),
 foreignKey({columns:[t.companyId,t.confirmationId,t.lineId],foreignColumns:[inventoryOrderIncoming.companyId,inventoryOrderIncoming.confirmationId,inventoryOrderIncoming.lineId]}),
]);
// Any insert aborts the batch: guarded port statements insert here only when a precondition fails.
export const inventoryPortGuards=sqliteTable('inventory_port_guards',{reason:text('reason').notNull()});

export const wasteShortcuts=sqliteTable('waste_shortcuts',{
 companyId:text('company_id').notNull(),
 productId:text('product_id').notNull(),
 configId:text('config_id').notNull(),
 revision:integer('revision').notNull(),
 operationId:text('operation_id').notNull(),
 shortcutsJson:text('shortcuts_json').notNull(),
 updatedBy:text('updated_by').notNull(),
 updatedAt:text('updated_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.productId]}),
 uniqueIndex('waste_shortcuts_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.productId,t.configId],foreignColumns:[inventoryConfigVersions.companyId,inventoryConfigVersions.productId,inventoryConfigVersions.id]}),
]);

export const wasteMenuProducts=sqliteTable('waste_menu_products',{
 companyId:text('company_id').notNull(),productId:text('product_id').notNull(),
 offered:integer('offered').notNull(),revision:integer('revision').notNull(),
 operationId:text('operation_id').notNull(),updatedBy:text('updated_by').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.productId]}),
 uniqueIndex('waste_menu_product_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
]);

export const wasteEntries=sqliteTable('waste_entries',{
 companyId:text('company_id').notNull().references(()=>companies.id),id:text('id').notNull(),
 fingerprint:text('fingerprint').notNull(),requestJson:text('request_json').notNull(),
 sourceKind:text('source_kind').notNull(),sourceId:text('source_id').notNull(),itemName:text('item_name').notNull(),
 quantity:integer('quantity').notNull(),reason:text('reason').notNull(),mode:text('mode').notNull(),
 actor:text('actor').notNull(),occurredAt:text('occurred_at').notNull(),recordedAt:text('recorded_at').notNull(),
 status:text('status').notNull(),resultJson:text('result_json').notNull(),claimToken:text('claim_token').notNull(),
 consumptionKey:text('consumption_key'),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),index('waste_entry_company_time').on(t.companyId,t.recordedAt),
 foreignKey({columns:[t.companyId,t.consumptionKey],foreignColumns:[inventoryConsumptionApplications.companyId,inventoryConsumptionApplications.idempotencyKey]}),
]);

export const wasteSaleAllocations=sqliteTable('waste_sale_allocations',{
 companyId:text('company_id').notNull(),applicationKey:text('application_key').notNull(),lineId:text('line_id').notNull(),
 capacity:integer('capacity').notNull(),claimed:integer('claimed').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.applicationKey,t.lineId]}),
 foreignKey({columns:[t.companyId,t.applicationKey],foreignColumns:[inventoryConsumptionApplications.companyId,inventoryConsumptionApplications.idempotencyKey]}),
]);

export const wasteSaleLinks=sqliteTable('waste_sale_links',{
 companyId:text('company_id').notNull(),entryId:text('entry_id').notNull(),
 applicationKey:text('application_key').notNull(),lineId:text('line_id').notNull(),
 operationId:text('operation_id').notNull(),fingerprint:text('fingerprint').notNull(),
 resultJson:text('result_json').notNull(),claimToken:text('claim_token').notNull(),linkedBy:text('linked_by').notNull(),linkedAt:text('linked_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.entryId]}),uniqueIndex('waste_sale_link_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.entryId],foreignColumns:[wasteEntries.companyId,wasteEntries.id]}),
 foreignKey({columns:[t.companyId,t.applicationKey,t.lineId],foreignColumns:[wasteSaleAllocations.companyId,wasteSaleAllocations.applicationKey,wasteSaleAllocations.lineId]}),
]);

export const recipeLineages=sqliteTable('recipe_lineages',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]})]);

export const recipeVersions=sqliteTable('recipe_versions',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 id:text('id').notNull(),
 version:integer('version').notNull(),
 status:text('status').notNull(),
 name:text('name').notNull(),
 activeFrom:text('active_from'),
 activeTo:text('active_to'),
 legacy:integer('legacy').notNull().default(0),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.id]}),
 uniqueIndex('recipe_version_company_recipe_number').on(t.companyId,t.recipeId,t.version),
 uniqueIndex('recipe_version_one_active').on(t.companyId,t.recipeId).where(sql`status = 'active'`),
 index('recipe_version_active_lookup').on(t.companyId,t.recipeId,t.activeFrom,t.activeTo),
 foreignKey({columns:[t.companyId,t.recipeId],foreignColumns:[recipeLineages.companyId,recipeLineages.id]}),
]);

export const recipeVersionIngredients=sqliteTable('recipe_version_ingredients',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 versionId:text('version_id').notNull(),
 position:integer('position').notNull(),
 productId:text('product_id').notNull(),
 unitId:text('unit_id'),
 unitVersion:integer('unit_version'),
 dimension:text('dimension'),
 quantityMinor:text('quantity_minor'),
 enteredAmount:text('entered_amount').notNull(),
 enteredUnitId:text('entered_unit_id'),
 legacyUnitLabel:text('legacy_unit_label'),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.versionId,t.position]}),
 foreignKey({columns:[t.companyId,t.recipeId,t.versionId],foreignColumns:[recipeVersions.companyId,recipeVersions.recipeId,recipeVersions.id]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 foreignKey({columns:[t.companyId,t.productId,t.unitId,t.unitVersion],foreignColumns:[productUnitVersions.companyId,productUnitVersions.productId,productUnitVersions.unitId,productUnitVersions.version]}),
]);

export const recipeModifierLineages=sqliteTable('recipe_modifier_lineages',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 id:text('id').notNull(),
 name:text('name').notNull(),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.id]}),
 foreignKey({columns:[t.companyId,t.recipeId],foreignColumns:[recipeLineages.companyId,recipeLineages.id]}),
]);

export const recipeModifierVersions=sqliteTable('recipe_modifier_versions',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 modifierId:text('modifier_id').notNull(),
 id:text('id').notNull(),
 version:integer('version').notNull(),
 status:text('status').notNull(),
 activeFrom:text('active_from'),
 activeTo:text('active_to'),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.modifierId,t.id]}),
 uniqueIndex('modifier_version_company_recipe_modifier_number').on(t.companyId,t.recipeId,t.modifierId,t.version),
 uniqueIndex('modifier_version_one_active').on(t.companyId,t.recipeId,t.modifierId).where(sql`status = 'active'`),
 index('modifier_version_active_lookup').on(t.companyId,t.recipeId,t.modifierId,t.activeFrom,t.activeTo),
 foreignKey({columns:[t.companyId,t.recipeId,t.modifierId],foreignColumns:[recipeModifierLineages.companyId,recipeModifierLineages.recipeId,recipeModifierLineages.id]}),
]);

export const recipeModifierDeltas=sqliteTable('recipe_modifier_deltas',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 modifierId:text('modifier_id').notNull(),
 versionId:text('version_id').notNull(),
 position:integer('position').notNull(),
 productId:text('product_id').notNull(),
 unitId:text('unit_id').notNull(),
 unitVersion:integer('unit_version').notNull(),
 dimension:text('dimension').notNull(),
 quantityMinor:text('quantity_minor').notNull(),
 enteredAmount:text('entered_amount').notNull(),
 enteredUnitId:text('entered_unit_id').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.modifierId,t.versionId,t.position]}),
 foreignKey({columns:[t.companyId,t.recipeId,t.modifierId,t.versionId],foreignColumns:[recipeModifierVersions.companyId,recipeModifierVersions.recipeId,recipeModifierVersions.modifierId,recipeModifierVersions.id]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 foreignKey({columns:[t.companyId,t.productId,t.unitId,t.unitVersion],foreignColumns:[productUnitVersions.companyId,productUnitVersions.productId,productUnitVersions.unitId,productUnitVersions.version]}),
]);

// "More of the picked choice" (decision 0009): each occurrence of the modifier
// also adds `percent` of the picked option's own changes from choice group `group_id`.
export const recipeModifierExtras=sqliteTable('recipe_modifier_extras',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 modifierId:text('modifier_id').notNull(),
 versionId:text('version_id').notNull(),
 groupId:text('group_id').notNull(),
 percent:integer('percent').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.modifierId,t.versionId]}),
 foreignKey({columns:[t.companyId,t.recipeId,t.modifierId,t.versionId],foreignColumns:[recipeModifierVersions.companyId,recipeModifierVersions.recipeId,recipeModifierVersions.modifierId,recipeModifierVersions.id]}),
 check('recipe_modifier_extra_percent',sql`${t.percent} BETWEEN 1 AND 100`),
]);

export const inventoryReconciliations=sqliteTable('inventory_reconciliations',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 productId:text('product_id').notNull(),
 configId:text('config_id').notNull(),
 dimension:text('dimension'),
 measuredMinor:text('measured_minor'),
 enteredAmount:text('entered_amount').notNull(),
 enteredUnitId:text('entered_unit_id'),
 legacyUnitLabel:text('legacy_unit_label'),
 estimateBeforeMinor:text('estimate_before_minor'),
 varianceMinor:text('variance_minor'),
 effectiveAt:text('effective_at').notNull(),
 recordedAt:text('recorded_at').notNull(),
 actor:text('actor').notNull(),
 note:text('note').notNull(),
 opening:integer('opening').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 index('inventory_reconciliation_product_time').on(t.companyId,t.productId,t.effectiveAt),
 foreignKey({columns:[t.companyId,t.productId,t.configId],foreignColumns:[inventoryConfigVersions.companyId,inventoryConfigVersions.productId,inventoryConfigVersions.id]}),
]);

export const salesEvents=sqliteTable('sales_events',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 eventKey:text('event_key').notNull(),
 lineageKey:text('lineage_key').notNull(),
 applicationKey:text('application_key').notNull(),
 provider:text('provider').notNull(),
 environment:text('environment').notNull(),
 merchantId:text('merchant_id').notNull(),
 externalEventId:text('external_event_id').notNull(),
 externalOrderId:text('external_order_id').notNull(),
 revision:integer('revision').notNull(),
 occurredAt:text('occurred_at').notNull(),
 receivedAt:text('received_at').notNull(),
 sourcePayloadSha256:text('source_payload_sha256').notNull(),
 normalizedJson:text('normalized_json').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.eventKey]}),
 uniqueIndex('sales_event_identity').on(t.companyId,t.provider,t.environment,t.merchantId,t.externalEventId,t.revision),
 uniqueIndex('sales_event_lineage_revision').on(t.companyId,t.lineageKey,t.revision),
 uniqueIndex('sales_event_application_key').on(t.companyId,t.applicationKey),
 index('sales_event_lineage_lookup').on(t.companyId,t.lineageKey,t.revision),
]);

export const salesEventFragments=sqliteTable('sales_event_fragments',{
 companyId:text('company_id').notNull(),
 eventKey:text('event_key').notNull(),
 fragmentJson:text('fragment_json').notNull(),
 expiresAt:text('expires_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.eventKey]}),
 index('sales_event_fragment_expiry').on(t.companyId,t.expiresAt,t.eventKey),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventStates=sqliteTable('sales_event_states',{
 companyId:text('company_id').notNull(),
 eventKey:text('event_key').notNull(),
 lineageKey:text('lineage_key').notNull(),
 revision:integer('revision').notNull(),
 state:text('state').notNull(),
 leaseAttemptId:text('lease_attempt_id'),
 leaseExpiresAt:text('lease_expires_at'),
 lastReason:text('last_reason'),
 linkedEventKey:text('linked_event_key'),
 transitionActor:text('transition_actor').notNull(),
 updatedAt:text('updated_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.eventKey]}),
 index('sales_event_claimable').on(t.companyId,t.state,t.updatedAt),
 index('sales_event_active_leases').on(t.companyId,t.state,t.leaseExpiresAt),
 index('sales_event_lineage_state').on(t.companyId,t.lineageKey,t.revision,t.state),
 uniqueIndex('sales_event_one_processing_lineage').on(t.companyId,t.lineageKey).where(sql`state = 'processing'`),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
 foreignKey({columns:[t.companyId,t.linkedEventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventTransitions=sqliteTable('sales_event_transitions',{
 companyId:text('company_id').notNull(),
 transitionId:text('transition_id').notNull(),
 eventKey:text('event_key').notNull(),
 fromState:text('from_state'),
 toState:text('to_state').notNull(),
 at:text('at').notNull(),
 reason:text('reason'),
 linkedEventKey:text('linked_event_key'),
},t=>[
 primaryKey({columns:[t.companyId,t.transitionId]}),
 index('sales_event_transition_history').on(t.companyId,t.eventKey,t.at),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
 foreignKey({columns:[t.companyId,t.linkedEventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventAttempts=sqliteTable('sales_event_attempts',{
 companyId:text('company_id').notNull(),
 attemptId:text('attempt_id').notNull(),
 eventKey:text('event_key').notNull(),
 startedAt:text('started_at').notNull(),
 leaseExpiresAt:text('lease_expires_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.attemptId]}),
 index('sales_event_attempt_history').on(t.companyId,t.eventKey,t.startedAt),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventAttemptResults=sqliteTable('sales_event_attempt_results',{
 companyId:text('company_id').notNull(),
 attemptId:text('attempt_id').notNull(),
 eventKey:text('event_key').notNull(),
 completedAt:text('completed_at').notNull(),
 outcome:text('outcome').notNull(),
 heldReasonsJson:text('held_reasons_json'),
 issuesJson:text('issues_json'),
 inventoryResultJson:text('inventory_result_json'),
 errorCode:text('error_code'),
},t=>[
 primaryKey({columns:[t.companyId,t.attemptId]}),
 index('sales_event_attempt_result_history').on(t.companyId,t.eventKey,t.completedAt),
 foreignKey({columns:[t.companyId,t.attemptId],foreignColumns:[salesEventAttempts.companyId,salesEventAttempts.attemptId]}),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventConflicts=sqliteTable('sales_event_conflicts',{
 companyId:text('company_id').notNull(),
 conflictId:text('conflict_id').notNull(),
 canonicalEventKey:text('canonical_event_key').notNull(),
 receivedAt:text('received_at').notNull(),
 sourcePayloadSha256:text('source_payload_sha256').notNull(),
 externalEventId:text('external_event_id').notNull(),
 externalOrderId:text('external_order_id').notNull(),
 revision:integer('revision').notNull(),
 reason:text('reason').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.conflictId]}),
 uniqueIndex('sales_event_conflict_receipt').on(t.companyId,t.canonicalEventKey,t.sourcePayloadSha256,t.externalEventId,t.externalOrderId,t.revision),
 index('sales_event_conflict_reads').on(t.companyId,t.canonicalEventKey,t.receivedAt),
 foreignKey({columns:[t.companyId,t.canonicalEventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventResolutions=sqliteTable('sales_event_resolutions',{
 companyId:text('company_id').notNull(),
 resolutionId:text('resolution_id').notNull(),
 eventKey:text('event_key').notNull(),
 kind:text('kind').notNull(),
 actor:text('actor').notNull(),
 reason:text('reason').notNull(),
 at:text('at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.resolutionId]}),
 index('sales_event_resolution_history').on(t.companyId,t.eventKey,t.at),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventConflictResolutions=sqliteTable('sales_event_conflict_resolutions',{
 companyId:text('company_id').notNull(),
 resolutionId:text('resolution_id').notNull(),
 conflictId:text('conflict_id').notNull(),
 canonicalEventKey:text('canonical_event_key').notNull(),
 kind:text('kind').notNull(),
 actor:text('actor').notNull(),
 reason:text('reason').notNull(),
 at:text('at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.resolutionId]}),
 uniqueIndex('sales_event_conflict_resolution').on(t.companyId,t.conflictId),
 foreignKey({columns:[t.companyId,t.conflictId],foreignColumns:[salesEventConflicts.companyId,salesEventConflicts.conflictId]}),
 foreignKey({columns:[t.companyId,t.canonicalEventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventAudits=sqliteTable('sales_event_audits',{
 companyId:text('company_id').notNull(),
 auditId:text('audit_id').notNull(),
 eventKey:text('event_key').notNull(),
 action:text('action').notNull(),
 actor:text('actor').notNull(),
 at:text('at').notNull(),
 reason:text('reason'),
 conflictId:text('conflict_id'),
},t=>[
 primaryKey({columns:[t.companyId,t.auditId]}),
 index('sales_event_audit_history').on(t.companyId,t.eventKey,t.at),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
 foreignKey({columns:[t.companyId,t.conflictId],foreignColumns:[salesEventConflicts.companyId,salesEventConflicts.conflictId]}),
]);

export const salesEventCorrections=sqliteTable('sales_event_corrections',{
 companyId:text('company_id').notNull(),
 correctionId:text('correction_id').notNull(),
 eventKey:text('event_key').notNull(),
 status:text('status').notNull(),
 actor:text('actor').notNull(),
 reason:text('reason').notNull(),
 requestedAt:text('requested_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.correctionId]}),
 index('sales_event_pending_corrections').on(t.companyId,t.status,t.requestedAt),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventOccurrenceConfirmations=sqliteTable('sales_event_occurrence_confirmations',{
 companyId:text('company_id').notNull(),
 eventKey:text('event_key').notNull(),
 occurredAt:text('occurred_at').notNull(),
 actor:text('actor').notNull(),
 reason:text('reason').notNull(),
 confirmedAt:text('confirmed_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.eventKey]}),
 foreignKey({columns:[t.companyId,t.eventKey],foreignColumns:[salesEvents.companyId,salesEvents.eventKey]}),
]);

export const salesEventCorrectionItems=sqliteTable('sales_event_correction_items',{
 companyId:text('company_id').notNull(),
 correctionId:text('correction_id').notNull(),
 productId:text('product_id').notNull(),
 dimension:text('dimension').notNull(),
 suggestedMinor:text('suggested_minor').notNull(),
 approvedMinor:text('approved_minor').notNull(),
 expectedBalanceVersion:integer('expected_balance_version').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.correctionId,t.productId]}),
 foreignKey({columns:[t.companyId,t.correctionId],foreignColumns:[salesEventCorrections.companyId,salesEventCorrections.correctionId]}),
]);

export const salesEventCorrectionResults=sqliteTable('sales_event_correction_results',{
 companyId:text('company_id').notNull(),
 correctionId:text('correction_id').notNull(),
 resultJson:text('result_json').notNull(),
 confirmedBy:text('confirmed_by').notNull(),
 appliedAt:text('applied_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.correctionId]}),
 foreignKey({columns:[t.companyId,t.correctionId],foreignColumns:[salesEventCorrections.companyId,salesEventCorrections.correctionId]}),
]);

export const recipeVersionChoices=sqliteTable('recipe_version_choices',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 versionId:text('version_id').notNull(),
 groupsJson:text('groups_json').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId,t.versionId]}),
 foreignKey({columns:[t.companyId,t.recipeId,t.versionId],foreignColumns:[recipeVersions.companyId,recipeVersions.recipeId,recipeVersions.id]}),
]);

export const inventorySetupOperations=sqliteTable('inventory_setup_operations',{
 companyId:text('company_id').notNull(),
 operationId:text('operation_id').notNull(),
 kind:text('kind').notNull(),
 fingerprint:text('fingerprint').notNull(),
 resultJson:text('result_json').notNull(),
 writeGuard:integer('write_guard').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.operationId]}),
 foreignKey({columns:[t.companyId],foreignColumns:[companies.id]}),
]);

export const salesEventCorrectionAdjustments=sqliteTable('sales_event_correction_adjustments',{
 companyId:text('company_id').notNull(),
 correctionId:text('correction_id').notNull(),
 inventoryEventId:text('inventory_event_id').notNull(),
 productId:text('product_id').notNull(),
 dimension:text('dimension').notNull(),
 quantityMinor:text('quantity_minor').notNull(),
 balanceVersionBefore:integer('balance_version_before').notNull(),
 balanceVersionAfter:integer('balance_version_after').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.correctionId,t.productId]}),
 uniqueIndex('sales_correction_inventory_event').on(t.companyId,t.inventoryEventId),
 foreignKey({columns:[t.companyId,t.correctionId],foreignColumns:[salesEventCorrections.companyId,salesEventCorrections.correctionId]}),
 foreignKey({columns:[t.companyId,t.inventoryEventId],foreignColumns:[inventoryEventsExact.companyId,inventoryEventsExact.id]}),
]);

// C4 simulation only; these records never authorize the legacy purchasing path.
export const supplierSimulationOrders=sqliteTable('supplier_simulation_orders',{
 companyId:text('company_id').notNull(),
 id:text('id').notNull(),
 sourceJson:text('source_json').notNull(),
 status:text('status').notNull(),
 revision:integer('revision').notNull(),
 quoteId:text('quote_id'),
 approvalId:text('approval_id'),
 sendOperationId:text('send_operation_id'),
 externalId:text('external_id'),
 createdAt:text('created_at').notNull(),
 updatedAt:text('updated_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 foreignKey({columns:[t.companyId],foreignColumns:[companies.id]}),
]);
export const supplierSimulationQuotes=sqliteTable('supplier_simulation_quotes',{
 companyId:text('company_id').notNull(),
 orderId:text('order_id').notNull(),
 id:text('id').notNull(),
 quoteJson:text('quote_json').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 uniqueIndex('supplier_quote_order_identity').on(t.companyId,t.orderId,t.id),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[supplierSimulationOrders.companyId,supplierSimulationOrders.id]}),
]);
export const supplierSimulationApprovals=sqliteTable('supplier_simulation_approvals',{
 companyId:text('company_id').notNull(),
 orderId:text('order_id').notNull(),
 id:text('id').notNull(),
 quoteId:text('quote_id').notNull(),
 quoteFingerprint:text('quote_fingerprint').notNull(),
 sourceFingerprint:text('source_fingerprint').notNull(),
 actor:text('actor').notNull(),
 approvedAt:text('approved_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 foreignKey({columns:[t.companyId,t.orderId,t.quoteId],foreignColumns:[supplierSimulationQuotes.companyId,supplierSimulationQuotes.orderId,supplierSimulationQuotes.id]}),
]);
export const supplierSimulationOperations=sqliteTable('supplier_simulation_operations',{
 companyId:text('company_id').notNull(),
 operationId:text('operation_id').notNull(),
 orderId:text('order_id').notNull(),
 fingerprint:text('fingerprint').notNull(),
 resultJson:text('result_json').notNull(),
 writeGuard:integer('write_guard').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.operationId]}),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[supplierSimulationOrders.companyId,supplierSimulationOrders.id]}),
]);
export const supplierSimulationEvents=sqliteTable('supplier_simulation_events',{
 companyId:text('company_id').notNull(),
 orderId:text('order_id').notNull(),
 revision:integer('revision').notNull(),
 operationId:text('operation_id').notNull(),
 kind:text('kind').notNull(),
 status:text('status').notNull(),
 actor:text('actor').notNull(),
 detailJson:text('detail_json').notNull(),
 at:text('at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.orderId,t.revision]}),
 uniqueIndex('supplier_event_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.operationId],foreignColumns:[supplierSimulationOperations.companyId,supplierSimulationOperations.operationId]}),
]);
export const supplierSimulationSourceHolds=sqliteTable('supplier_simulation_source_holds',{
 companyId:text('company_id').notNull(),
 orderId:text('order_id').notNull(),
 proposalId:text('proposal_id').notNull(),
 productId:text('product_id').notNull(),
 sourceRevision:integer('source_revision').notNull(),
 active:integer('active').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.orderId,t.proposalId]}),
 uniqueIndex('supplier_active_source_hold').on(t.companyId,t.proposalId).where(sql`${t.active}=1`),
 uniqueIndex('supplier_active_product_hold').on(t.companyId,t.productId).where(sql`${t.active}=1`),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[supplierSimulationOrders.companyId,supplierSimulationOrders.id]}),
 foreignKey({columns:[t.companyId,t.proposalId],foreignColumns:[replenishmentProposalOrigins.companyId,replenishmentProposalOrigins.id]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
]);
export const supplierSimulationReservations=sqliteTable('supplier_simulation_reservations',{
 companyId:text('company_id').notNull(),
 orderId:text('order_id').notNull(),
 day:text('day').notNull(),
 currency:text('currency').notNull(),
 totalMinor:integer('total_minor').notNull(),
 state:text('state').notNull(),
 reservedAt:text('reserved_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.orderId]}),
 index('supplier_daily_exposure').on(t.companyId,t.currency,t.day,t.state),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[supplierSimulationOrders.companyId,supplierSimulationOrders.id]}),
]);

// Durable PO drafts; no supplier submission or inventory authorization.
export const purchaseOrderDrafts=sqliteTable('purchase_order_drafts',{
 companyId:text('company_id').notNull().references(()=>companies.id),id:text('id').notNull(),
 number:text('number').notNull(),supplierId:text('supplier_id').notNull(),
 status:text('status').notNull(),revision:integer('revision').notNull(),
 snapshotJson:text('snapshot_json').notNull(),createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),uniqueIndex('po_draft_number').on(t.companyId,t.number),
 index('po_draft_history').on(t.companyId,t.createdAt,t.id)]);
export const purchaseOrderDraftLines=sqliteTable('purchase_order_draft_lines',{
 companyId:text('company_id').notNull(),orderId:text('order_id').notNull(),id:text('id').notNull(),
 kind:text('kind').notNull(),productId:text('product_id'),proposalId:text('proposal_id'),
 sourceRevision:integer('source_revision'),dataJson:text('data_json').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.orderId,t.id]}),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[purchaseOrderDrafts.companyId,purchaseOrderDrafts.id]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 foreignKey({columns:[t.companyId,t.proposalId],foreignColumns:[replenishmentProposalOrigins.companyId,replenishmentProposalOrigins.id]})]);
export const purchaseOrderDraftOperations=sqliteTable('purchase_order_draft_operations',{
 companyId:text('company_id').notNull(),operationId:text('operation_id').notNull(),orderId:text('order_id').notNull(),
 fingerprint:text('fingerprint').notNull(),resultJson:text('result_json').notNull(),writeGuard:integer('write_guard').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.operationId]}),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[purchaseOrderDrafts.companyId,purchaseOrderDrafts.id]})]);
export const purchaseOrderDraftEvents=sqliteTable('purchase_order_draft_events',{
 companyId:text('company_id').notNull(),orderId:text('order_id').notNull(),revision:integer('revision').notNull(),
 operationId:text('operation_id').notNull(),kind:text('kind').notNull(),actor:text('actor').notNull(),
 reason:text('reason').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.orderId,t.revision]}),uniqueIndex('po_draft_event_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[purchaseOrderDrafts.companyId,purchaseOrderDrafts.id]}),
 foreignKey({columns:[t.companyId,t.operationId],foreignColumns:[purchaseOrderDraftOperations.companyId,purchaseOrderDraftOperations.operationId]})]);

// Full snapshots for every edit/review/cancel; the original header/lines stay immutable.
export const purchaseOrderDraftRevisions=sqliteTable('purchase_order_draft_revisions',{
 companyId:text('company_id').notNull(),orderId:text('order_id').notNull(),revision:integer('revision').notNull(),
 status:text('status').notNull(),snapshotJson:text('snapshot_json').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.orderId,t.revision]}),
 foreignKey({columns:[t.companyId,t.orderId,t.revision],foreignColumns:[purchaseOrderDraftEvents.companyId,purchaseOrderDraftEvents.orderId,purchaseOrderDraftEvents.revision]})]);

// Company supplier registry: mutable heads, immutable versions/receipts/audit.
export const purchasingSuppliers=sqliteTable('purchasing_suppliers',{
 companyId:text('company_id').notNull().references(()=>companies.id),id:text('id').notNull(),
 version:integer('version').notNull(),status:text('status').notNull(),name:text('name').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),index('purchasing_supplier_list').on(t.companyId,t.updatedAt,t.id)]);
export const purchasingSupplierVersions=sqliteTable('purchasing_supplier_versions',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),version:integer('version').notNull(),dataJson:text('data_json').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id,t.version]}),foreignKey({columns:[t.companyId,t.id],foreignColumns:[purchasingSuppliers.companyId,purchasingSuppliers.id]})]);
export const purchasingMappings=sqliteTable('purchasing_mappings',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),version:integer('version').notNull(),status:text('status').notNull(),
 supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),locationId:text('location_id').notNull(),
 productId:text('product_id').notNull(),sku:text('sku').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),
 foreignKey({columns:[t.companyId,t.supplierId],foreignColumns:[purchasingSuppliers.companyId,purchasingSuppliers.id]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 uniqueIndex('purchasing_active_sku').on(t.companyId,t.supplierId,t.accountId,t.locationId,t.sku).where(sql`${t.status}='active'`),
 index('purchasing_mapping_list').on(t.companyId,t.supplierId,t.updatedAt,t.id)]);
export const purchasingMappingVersions=sqliteTable('purchasing_mapping_versions',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),version:integer('version').notNull(),dataJson:text('data_json').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id,t.version]}),foreignKey({columns:[t.companyId,t.id],foreignColumns:[purchasingMappings.companyId,purchasingMappings.id]})]);
export const purchasingRegistryOperations=sqliteTable('purchasing_registry_operations',{
 companyId:text('company_id').notNull().references(()=>companies.id),operationId:text('operation_id').notNull(),
 fingerprint:text('fingerprint').notNull(),resultJson:text('result_json').notNull(),writeGuard:integer('write_guard').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.operationId]})]);
export const purchasingRegistryEvents=sqliteTable('purchasing_registry_events',{
 companyId:text('company_id').notNull(),kind:text('kind').notNull(),entityId:text('entity_id').notNull(),version:integer('version').notNull(),
 operationId:text('operation_id').notNull(),actor:text('actor').notNull(),reason:text('reason').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.kind,t.entityId,t.version]}),uniqueIndex('purchasing_registry_event_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.operationId],foreignColumns:[purchasingRegistryOperations.companyId,purchasingRegistryOperations.operationId]})]);

// Fictional cart permission only. Append configuration versions; never store session secrets.
export const poCartConnections=sqliteTable('po_cart_connections',{
 companyId:text('company_id').notNull().references(()=>companies.id),id:text('id').notNull(),
 version:integer('version').notNull(),dataJson:text('data_json').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id,t.version]})]);
// Owner-set café time zone for daily/monthly windows. Append versions only.
export const companyTimeZones=sqliteTable('company_time_zones',{
 companyId:text('company_id').notNull().references(()=>companies.id),version:integer('version').notNull(),
 timeZone:text('time_zone').notNull(),actor:text('actor').notNull(),createdAt:text('created_at').notNull(),
 operationId:text('operation_id').notNull(),fingerprint:text('fingerprint').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.version]}),uniqueIndex('company_time_zone_operation').on(t.companyId,t.operationId)]);
// Rows without an actor are fictional test policies; owner-set rows add day/month limits.
export const poCartBudgetPolicies=sqliteTable('po_cart_budget_policies',{
 companyId:text('company_id').notNull().references(()=>companies.id),version:integer('version').notNull(),
 perOrderMinor:integer('per_order_minor').notNull(),outstandingMinor:integer('outstanding_minor').notNull(),
 perDayMinor:integer('per_day_minor'),perMonthMinor:integer('per_month_minor'),actor:text('actor'),createdAt:text('created_at'),
 operationId:text('operation_id'),fingerprint:text('fingerprint'),
},t=>[primaryKey({columns:[t.companyId,t.version]}),uniqueIndex('po_cart_policy_operation').on(t.companyId,t.operationId)]);
export const poCartAuthorizations=sqliteTable('po_cart_authorizations',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),orderId:text('order_id').notNull(),
 generation:integer('generation').notNull(),
 revision:integer('revision').notNull(),status:text('status').notNull(),
 connectionId:text('connection_id').notNull(),connectionVersion:integer('connection_version').notNull(),
 policyVersion:integer('policy_version').notNull(),payloadJson:text('payload_json').notNull(),
 createdAt:text('created_at').notNull(),startedAt:text('started_at'),releasedAt:text('released_at'),
},t=>[primaryKey({columns:[t.companyId,t.id]}),
 uniqueIndex('po_cart_unreleased_order').on(t.companyId,t.orderId).where(sql`${t.releasedAt} IS NULL`),
 uniqueIndex('po_cart_order_history').on(t.companyId,t.orderId,t.generation),
 foreignKey({columns:[t.companyId,t.orderId],foreignColumns:[purchaseOrderDrafts.companyId,purchaseOrderDrafts.id]}),
 foreignKey({columns:[t.companyId,t.connectionId,t.connectionVersion],foreignColumns:[poCartConnections.companyId,poCartConnections.id,poCartConnections.version]}),
 foreignKey({columns:[t.companyId,t.policyVersion],foreignColumns:[poCartBudgetPolicies.companyId,poCartBudgetPolicies.version]})]);
export const poCartCommitments=sqliteTable('po_cart_commitments',{
 companyId:text('company_id').notNull(),authorizationId:text('authorization_id').notNull(),
 productId:text('product_id').notNull(),proposalId:text('proposal_id'),
 quantityJson:text('quantity_json').notNull(),active:integer('active').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.authorizationId,t.productId]}),
 uniqueIndex('po_cart_active_product').on(t.companyId,t.productId).where(sql`${t.active}=1`),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]}),
 foreignKey({columns:[t.companyId,t.productId],foreignColumns:[products.owner,products.id]}),
 foreignKey({columns:[t.companyId,t.proposalId],foreignColumns:[replenishmentProposalOrigins.companyId,replenishmentProposalOrigins.id]})]);
export const poCartReservations=sqliteTable('po_cart_reservations',{
 companyId:text('company_id').notNull(),authorizationId:text('authorization_id').notNull(),
 totalMinor:integer('total_minor').notNull(),state:text('state').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.authorizationId]}),
 index('po_cart_exposure').on(t.companyId,t.state),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]})]);
export const poCartOperations=sqliteTable('po_cart_operations',{
 companyId:text('company_id').notNull(),operationId:text('operation_id').notNull(),authorizationId:text('authorization_id').notNull(),
 fingerprint:text('fingerprint').notNull(),receiptJson:text('receipt_json').notNull(),writeGuard:integer('write_guard').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.operationId]}),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]})]);
export const poCartEvents=sqliteTable('po_cart_events',{
 companyId:text('company_id').notNull(),authorizationId:text('authorization_id').notNull(),revision:integer('revision').notNull(),
 kind:text('kind').notNull(),actor:text('actor').notNull(),reason:text('reason').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.authorizationId,t.revision]}),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]})]);

// Durable fictional jobs. Account-cart ownership intentionally excludes location/version.
export const poCartJobs=sqliteTable('po_cart_jobs',{
 browserConfigJson:text('browser_config_json'),
 companyId:text('company_id').notNull(),id:text('id').notNull(),authorizationId:text('authorization_id').notNull(),
 authorizationRevision:integer('authorization_revision').notNull(),inputsJson:text('inputs_json').notNull(),
 supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),requestedBy:text('requested_by').notNull(),
 revision:integer('revision').notNull(),state:text('state').notNull(),purchaseState:text('purchase_state').notNull(),
 deliveryState:text('delivery_state').notNull(),kind:text('kind').notNull(),actor:text('actor').notNull(),reason:text('reason').notNull(),
 createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),uniqueIndex('po_cart_job_authorization').on(t.companyId,t.authorizationId),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]})]);
export const poCartOwners=sqliteTable('po_cart_owners',{
 companyId:text('company_id').notNull().references(()=>companies.id),supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),
 jobId:text('job_id'),fence:integer('fence').notNull(),workerId:text('worker_id'),leaseUntil:text('lease_until'),
},t=>[primaryKey({columns:[t.companyId,t.supplierId,t.accountId]}),uniqueIndex('po_cart_owned_job').on(t.companyId,t.jobId),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]})]);
export const poCartAttempts=sqliteTable('po_cart_attempts',{
 companyId:text('company_id').notNull(),jobId:text('job_id').notNull(),id:text('id').notNull(),lineId:text('line_id').notNull(),
 workerId:text('worker_id').notNull(),fence:integer('fence').notNull(),intentJson:text('intent_json').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.jobId,t.id]}),uniqueIndex('po_cart_line_attempt').on(t.companyId,t.jobId,t.lineId),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]})]);
export const poCartResults=sqliteTable('po_cart_results',{
 companyId:text('company_id').notNull(),jobId:text('job_id').notNull(),attemptId:text('attempt_id').notNull(),
 outcome:text('outcome').notNull(),observationJson:text('observation_json').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.jobId,t.attemptId]}),
 foreignKey({columns:[t.companyId,t.jobId,t.attemptId],foreignColumns:[poCartAttempts.companyId,poCartAttempts.jobId,poCartAttempts.id]})]);
export const poCartJobOperations=sqliteTable('po_cart_job_operations',{
 companyId:text('company_id').notNull(),operationId:text('operation_id').notNull(),jobId:text('job_id').notNull(),
 fingerprint:text('fingerprint').notNull(),receiptJson:text('receipt_json').notNull(),writeGuard:integer('write_guard').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.operationId]}),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]})]);
export const poCartJobEvents=sqliteTable('po_cart_job_events',{
 companyId:text('company_id').notNull(),jobId:text('job_id').notNull(),revision:integer('revision').notNull(),
 kind:text('kind').notNull(),actor:text('actor').notNull(),reason:text('reason').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.jobId,t.revision]}),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]})]);

// Local worker transport credentials. Scope belongs to identity and never rotates.
export const poCartWorkerIdentities=sqliteTable('po_cart_worker_identities',{
 consumerKind:text('consumer_kind').notNull().default('fake'),
 id:text('id').primaryKey().notNull(),companyId:text('company_id').notNull().references(()=>companies.id),
 supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),version:integer('version').notNull(),
 status:text('status').notNull(),createdAt:text('created_at').notNull(),
});
export const poCartWorkerCredentials=sqliteTable('po_cart_worker_credentials',{
 id:text('id').primaryKey().notNull(),workerId:text('worker_id').notNull().references(()=>poCartWorkerIdentities.id),
 secretHash:text('secret_hash').notNull(),identityVersion:integer('identity_version').notNull(),status:text('status').notNull(),
 expiresAt:text('expires_at').notNull(),createdAt:text('created_at').notNull(),revokedAt:text('revoked_at'),
},t=>[uniqueIndex('po_cart_worker_secret_hash').on(t.secretHash)]);
export const poCartWorkerCredentialEvents=sqliteTable('po_cart_worker_credential_events',{
 id:integer('id').primaryKey({autoIncrement:true}),workerId:text('worker_id').notNull().references(()=>poCartWorkerIdentities.id),
 credentialId:text('credential_id').notNull().references(()=>poCartWorkerCredentials.id),kind:text('kind').notNull(),at:text('at').notNull(),
});

// Complete cart observations are immutable application evidence, never browser capabilities.
export const poCartBrowserEvidence=sqliteTable('po_cart_browser_evidence',{
 companyId:text('company_id').notNull(),jobId:text('job_id').notNull(),kind:text('kind').notNull(),
 observationJson:text('observation_json').notNull(),verified:integer('verified').notNull(),reason:text('reason').notNull(),
 workerId:text('worker_id').notNull(),fence:integer('fence').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.jobId,t.kind]}),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]})]);

// Supervised fictional browser ownership and append-only observations/operation receipts.
export const poCartBrowserSessions=sqliteTable('po_cart_browser_sessions',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),jobId:text('job_id').notNull(),
 supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),purpose:text('purpose').notNull(),requestedBy:text('requested_by').notNull(),
 revision:integer('revision').notNull(),state:text('state').notNull(),fence:integer('fence').notNull(),workerId:text('worker_id'),leaseUntil:text('lease_until'),
 expiresAt:text('expires_at').notNull(),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),closedAt:text('closed_at'),reason:text('reason').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),
 uniqueIndex('po_cart_browser_active_account').on(t.companyId,t.supplierId,t.accountId).where(sql`${t.state} IN ('requested','opening','open','closing')`),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]})]);
export const poCartBrowserObservations=sqliteTable('po_cart_browser_observations',{
 companyId:text('company_id').notNull(),sessionId:text('session_id').notNull(),phase:text('phase').notNull(),
 observationJson:text('observation_json').notNull(),verified:integer('verified').notNull(),reason:text('reason').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.sessionId,t.phase]}),
 foreignKey({columns:[t.companyId,t.sessionId],foreignColumns:[poCartBrowserSessions.companyId,poCartBrowserSessions.id]})]);
export const poCartBrowserOperations=sqliteTable('po_cart_browser_operations',{
 companyId:text('company_id').notNull(),operationId:text('operation_id').notNull(),sessionId:text('session_id').notNull(),
 fingerprint:text('fingerprint').notNull(),receiptJson:text('receipt_json').notNull(),writeGuard:integer('write_guard').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.operationId]}),
 foreignKey({columns:[t.companyId,t.sessionId],foreignColumns:[poCartBrowserSessions.companyId,poCartBrowserSessions.id]})]);

// Independent closed-inspection evidence and explicit manager decisions. Neither grants a browser write.
export const poCartReconciliationEvidence=sqliteTable('po_cart_reconciliation_evidence',{
 companyId:text('company_id').notNull(),sessionId:text('session_id').notNull(),jobId:text('job_id').notNull(),
 jobRevision:integer('job_revision').notNull(),authorizationRevision:integer('authorization_revision').notNull(),sessionRevision:integer('session_revision').notNull(),
 fence:integer('fence').notNull(),workerId:text('worker_id').notNull(),credentialId:text('credential_id').notNull(),identityVersion:integer('identity_version').notNull(),
 baselineVerified:integer('baseline_verified').notNull(),finalVerified:integer('final_verified').notNull(),
 baselineReason:text('baseline_reason').notNull(),finalReason:text('final_reason').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.sessionId]}),
 foreignKey({columns:[t.companyId,t.sessionId],foreignColumns:[poCartBrowserSessions.companyId,poCartBrowserSessions.id]}),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]}),
 foreignKey({columns:[t.credentialId],foreignColumns:[poCartWorkerCredentials.id]})]);
export const poCartReconciliations=sqliteTable('po_cart_reconciliations',{
 companyId:text('company_id').notNull(),operationId:text('operation_id').notNull(),sessionId:text('session_id').notNull(),jobId:text('job_id').notNull(),
 authorizationId:text('authorization_id').notNull(),jobRevision:integer('job_revision').notNull(),authorizationRevision:integer('authorization_revision').notNull(),
 fence:integer('fence').notNull(),actor:text('actor').notNull(),action:text('action').notNull(),note:text('note').notNull(),at:text('at').notNull(),
 fingerprint:text('fingerprint').notNull(),receiptJson:text('receipt_json').notNull(),writeGuard:integer('write_guard').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.operationId]}),uniqueIndex('po_cart_one_reconciliation').on(t.companyId,t.sessionId),
 foreignKey({columns:[t.companyId,t.sessionId],foreignColumns:[poCartReconciliationEvidence.companyId,poCartReconciliationEvidence.sessionId]}),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]}),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]})]);
// Manager-entered supplier purchase confirmation. One per cart job; the supplier reference is
// unique per company/supplier/account. Immutable once saved; over-cap totals wait for owner review.
export const poCartConfirmations=sqliteTable('po_cart_confirmations',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),jobId:text('job_id').notNull(),jobRevision:integer('job_revision').notNull(),
 authorizationId:text('authorization_id').notNull(),authorizationRevision:integer('authorization_revision').notNull(),orderId:text('order_id').notNull(),
 supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),supplierReference:text('supplier_reference').notNull(),
 currency:text('currency').notNull(),linesJson:text('lines_json').notNull(),extrasJson:text('extras_json').notNull(),chargesJson:text('charges_json').notNull(),
 itemSubtotalMinor:integer('item_subtotal_minor').notNull(),chargesMinor:integer('charges_minor').notNull(),totalMinor:integer('total_minor').notNull(),
 capMinor:integer('cap_minor').notNull(),expectedDelivery:text('expected_delivery').notNull(),state:text('state').notNull(),provenance:text('provenance').notNull(),
 note:text('note').notNull(),actor:text('actor').notNull(),createdAt:text('created_at').notNull(),
 operationId:text('operation_id').notNull(),fingerprint:text('fingerprint').notNull(),receiptJson:text('receipt_json').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),uniqueIndex('po_cart_one_confirmation').on(t.companyId,t.jobId),
 uniqueIndex('po_cart_confirmation_reference').on(t.companyId,t.supplierId,t.accountId,t.supplierReference),
 uniqueIndex('po_cart_confirmation_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.jobId],foreignColumns:[poCartJobs.companyId,poCartJobs.id]}),
 foreignKey({columns:[t.companyId,t.authorizationId],foreignColumns:[poCartAuthorizations.companyId,poCartAuthorizations.id]})]);
// Delivery counts for confirmed orders. Staff or managers count blind; an owner or manager then
// approves (posting A's receipt port in the same batch) or asks for a recount. Immutable after.
export const poCartDeliveries=sqliteTable('po_cart_deliveries',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),confirmationId:text('confirmation_id').notNull(),jobId:text('job_id').notNull(),
 deliveredAt:text('delivered_at').notNull(),countJson:text('count_json').notNull(),countNote:text('count_note').notNull(),
 countedBy:text('counted_by').notNull(),countedAt:text('counted_at').notNull(),
 countOperationId:text('count_operation_id').notNull(),countFingerprint:text('count_fingerprint').notNull(),
 state:text('state').notNull(),decisionJson:text('decision_json'),decisionNote:text('decision_note'),stockReceipt:integer('stock_receipt'),
 decidedBy:text('decided_by'),decidedAt:text('decided_at'),decisionOperationId:text('decision_operation_id'),decisionFingerprint:text('decision_fingerprint'),
},t=>[primaryKey({columns:[t.companyId,t.id]}),
 uniqueIndex('po_cart_delivery_count_operation').on(t.companyId,t.countOperationId),
 uniqueIndex('po_cart_delivery_decision_operation').on(t.companyId,t.decisionOperationId),
 uniqueIndex('po_cart_delivery_one_pending').on(t.companyId,t.confirmationId).where(sql`${t.state}='counted'`),
 foreignKey({columns:[t.companyId,t.confirmationId],foreignColumns:[poCartConfirmations.companyId,poCartConfirmations.id]})]);
// Any insert aborts the batch: an approval inserts here only when its delivery is no longer pending.
export const poCartDeliveryGuards=sqliteTable('po_cart_delivery_guards',{reason:text('reason').notNull()});
// One closure per confirmed order: everything received, or the rest marked as not arriving. It settles the spending hold.
export const poCartOrderClosures=sqliteTable('po_cart_order_closures',{
 companyId:text('company_id').notNull(),confirmationId:text('confirmation_id').notNull(),jobId:text('job_id').notNull(),authorizationId:text('authorization_id').notNull(),
 kind:text('kind').notNull(),releaseJson:text('release_json').notNull(),stockReceipt:integer('stock_receipt').notNull(),note:text('note').notNull(),
 closedBy:text('closed_by').notNull(),closedAt:text('closed_at').notNull(),operationId:text('operation_id').notNull(),fingerprint:text('fingerprint').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.confirmationId]}),
 uniqueIndex('po_cart_order_closure_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.confirmationId],foreignColumns:[poCartConfirmations.companyId,poCartConfirmations.id]})]);

// Private document identities and durable recovery metadata. File bytes live in the object port.
export const documentArchiveIntents=sqliteTable('document_archive_intents',{
 companyId:text('company_id').notNull().references(()=>companies.id),id:text('id').notNull(),operationId:text('operation_id').notNull(),actorId:text('actor_id').notNull(),
 fingerprint:text('fingerprint').notNull(),requestJson:text('request_json').notNull(),template:text('template').notNull(),requestedAt:text('requested_at').notNull(),
 state:text('state').notNull(),token:text('token').notNull(),leaseUntil:text('lease_until'),manifestJson:text('manifest_json'),artifactJson:text('artifact_json'),
 reason:text('reason'),writeId:text('write_id').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),uniqueIndex('document_archive_operation').on(t.companyId,t.operationId),
 check('document_archive_request_json',sql`json_valid(${t.requestJson})`),
 check('document_archive_state',sql`${t.state} IN ('reserved','prepared','held','ready')`),
 check('document_archive_manifest_json',sql`${t.manifestJson} IS NULL OR json_valid(${t.manifestJson})`),
 check('document_archive_artifact_json',sql`${t.artifactJson} IS NULL OR json_valid(${t.artifactJson})`),
 check('document_archive_fingerprint',sql`length(${t.fingerprint})=64 AND ${t.fingerprint} NOT GLOB '*[^0-9a-f]*'`),
 check('document_archive_request_binding',sql`json_extract(${t.requestJson},'$.companyId') IS ${t.companyId} AND json_extract(${t.requestJson},'$.operationId') IS ${t.operationId}`),
 check('document_archive_requested_at',sql`${t.requestedAt}<=${t.updatedAt} AND length(${t.requestedAt})=24 AND julianday(${t.requestedAt}) IS NOT NULL`),
 check('document_archive_updated_at',sql`length(${t.updatedAt})=24 AND julianday(${t.updatedAt}) IS NOT NULL`),
 check('document_archive_issued_state',sql`(${t.state}='ready')=(${t.artifactJson} IS NOT NULL)`),
 check('document_archive_lease_state',sql`(${t.state} IN ('held','ready'))=(${t.leaseUntil} IS NULL)`),
 check('document_archive_prepared_state',sql`${t.state}!='prepared' OR ${t.manifestJson} IS NOT NULL`),
 check('document_archive_reserved_state',sql`${t.state}!='reserved' OR ${t.manifestJson} IS NULL`),
 check('document_archive_lease_time',sql`${t.leaseUntil} IS NULL OR ${t.leaseUntil}>${t.updatedAt}`),
]);
export const documentArchiveLeases=sqliteTable('document_archive_leases',{
 companyId:text('company_id').notNull(),documentId:text('document_id').notNull(),token:text('token').notNull(),expiresAt:text('expires_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.documentId,t.token]}),uniqueIndex('document_archive_lease_token').on(t.token),
 foreignKey({columns:[t.companyId,t.documentId],foreignColumns:[documentArchiveIntents.companyId,documentArchiveIntents.id]})]);
export const documentArchiveObservations=sqliteTable('document_archive_observations',{
 companyId:text('company_id').notNull(),documentId:text('document_id').notNull(),id:text('id').notNull(),actorId:text('actor_id').notNull(),token:text('token'),
 payloadJson:text('payload_json').notNull(),at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.documentId,t.id]}),
 foreignKey({columns:[t.companyId,t.documentId],foreignColumns:[documentArchiveIntents.companyId,documentArchiveIntents.id]}),
 foreignKey({columns:[t.companyId,t.documentId,t.token],foreignColumns:[documentArchiveLeases.companyId,documentArchiveLeases.documentId,documentArchiveLeases.token]}),
 check('document_archive_observation_json',sql`json_valid(${t.payloadJson})`),
]);

// Weekly PO draft schedules: immutable versions, one supplier-list group per schedule. The latest version is current.
export const poDraftSchedules=sqliteTable('po_draft_schedules',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),version:integer('version').notNull(),status:text('status').notNull(),
 supplierId:text('supplier_id').notNull(),accountId:text('account_id').notNull(),locationId:text('location_id').notNull(),
 weekday:integer('weekday').notNull(),localTime:text('local_time').notNull(),marginPercent:integer('margin_percent').notNull(),
 responsibleUserId:text('responsible_user_id').notNull(),reason:text('reason').notNull(),actor:text('actor').notNull(),createdAt:text('created_at').notNull(),
 operationId:text('operation_id').notNull(),fingerprint:text('fingerprint').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id,t.version]}),uniqueIndex('po_draft_schedule_operation').on(t.companyId,t.operationId),
 index('po_draft_schedule_group').on(t.companyId,t.supplierId,t.accountId,t.locationId)]);
// One row per schedule and local week, claimed once; terminal results never change.
export const poDraftOccurrences=sqliteTable('po_draft_occurrences',{
 companyId:text('company_id').notNull(),scheduleId:text('schedule_id').notNull(),weekKey:text('week_key').notNull(),scheduleVersion:integer('schedule_version').notNull(),
 dueAt:text('due_at').notNull(),timeZone:text('time_zone').notNull(),state:text('state').notNull(),reason:text('reason'),attempts:integer('attempts').notNull(),
 holder:text('holder').notNull(),leaseUntil:text('lease_until'),nextAttemptAt:text('next_attempt_at'),draftActor:text('draft_actor'),draftInputJson:text('draft_input_json'),
 orderId:text('order_id'),resultJson:text('result_json'),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.scheduleId,t.weekKey]}),index('po_draft_occurrence_order').on(t.companyId,t.orderId)]);
// One weekly check per company at a time.
export const poDraftTickLeases=sqliteTable('po_draft_tick_leases',{
 companyId:text('company_id').notNull().primaryKey(),holder:text('holder').notNull(),leaseUntil:text('lease_until').notNull(),
});

// Owner decisions on over-cap supplier confirmations: one password-confirmed approval, or held-with-a-note entries.
export const poCartConfirmationReviews=sqliteTable('po_cart_confirmation_reviews',{
 companyId:text('company_id').notNull(),id:text('id').notNull(),confirmationId:text('confirmation_id').notNull(),kind:text('kind').notNull(),
 approvedTotalMinor:integer('approved_total_minor'),note:text('note').notNull(),actor:text('actor').notNull(),createdAt:text('created_at').notNull(),
 reauthenticatedAt:text('reauthenticated_at'),operationId:text('operation_id').notNull(),fingerprint:text('fingerprint').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),uniqueIndex('po_cart_confirmation_review_operation').on(t.companyId,t.operationId),
 uniqueIndex('po_cart_confirmation_one_approval').on(t.companyId,t.confirmationId).where(sql`${t.kind}='approved'`),
 foreignKey({columns:[t.companyId,t.confirmationId],foreignColumns:[poCartConfirmations.companyId,poCartConfirmations.id]})]);

// Shared recipe option sets (decision 0009). Each attached recipe is republished
// with ordinary versioned modifiers, so sales never read these tables.
export const recipeOptionSets=sqliteTable('recipe_option_sets',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 revision:integer('revision').notNull(),
 name:text('name').notNull(),
 kind:text('kind').notNull(),
 choicesJson:text('choices_json').notNull(),
 updatedBy:text('updated_by').notNull(),
 updatedAt:text('updated_at').notNull(),
 // Removed sets stay for their revision history but are hidden and cannot be attached.
 archivedBy:text('archived_by'),
 archivedAt:text('archived_at'),
},t=>[primaryKey({columns:[t.companyId,t.id]}),check('recipe_option_set_kind',sql`${t.kind} IN ('one','addons')`)]);

export const recipeOptionSetRevisions=sqliteTable('recipe_option_set_revisions',{
 companyId:text('company_id').notNull(),
 setId:text('set_id').notNull(),
 revision:integer('revision').notNull(),
 operationId:text('operation_id').notNull(),
 name:text('name').notNull(),
 kind:text('kind').notNull(),
 choicesJson:text('choices_json').notNull(),
 createdBy:text('created_by').notNull(),
 createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.setId,t.revision]}),uniqueIndex('recipe_option_set_revision_operation').on(t.companyId,t.operationId),
 foreignKey({columns:[t.companyId,t.setId],foreignColumns:[recipeOptionSets.companyId,recipeOptionSets.id]})]);

export const recipeOptionLinks=sqliteTable('recipe_option_links',{
 companyId:text('company_id').notNull(),
 recipeId:text('recipe_id').notNull(),
 setId:text('set_id').notNull(),
 position:integer('position').notNull(),
 overridesJson:text('overrides_json').notNull(),
 appliedRevision:integer('applied_revision'),
 linkedBy:text('linked_by').notNull(),
 linkedAt:text('linked_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.recipeId,t.setId]}),index('recipe_option_link_set').on(t.companyId,t.setId),
 foreignKey({columns:[t.companyId,t.recipeId],foreignColumns:[recipeLineages.companyId,recipeLineages.id]}),
 foreignKey({columns:[t.companyId,t.setId],foreignColumns:[recipeOptionSets.companyId,recipeOptionSets.id]})]);

// A Clover modifier linked once to an option-set choice (decision 0009 step 4).
// Sales from any Clover item whose recipe carries that set's choice resolve to it.
// One Clover modifier may link to one choice per set, so "Oat milk" can serve
// both a medium and a large milk set.
export const cloverOptionLinks=sqliteTable('clover_option_links',{
 companyId:text('company_id').notNull(),
 environment:text('environment').notNull(),
 merchantId:text('merchant_id').notNull(),
 modifierId:text('modifier_id').notNull(),
 setId:text('set_id').notNull(),
 choiceId:text('choice_id').notNull(),
 modifierName:text('modifier_name').notNull(),
 linkedBy:text('linked_by').notNull(),
 linkedAt:text('linked_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.environment,t.merchantId,t.modifierId,t.setId]}),
 index('clover_option_link_set').on(t.companyId,t.setId),
 foreignKey({columns:[t.companyId,t.setId],foreignColumns:[recipeOptionSets.companyId,recipeOptionSets.id]})]);
// Café-wide display preferences. Changing them never changes stored amounts.
export const companyPreferences=sqliteTable('company_preferences',{
 companyId:text('company_id').primaryKey().references(()=>companies.id),
 measurementSystem:text('measurement_system').notNull(),
 updatedBy:text('updated_by').notNull(),
 updatedAt:text('updated_at').notNull(),
},t=>[check('company_preference_measurement_system',sql`${t.measurementSystem} IN ('us','metric')`)]);

// Photo waste suggestions (decision 0010). One row per request; the photo itself
// is never stored, only a SHA-256 fingerprint so a repeated request is recognised.
export const wasteSuggestions=sqliteTable('waste_suggestions',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 actor:text('actor').notNull(),
 fingerprint:text('fingerprint').notNull(),
 note:text('note').notNull(),
 status:text('status').notNull(),
 provider:text('provider'),
 model:text('model'),
 inputTokens:integer('input_tokens').notNull().default(0),
 outputTokens:integer('output_tokens').notNull().default(0),
 costMicroUsd:integer('cost_micro_usd').notNull().default(0),
 entriesJson:text('entries_json').notNull().default('[]'),
 createdAt:text('created_at').notNull(),
 completedAt:text('completed_at'),
 // What the person did with the suggestion, recorded by the Waste page (W4c).
 outcome:text('outcome'),
 outcomeAt:text('outcome_at'),
},t=>[primaryKey({columns:[t.companyId,t.id]}),index('waste_suggestion_company_created').on(t.companyId,t.createdAt),
 check('waste_suggestion_status',sql`${t.status} IN ('pending','suggested','empty','failed')`),
 check('waste_suggestion_outcome',sql`${t.outcome} IS NULL OR ${t.outcome} IN ('confirmed','edited','discarded')`)]);

// The owner's switch for photo waste suggestions (decision 0010): off until turned on.
export const wastePhotoSettings=sqliteTable('waste_photo_settings',{
 companyId:text('company_id').primaryKey().references(()=>companies.id),
 enabled:integer('enabled').notNull(),
 updatedBy:text('updated_by').notNull(),
 updatedAt:text('updated_at').notNull(),
},t=>[check('waste_photo_settings_enabled',sql`${t.enabled} IN (0,1)`)]);

// R1c (decision 0011): "We just ran out" reports from any company member. A report never
// changes stock; it is kept as evidence that a product ran short.
export const runOutReports=sqliteTable('run_out_reports',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 productId:text('product_id').notNull(),
 reportedBy:text('reported_by').notNull(),
 reporterEmail:text('reporter_email').notNull(),
 note:text('note').notNull(),
 reportedAt:text('reported_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.id]}),index('run_out_report_company_product').on(t.companyId,t.productId,t.reportedAt),
 check('run_out_report_note',sql`length(${t.note}) <= 200`)]);

// One outcome per report, written once: an owner or manager confirms it as a zero count
// (saved in the same batch as that count) or dismisses it.
export const runOutResolutions=sqliteTable('run_out_resolutions',{
 companyId:text('company_id').notNull(),
 reportId:text('report_id').notNull(),
 operationId:text('operation_id').notNull(),
 outcome:text('outcome').notNull(),
 countId:text('count_id'),
 resolvedBy:text('resolved_by').notNull(),
 resolvedAt:text('resolved_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.reportId]}),
 foreignKey({columns:[t.companyId,t.reportId],foreignColumns:[runOutReports.companyId,runOutReports.id]}),
 index('run_out_resolution_operation').on(t.companyId,t.operationId),
 check('run_out_resolution_outcome',sql`${t.outcome} IN ('confirmed','dismissed')`),
 check('run_out_resolution_count',sql`(${t.outcome} = 'confirmed') = (${t.countId} IS NOT NULL)`)]);

// R1e part 2 (decision 0011): how careful suggested levels are. One row per company for the café
// setting (product_id '*') and one per product that overrides it. Owners and managers change them.
export const stockLevelCautions=sqliteTable('stock_level_cautions',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 productId:text('product_id').notNull(),
 caution:text('caution').notNull(),
 updatedBy:text('updated_by').notNull(),
 updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.productId]}),
 check('stock_level_caution_value',sql`${t.caution} IN ('lean','balanced','cautious')`)]);

// A suggestion an owner or manager chose to ignore. It stays hidden only while the suggested
// level is still the one ignored; new numbers show it again.
export const stockLevelIgnores=sqliteTable('stock_level_ignores',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 productId:text('product_id').notNull(),
 levelMinor:text('level_minor').notNull(),
 ignoredBy:text('ignored_by').notNull(),
 ignoredAt:text('ignored_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.productId]}),
 check('stock_level_ignore_level',sql`${t.levelMinor} GLOB '[0-9]*' AND ${t.levelMinor} NOT GLOB '*[^0-9]*'`)]);

// Clover pilot step P2 (decision 0012): a Clover item or option an owner or manager marked
// Not tracked. Its sale lines take nothing from stock; the rest of the sale still does.
// Unmarking deletes the row. Every mark and unmark is kept in clover_not_tracked_changes.
export const cloverNotTracked=sqliteTable('clover_not_tracked',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 environment:text('environment').notNull(),
 merchantId:text('merchant_id').notNull(),
 kind:text('kind').notNull(),
 externalId:text('external_id').notNull(),
 name:text('name'),
 markedBy:text('marked_by').notNull(),
 markedAt:text('marked_at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.environment,t.merchantId,t.kind,t.externalId]}),
 check('clover_not_tracked_kind',sql`${t.kind} IN ('item','option')`)]);

export const cloverNotTrackedChanges=sqliteTable('clover_not_tracked_changes',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 changeId:text('change_id').notNull(),
 environment:text('environment').notNull(),
 merchantId:text('merchant_id').notNull(),
 kind:text('kind').notNull(),
 externalId:text('external_id').notNull(),
 action:text('action').notNull(),
 actor:text('actor').notNull(),
 at:text('at').notNull(),
},t=>[primaryKey({columns:[t.companyId,t.changeId]}),
 index('clover_not_tracked_change_history').on(t.companyId,t.environment,t.merchantId,t.at),
 check('clover_not_tracked_change_kind',sql`${t.kind} IN ('item','option')`),
 check('clover_not_tracked_change_action',sql`${t.action} IN ('mark','unmark')`)]);

// Clover pilot step P4 (decision 0012): Clover access ended without the owner disconnecting,
// because the app was removed in Clover or Clover refused Pantrack's access. Tokens are deleted
// and syncing stops; history and links are kept. Reconnecting or disconnecting clears the row.
export const cloverAccessRemovals=sqliteTable('clover_access_removals',{
 companyId:text('company_id').primaryKey().references(()=>companies.id),
 environment:text('environment').notNull(),
 merchantId:text('merchant_id').notNull(),
 reason:text('reason').notNull(),
 removedAt:text('removed_at').notNull(),
},t=>[check('clover_access_removal_reason',sql`${t.reason} IN ('app_removed','access_refused')`)]);

// Café account step S2a (decision 0013): a café tablet or someone's own phone or laptop,
// signed in to one café. Only a hash of its random token is kept, never a password or a
// provider token. It ends when the owner disconnects it, after long disuse, or when the
// account's password changes (epoch no longer matches auth_users.session_epoch).
export const cafeDevices=sqliteTable('cafe_devices',{
 id:text('id').primaryKey(),
 companyId:text('company_id').notNull().references(()=>companies.id),
 userId:text('user_id').notNull().references(()=>authUsers.id),
 kind:text('kind').notNull(),
 name:text('name').notNull(),
 tokenHash:text('token_hash').notNull(),
 epoch:integer('epoch').notNull(),
 createdAt:integer('created_at').notNull(),
 lastSeenAt:integer('last_seen_at').notNull(),
 disconnectedAt:integer('disconnected_at'),
 disconnectedBy:text('disconnected_by'),
 // S2b: the level a PIN raised this device to, and when it was last used at that level.
 // It falls back to Staff after the idle lock (5 minutes on a tablet, 15 on own device).
 level:text('level').notNull().default('staff'),
 levelActiveAt:integer('level_active_at').notNull().default(0),
 // Wrong-PIN pauses: until when, how many so far, and the attempt after which the
 // current run of wrong tries starts.
 pinPausedUntil:integer('pin_paused_until').notNull().default(0),
 pinPauses:integer('pin_pauses').notNull().default(0),
 pinStreakAfter:integer('pin_streak_after').notNull().default(0),
},t=>[
 uniqueIndex('cafe_device_token').on(t.tokenHash),
 index('cafe_device_company').on(t.companyId,t.disconnectedAt),
 check('cafe_device_kind',sql`${t.kind} IN ('tablet','personal')`),
]);

// Café account step S2b (decision 0013): the shared Manager PIN and the Owner PIN. Only a
// keyed, salted hash is kept; the key comes from a server secret, not the database.
export const cafePins=sqliteTable('cafe_pins',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 level:text('level').notNull(),
 hash:text('hash').notNull(),
 salt:text('salt').notNull(),
 keyVersion:integer('key_version').notNull(),
 updatedAt:integer('updated_at').notNull(),
 updatedBy:text('updated_by').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.level]}),
 check('cafe_pin_level',sql`${t.level} IN ('manager','owner')`),
]);

// Every PIN try, so wrong tries can be limited per device and across the café, even when
// tries arrive at once. A try is "pending" until checked; pending counts as wrong.
export const cafePinAttempts=sqliteTable('cafe_pin_attempts',{
 seq:integer('seq').primaryKey({autoIncrement:true}),
 companyId:text('company_id').notNull().references(()=>companies.id),
 deviceId:text('device_id').notNull().references(()=>cafeDevices.id),
 at:integer('at').notNull(),
 outcome:text('outcome').notNull(),
},t=>[
 index('cafe_pin_attempt_device').on(t.deviceId,t.seq),
 index('cafe_pin_attempt_company').on(t.companyId,t.at),
 check('cafe_pin_attempt_outcome',sql`${t.outcome} IN ('pending','wrong','right')`),
]);

// Café account step S3b (decision 0013): a forgotten Owner PIN is reset only through the
// café's email. Opening the emailed link creates a sign-in; this row lets that sign-in, and
// no other, choose a new Owner PIN once within a short time.
export const cafePinResets=sqliteTable('cafe_pin_resets',{
 sessionHash:text('session_hash').primaryKey(),
 userId:text('user_id').notNull().references(()=>authUsers.id),
 createdAt:integer('created_at').notNull(),
 expiresAt:integer('expires_at').notNull(),
 usedAt:integer('used_at'),
});

// Café account step S4b (decision 0013): staff tap their name for waste, run-outs, delivery
// counts and (S5) counts, with no PIN. A tapped name is a note, not proof. Managers and the
// owner keep the list; the owner can switch names off.
export const cafeStaffNames=sqliteTable('cafe_staff_names',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 id:text('id').notNull(),
 name:text('name').notNull(),
 // Lower-cased, trimmed name: one listed name per spelling.
 nameKey:text('name_key').notNull(),
 createdAt:integer('created_at').notNull(),
 createdBy:text('created_by').notNull(),
 removedAt:integer('removed_at'),
 removedBy:text('removed_by'),
},t=>[
 primaryKey({columns:[t.companyId,t.id]}),
 uniqueIndex('cafe_staff_name_listed').on(t.companyId,t.nameKey).where(sql`removed_at IS NULL`),
]);

export const cafeStaffSettings=sqliteTable('cafe_staff_settings',{
 companyId:text('company_id').primaryKey().references(()=>companies.id),
 namesEnabled:integer('names_enabled').notNull().default(1),
 updatedAt:integer('updated_at').notNull(),
 updatedBy:text('updated_by').notNull(),
});

// Who an entry says made it: the device, the level and any tapped name (copied, so renaming or
// removing a name keeps the record). One row per entry, by the entry's operation id.
export const cafeEntryNames=sqliteTable('cafe_entry_names',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 operationId:text('operation_id').notNull(),
 kind:text('kind').notNull(),
 staffNameId:text('staff_name_id'),
 staffName:text('staff_name'),
 skipped:integer('skipped').notNull().default(0),
 deviceId:text('device_id'),
 level:text('level').notNull(),
 createdAt:integer('created_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.operationId]}),
 index('cafe_entry_name_recent').on(t.companyId,t.createdAt),
 check('cafe_entry_name_kind',sql`${t.kind} IN ('waste','run_out','delivery_count','count')`),
 check('cafe_entry_name_level',sql`${t.level} IN ('staff','manager','owner')`),
]);

// Staff counts saved after "Are you sure?" are flagged on the manager's Home, and any count can
// be undone with a correcting count (decision 0013, step S5b). One row per count reviewed.
export const inventoryCountReviews=sqliteTable('inventory_count_reviews',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 countId:text('count_id').notNull(),
 productId:text('product_id').notNull(),
 flagged:integer('flagged').notNull().default(0),
 status:text('status').notNull(),
 undoCountId:text('undo_count_id'),
 createdAt:text('created_at').notNull(),
 reviewedAt:text('reviewed_at'),
 reviewedBy:text('reviewed_by'),
},t=>[
 primaryKey({columns:[t.companyId,t.countId]}),
 index('inventory_count_review_status').on(t.companyId,t.status),
 foreignKey({columns:[t.companyId,t.countId],foreignColumns:[inventoryReconciliations.companyId,inventoryReconciliations.id]}),
 check('inventory_count_review_status',sql`${t.status} IN ('open','kept','undone')`),
 check('inventory_count_review_undo',sql`(${t.status}='undone')=(${t.undoCountId} IS NOT NULL)`),
 check('inventory_count_review_reviewed',sql`(${t.status}='open')=(${t.reviewedAt} IS NULL)`),
]);

// Selling prices for cost and profit per menu item (costs step C3, owner's choice of 2026-12-07:
// from Clover when the item is linked, otherwise typed). Clover's prices are kept as last seen
// when the menu was loaded; typed prices are one per recipe.
export const cloverItemPrices=sqliteTable('clover_item_prices',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 environment:text('environment').notNull(),
 merchantId:text('merchant_id').notNull(),
 itemId:text('item_id').notNull(),
 priceCents:integer('price_cents'),
 priceType:text('price_type').notNull(),
 seenAt:text('seen_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.environment,t.merchantId,t.itemId]}),
 check('clover_item_price_amount',sql`${t.priceCents} IS NULL OR (${t.priceCents}>=0 AND ${t.priceCents}<=100000000)`),
]);
export const menuItemPrices=sqliteTable('menu_item_prices',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 recipeId:text('recipe_id').notNull(),
 priceCents:integer('price_cents').notNull(),
 updatedAt:text('updated_at').notNull(),
 updatedBy:text('updated_by').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.recipeId]}),
 check('menu_item_price_amount',sql`${t.priceCents}>0 AND ${t.priceCents}<=100000000`),
]);

// Expiry dates (R3b, decision 0016): one date per delivery of a product that keeps for N
// days. Saved in the same batch as the delivery (event `movement:<operation id>`); kept, never
// changed. `source` says whether it was worked out (delivery day + N) or typed from the package.
export const inventoryDeliveryDates=sqliteTable('inventory_delivery_dates',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 eventId:text('event_id').notNull(),
 productId:text('product_id').notNull(),
 useBy:text('use_by').notNull(),
 source:text('source').notNull(),
 keepsForDays:integer('keeps_for_days').notNull(),
 recordedBy:text('recorded_by').notNull(),
 recordedAt:text('recorded_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.eventId]}),
 index('inventory_delivery_dates_product').on(t.companyId,t.productId,t.useBy),
 check('inventory_delivery_date_source',sql`${t.source} IN ('calculated','printed')`),
 check('inventory_delivery_date_day',sql`${t.useBy} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
 check('inventory_delivery_date_keeps',sql`${t.keepsForDays} BETWEEN 1 AND 730`),
]);
// R3c (decision 0016): a dated delivery recorded as waste from its expiry reminder. What's left
// of it is then nothing, whatever the estimate said; kept as recorded.
export const inventoryDeliveryClearances=sqliteTable('inventory_delivery_clearances',{
 companyId:text('company_id').notNull().references(()=>companies.id),
 eventId:text('event_id').notNull(),
 productId:text('product_id').notNull(),
 wasteEventId:text('waste_event_id').notNull(),
 recordedBy:text('recorded_by').notNull(),
 recordedAt:text('recorded_at').notNull(),
},t=>[
 primaryKey({columns:[t.companyId,t.eventId]}),
 uniqueIndex('inventory_delivery_clearances_waste').on(t.companyId,t.wasteEventId),
]);

// R2c owner consent and one stock-summary receipt per café calendar date.
export const stockSummarySettings = sqliteTable('stock_summary_settings', {
  companyId: text('company_id').primaryKey().notNull().references(() => companies.id),
  version: integer('version').notNull(),
  enabled: integer('enabled').notNull(),
  invalidated: integer('invalidated').notNull().default(0),
  ownerId: text('owner_id'),
  email: text('email'),
  actor: text('actor').notNull(),
  changedAt: integer('changed_at').notNull(),
}, t => [index('stock_summary_enabled').on(t.enabled, t.invalidated)]);

export const stockSummaryReceipts = sqliteTable('stock_summary_receipts', {
  companyId: text('company_id').notNull().references(() => companies.id),
  localDate: text('local_date').notNull(),
  id: text('id').notNull(),
  settingsVersion: integer('settings_version').notNull(),
  zoneVersion: integer('zone_version').notNull(),
  checkedAt: integer('checked_at').notNull(),
  cutoffAt: integer('cutoff_at').notNull(),
  completedAt: integer('completed_at'),
  outcome: text('outcome').notNull(),
  reason: text('reason'),
  claimId: text('claim_id'),
  claimUntil: integer('claim_until').notNull().default(0),
  attempts: integer('attempts').notNull().default(0),
  uncertain: integer('uncertain').notNull().default(0),
  firstAttemptAt: integer('first_attempt_at'),
  lastAttemptAt: integer('last_attempt_at'),
  lastTick: integer('last_tick'),
  payload: text('payload'),
  messageId: text('message_id'),
}, t => [
  primaryKey({columns: [t.companyId, t.localDate]}),
  uniqueIndex('stock_summary_receipt_id').on(t.id),
  index('stock_summary_pending').on(t.outcome, t.claimUntil),
]);

// R4b (decision 0017): supplier invoices added by any level, with their page files kept in
// private storage. Kept until 7 years after the delivery day; removing one added by mistake is
// recorded (who, when) and only while it is unconfirmed. Confirming arrives in R4c.
export const supplierInvoices = sqliteTable('supplier_invoices', {
  companyId: text('company_id').notNull().references(() => companies.id),
  id: text('id').notNull(),
  supplierName: text('supplier_name').notNull(),
  deliveredOn: text('delivered_on').notNull(),
  keepUntil: text('keep_until').notNull(),
  fileKind: text('file_kind').notNull(),
  pageCount: integer('page_count').notNull(),
  fingerprint: text('fingerprint').notNull(),
  status: text('status').notNull().default('unconfirmed'),
  addedBy: text('added_by').notNull(),
  addedLevel: text('added_level').notNull(),
  deviceId: text('device_id'),
  addedAt: text('added_at').notNull(),
  removedBy: text('removed_by'),
  removedAt: text('removed_at'),
  filesRemovedAt: text('files_removed_at'),
}, t => [
  primaryKey({columns: [t.companyId, t.id]}),
  index('supplier_invoices_recent').on(t.companyId, t.status, t.deliveredOn, t.addedAt),
  // R4f: the scheduled job finds invoices past their date, and files a removal left behind.
  index('supplier_invoices_keep_until').on(t.keepUntil),
  index('supplier_invoices_files_left').on(t.status, t.filesRemovedAt),
  check('supplier_invoice_kind', sql`${t.fileKind} IN ('photos','pdf')`),
  check('supplier_invoice_pages', sql`${t.pageCount} BETWEEN 1 AND 8`),
  check('supplier_invoice_status', sql`${t.status} IN ('unconfirmed','confirmed','removed')`),
  check('supplier_invoice_level', sql`${t.addedLevel} IN ('staff','manager','owner')`),
]);

export const supplierInvoiceFiles = sqliteTable('supplier_invoice_files', {
  companyId: text('company_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  page: integer('page').notNull(),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  objectKey: text('object_key').notNull(),
}, t => [
  primaryKey({columns: [t.companyId, t.invoiceId, t.page]}),
  foreignKey({columns: [t.companyId, t.invoiceId], foreignColumns: [supplierInvoices.companyId, supplierInvoices.id]}),
  uniqueIndex('supplier_invoice_file_key').on(t.objectKey),
  check('supplier_invoice_file_type', sql`${t.mediaType} IN ('image/jpeg','application/pdf')`),
  check('supplier_invoice_file_page', sql`${t.page} BETWEEN 1 AND 8`),
  check('supplier_invoice_file_size', sql`${t.byteSize} > 0`),
]);

// R4c (decision 0017): an invoice's lines as a manager or the owner saved them (each save is a
// new version, all kept); readings, which only propose lines and never save them; and the
// confirmation. Migration 0067's triggers keep each as written.
export const supplierInvoiceLineVersions = sqliteTable('supplier_invoice_line_versions', {
  companyId: text('company_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  version: integer('version').notNull(),
  operationId: text('operation_id').notNull(),
  dataJson: text('data_json').notNull(),
  source: text('source').notNull(),
  readingId: text('reading_id'),
  savedBy: text('saved_by').notNull(),
  savedLevel: text('saved_level').notNull(),
  savedAt: text('saved_at').notNull(),
}, t => [
  primaryKey({columns: [t.companyId, t.invoiceId, t.version]}),
  foreignKey({columns: [t.companyId, t.invoiceId], foreignColumns: [supplierInvoices.companyId, supplierInvoices.id]}),
  uniqueIndex('supplier_invoice_line_operation').on(t.companyId, t.operationId),
  check('supplier_invoice_line_json', sql`json_valid(${t.dataJson})`),
  check('supplier_invoice_line_source', sql`${t.source} IN ('typed','reader')`),
  check('supplier_invoice_line_version', sql`${t.version} >= 1`),
  check('supplier_invoice_line_level', sql`${t.savedLevel} IN ('manager','owner')`),
]);

export const supplierInvoiceReadings = sqliteTable('supplier_invoice_readings', {
  companyId: text('company_id').notNull(),
  id: text('id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  reader: text('reader').notNull(),
  requestedBy: text('requested_by').notNull(),
  requestedAt: text('requested_at').notNull(),
  outcome: text('outcome').notNull(),
  resultJson: text('result_json'),
}, t => [
  primaryKey({columns: [t.companyId, t.id]}),
  foreignKey({columns: [t.companyId, t.invoiceId], foreignColumns: [supplierInvoices.companyId, supplierInvoices.id]}),
  index('supplier_invoice_readings_invoice').on(t.companyId, t.invoiceId, t.requestedAt),
  check('supplier_invoice_reading_outcome', sql`${t.outcome} IN ('read','failed')`),
  check('supplier_invoice_reading_result', sql`(${t.outcome}='read' AND ${t.resultJson} IS NOT NULL AND json_valid(${t.resultJson})) OR (${t.outcome}='failed' AND ${t.resultJson} IS NULL)`),
]);

export const supplierInvoiceConfirmations = sqliteTable('supplier_invoice_confirmations', {
  companyId: text('company_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  lineVersion: integer('line_version').notNull(),
  operationId: text('operation_id').notNull(),
  addsUp: integer('adds_up').notNull(),
  confirmedBy: text('confirmed_by').notNull(),
  confirmedLevel: text('confirmed_level').notNull(),
  confirmedAt: text('confirmed_at').notNull(),
  // R4d: products billed for more than arrived that day when confirmed; null before R4d.
  billedMore: integer('billed_more'),
}, t => [
  primaryKey({columns: [t.companyId, t.invoiceId]}),
  foreignKey({columns: [t.companyId, t.invoiceId, t.lineVersion], foreignColumns: [supplierInvoiceLineVersions.companyId, supplierInvoiceLineVersions.invoiceId, supplierInvoiceLineVersions.version]}),
  check('supplier_invoice_confirm_adds_up', sql`${t.addsUp} IN (0,1)`),
  check('supplier_invoice_confirm_level', sql`${t.confirmedLevel} IN ('manager','owner')`),
]);

// R4d (decision 0017): each price a confirmed invoice changed, kept as written. Written in the
// confirm's own batch, before the product's price, and only while it still has the price shown.
export const supplierInvoicePriceChanges = sqliteTable('supplier_invoice_price_changes', {
  companyId: text('company_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  productId: text('product_id').notNull(),
  operationId: text('operation_id').notNull(),
  priceBefore: integer('price_before'),
  priceAfter: integer('price_after').notNull(),
  changedBy: text('changed_by').notNull(),
  changedLevel: text('changed_level').notNull(),
  changedAt: text('changed_at').notNull(),
}, t => [
  primaryKey({columns: [t.companyId, t.invoiceId, t.productId]}),
  foreignKey({columns: [t.companyId, t.invoiceId], foreignColumns: [supplierInvoiceConfirmations.companyId, supplierInvoiceConfirmations.invoiceId]}),
  foreignKey({columns: [t.companyId, t.productId], foreignColumns: [products.owner, products.id]}),
  index('supplier_invoice_price_changes_product').on(t.companyId, t.productId, t.changedAt),
  check('supplier_invoice_price_after', sql`${t.priceAfter} BETWEEN 1 AND 10000000`),
  check('supplier_invoice_price_before', sql`${t.priceBefore} IS NULL OR ${t.priceBefore} BETWEEN 0 AND 10000000`),
  check('supplier_invoice_price_differs', sql`${t.priceBefore} IS NULL OR ${t.priceBefore} <> ${t.priceAfter}`),
  check('supplier_invoice_price_level', sql`${t.changedLevel} IN ('manager','owner')`),
]);

// R4e (decision 0017, 5): each reading's claim on the café's $10 a month. Claimed with a reserve
// before the reader runs (only while the month has room), then settled once with what it cost.
export const supplierInvoiceReadingClaims = sqliteTable('supplier_invoice_reading_claims', {
  companyId: text('company_id').notNull(),
  readingId: text('reading_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  reader: text('reader').notNull(),
  claimedBy: text('claimed_by').notNull(),
  claimedAt: text('claimed_at').notNull(),
  status: text('status').notNull(),
  provider: text('provider'),
  model: text('model'),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  costMicroUsd: integer('cost_micro_usd').notNull(),
  settledAt: text('settled_at'),
}, t => [
  primaryKey({columns: [t.companyId, t.readingId]}),
  foreignKey({columns: [t.companyId, t.invoiceId], foreignColumns: [supplierInvoices.companyId, supplierInvoices.id]}),
  index('supplier_invoice_reading_claims_month').on(t.companyId, t.claimedAt),
  check('supplier_invoice_claim_status', sql`${t.status} IN ('pending','read','failed')`),
  check('supplier_invoice_claim_cost', sql`${t.costMicroUsd} >= 0`),
  check('supplier_invoice_claim_settled', sql`(${t.status} = 'pending') = (${t.settledAt} IS NULL)`),
]);

/**
 * R4f (decision 0017, 4): the record that an invoice was removed after its seven years. Only ids
 * and dates: the invoice, its files, lines, readings and confirmation are gone; product costs it
 * changed stay with the products.
 */
export const supplierInvoiceRemovals = sqliteTable('supplier_invoice_removals', {
  companyId: text('company_id').notNull().references(() => companies.id),
  invoiceId: text('invoice_id').notNull(),
  deliveredOn: text('delivered_on').notNull(),
  keepUntil: text('keep_until').notNull(),
  removedAt: text('removed_at').notNull(),
}, t => [
  primaryKey({columns: [t.companyId, t.invoiceId]}),
]);
