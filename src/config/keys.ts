export default {
  appKey: process.env.OBSERVE_APP_KEY as string,
  appSecret: process.env.OBSERVE_APP_SECRET as string,
  dbHost: process.env.DB_HOST as string,
  dbPort: process.env.DB_PORT as string,
  dbUsername: process.env.DB_USERNAME as string,
  dbPassword: process.env.DB_PASSWORD as string,
  dbName: process.env.DB_NAME as string,
  port: process.env.PORT as string,
  adminEmails: process.env.ADMIN_EMAILS?.split(',') as string[],
  googleClientIds: process.env.GOOGLE_CLIENT_IDS?.split(',') as string[],
};