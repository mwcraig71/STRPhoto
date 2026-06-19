/**
 * Microsoft MSAL authentication helpers.
 *
 * Signs the user in via a popup and acquires a Graph API access token
 * scoped to OneDrive (Files.ReadWrite). Configured via VITE_MS_CLIENT_ID.
 *
 * If VITE_MS_CLIENT_ID is not set, MS_AUTH_ENABLED is false and every
 * call to sign-in/get-token will throw — guard with MS_AUTH_ENABLED first.
 */
import {
  PublicClientApplication,
  type AccountInfo,
} from "@azure/msal-browser";

const CLIENT_ID = import.meta.env.VITE_MS_CLIENT_ID as string | undefined;

/** True when an Azure App Registration client ID has been configured. */
export const MS_AUTH_ENABLED = Boolean(CLIENT_ID);

/** OneDrive read/write + basic profile. */
const SCOPES = ["Files.ReadWrite", "User.Read"];

let _pcaPromise: Promise<PublicClientApplication> | null = null;

async function getPca(): Promise<PublicClientApplication> {
  if (!CLIENT_ID) throw new Error("VITE_MS_CLIENT_ID is not configured");
  if (_pcaPromise) return _pcaPromise;
  _pcaPromise = (async () => {
    const pca = new PublicClientApplication({
      auth: {
        clientId: CLIENT_ID,
        // "common" = accepts both personal Microsoft accounts and
        // work / school (Azure AD) accounts.
        authority: "https://login.microsoftonline.com/common",
        redirectUri: window.location.origin,
      },
      cache: {
        // localStorage survives page refresh; sessionStorage does not.
        cacheLocation: "localStorage",
        storeAuthStateInCookie: false,
      },
    });
    await pca.initialize();
    return pca;
  })();
  return _pcaPromise;
}

/**
 * Pre-warm MSAL and restore any cached account from a previous session.
 * Call once on app mount; returns the cached account or null.
 */
export async function initMsAuth(): Promise<AccountInfo | null> {
  if (!CLIENT_ID) return null;
  try {
    const pca = await getPca();
    const accounts = pca.getAllAccounts();
    return accounts[0] ?? null;
  } catch {
    return null;
  }
}

/** Open the Microsoft sign-in popup and return the signed-in account. */
export async function msSignIn(): Promise<AccountInfo> {
  const pca = await getPca();
  const result = await pca.loginPopup({ scopes: SCOPES });
  return result.account;
}

/** Sign the user out via a popup. */
export async function msSignOut(account: AccountInfo): Promise<void> {
  const pca = await getPca();
  await pca.logoutPopup({ account });
}

/**
 * Acquire an access token for the Graph API.
 * Tries silent acquisition first; falls back to a popup if the token
 * has expired or is not in the cache.
 */
export async function msGetToken(account: AccountInfo): Promise<string> {
  const pca = await getPca();
  try {
    const r = await pca.acquireTokenSilent({ scopes: SCOPES, account });
    return r.accessToken;
  } catch {
    const r = await pca.acquireTokenPopup({ scopes: SCOPES, account });
    return r.accessToken;
  }
}
