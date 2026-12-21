import "dotenv/config";
import supertokens from "supertokens-node";
import EmailPassword from "supertokens-node/recipe/emailpassword";
import Session from "supertokens-node/recipe/session";
import UserRoles from "supertokens-node/recipe/userroles";
import { countCoreCall } from "./coreCounter.js";

export const env = {
  coreUri: process.env.CORE_URI ?? "http://localhost:3567",
  apiPort: Number(process.env.API_PORT ?? 3001),
  apiDomain: process.env.API_DOMAIN ?? "http://localhost:3001",
  websiteDomain: process.env.WEBSITE_DOMAIN ?? "http://localhost:3000",
  adminEmail: process.env.ADMIN_EMAIL ?? "admin@example.test",
  teammateEmail: process.env.TEAMMATE_EMAIL ?? "teammate@example.test",
  seedPassword: process.env.SEED_PASSWORD ?? "LocalTest-Passw0rd",
};

export const TENANT = "public";
export const ADMIN_ROLE = "admin";
export const DELETE_PERMISSION = "project:delete";

let initialised = false;

export function initSuperTokens() {
  if (initialised) return;
  supertokens.init({
    framework: "express",
    supertokens: {
      connectionURI: env.coreUri,
      networkInterceptor: countCoreCall,
    },
    appInfo: {
      appName: "role-changes-demo",
      apiDomain: env.apiDomain,
      websiteDomain: env.websiteDomain,
      apiBasePath: "/auth",
    },
    recipeList: [
      EmailPassword.init(),
      // Header-based tokens keep the test scripts simple: no cookie jar needed.
      Session.init({ getTokenTransferMethod: () => "header" }),
      // Defaults: roles and permissions are copied into the access token at sign-in.
      UserRoles.init(),
    ],
  });
  initialised = true;
}
