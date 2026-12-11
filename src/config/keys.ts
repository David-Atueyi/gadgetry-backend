export default {
  appKey: process.env.OBSERVE_APP_KEY as string,
  appSecret: process.env.OBSERVE_APP_SECRET as string,
  port: process.env.PORT as string,
  adminEmails: process.env.ADMIN_EMAILS?.split(',') as string[],
  googleClientIds: process.env.GOOGLE_CLIENT_IDS?.split(',') as string[],
  jwtSecret: process.env.JWT_SECRET as string,
};