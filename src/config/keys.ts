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
};
