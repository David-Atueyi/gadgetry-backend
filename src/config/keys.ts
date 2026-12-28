export default {
  // Server
  port: process.env.PORT as string,
  publicUrl: process.env.PUBLIC_URL as string | undefined,

  // Database
  databaseUrl: process.env.DATABASE_URL as string | undefined,
  dbSync: process.env.DB_SYNC === 'true',

  // Auth
  jwtSecret: process.env.JWT_SECRET as string,
  googleClientIds: process.env.GOOGLE_CLIENT_IDS?.split(',') as string[],
  adminEmails: process.env.ADMIN_EMAILS?.split(',') as string[],

  // Sellers
  sellerAutoApprove: process.env.SELLER_AUTO_APPROVE === 'true',

  // NestJS Observe
  appKey: process.env.OBSERVE_APP_KEY as string,
  appSecret: process.env.OBSERVE_APP_SECRET as string,

  // Swagger / OpenAPI
  swaggerEnabled: process.env.SWAGGER_ENABLED !== 'false',
  swaggerUser: process.env.SWAGGER_USER as string | undefined,
  swaggerPassword: process.env.SWAGGER_PASSWORD as string | undefined,

  // Web push
  vapidSubject: process.env.VAPID_SUBJECT as string | undefined,
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY as string | undefined,
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY as string | undefined,

  // Payments - Bachs
  bachsApiBaseUrl: process.env.BACHS_API_BASE_URL as string | undefined,
  bachsSecretKey: process.env.BACHS_SECRET_KEY as string | undefined,
  bachsWebhookSecret: process.env.BACHS_WEBHOOK_SECRET as string | undefined,
  // During secret rotation, list old + new secrets comma-separated (all accepted for 24h).
  bachsWebhookSecrets: process.env.BACHS_WEBHOOK_SECRETS?.split(',').map((s) => s.trim()).filter(Boolean),

  // Delivery - ShipBubble
  shipbubbleApiBaseUrl: process.env.SHIPBUBBLE_API_BASE_URL as string | undefined,
  shipbubbleApiKey: process.env.SHIPBUBBLE_API_KEY as string | undefined,

  // Payout safety gate (default false). No payout is marked paid without confirmed provider transfer.
  payoutsEnabled: process.env.PAYOUTS_ENABLED === 'true',

  // Marketplace / escrow rules
  platformCommissionPercent: Number(
    process.env.PLATFORM_COMMISSION_PERCENT ?? 0,
  ),
  priceThresholdKobo: Number(process.env.PRICE_THRESHOLD_KOBO ?? 1500000), // 15,000 NGN
  returnWindowDays: Number(process.env.RETURN_WINDOW_DAYS ?? 7),
  payoutFeeKobo: Number(process.env.PAYOUT_FEE_KOBO ?? 5000), // 50 NGN
  minPayoutKobo: Number(process.env.MIN_PAYOUT_KOBO ?? 100000), // 1,000 NGN
  absorbFeeOnChangedMind: process.env.ABSORB_FEE_ON_CHANGED_MIND === 'true',
  timezone: process.env.APP_TIMEZONE || 'Africa/Lagos',
  orderExpiryMinutes: Number(process.env.ORDER_EXPIRY_MINUTES ?? 30),
  lowValueReturnThresholdKobo: Number(
    process.env.LOW_VALUE_RETURN_THRESHOLD_KOBO ?? 300000,
  ), // 3,000 NGN
  insuranceThresholdKobo: Number(
    process.env.INSURANCE_THRESHOLD_KOBO ?? 5000000,
  ), // 50,000 NGN
  lowStockThreshold: Number(process.env.LOW_STOCK_THRESHOLD ?? 3),
  returnReminderHours: Number(process.env.RETURN_REMINDER_HOURS ?? 48),
  sellerDecisionDefaultHours: Number(process.env.SELLER_DECISION_DEFAULT_HOURS ?? 24),
  staleTrackingHours: Number(process.env.STALE_TRACKING_HOURS ?? 12),
  shipmentCreationMaxAttempts: Number(process.env.SHIPMENT_CREATION_MAX_ATTEMPTS ?? 3),
  shipmentCreationBackoffMs: Number(process.env.SHIPMENT_CREATION_BACKOFF_MS ?? 30000),
  // Package category is required by ShipBubble rates. Do not auto-select an "electronics" category;
  // configure the correct category ID per deployment/catalog after confirming in ShipBubble.
  shipbubbleCategoryId: process.env.SHIPBUBBLE_CATEGORY_ID
    ? Number(process.env.SHIPBUBBLE_CATEGORY_ID)
    : undefined,
  // Legacy fallbacks ONLY for missing historical product/order snapshot data. New products must provide
  // shipping dimensions/weight; these are not used for normal product-created orders.
  shipbubbleDefaultWeightKg: process.env.SHIPBUBBLE_DEFAULT_WEIGHT_KG
    ? Number(process.env.SHIPBUBBLE_DEFAULT_WEIGHT_KG)
    : undefined,
  shipbubbleDefaultLengthCm: process.env.SHIPBUBBLE_DEFAULT_LENGTH_CM
    ? Number(process.env.SHIPBUBBLE_DEFAULT_LENGTH_CM)
    : undefined,
  shipbubbleDefaultWidthCm: process.env.SHIPBUBBLE_DEFAULT_WIDTH_CM
    ? Number(process.env.SHIPBUBBLE_DEFAULT_WIDTH_CM)
    : undefined,
  shipbubbleDefaultHeightCm: process.env.SHIPBUBBLE_DEFAULT_HEIGHT_CM
    ? Number(process.env.SHIPBUBBLE_DEFAULT_HEIGHT_CM)
    : undefined,
  frontendSuccessUrl: process.env.FRONTEND_SUCCESS_URL as string | undefined,
  frontendCancelUrl: process.env.FRONTEND_CANCEL_URL as string | undefined,
};
