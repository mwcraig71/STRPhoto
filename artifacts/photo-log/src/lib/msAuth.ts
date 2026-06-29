/**
 * Microsoft MSAL authentication helpers.
 *
 * Desktop: signs the user in via a popup (faster UX, no page navigation).
 * iOS/iPadOS Safari: uses the redirect flow because Safari blocks popups.
 *   The page navigates to Microsoft login and back; the auth result is
 *   captured by handleRedirectPromise() inside initMsAuth() on reload.
 *
 * Configured via VITE_MS_CLIENT_ID. If that var is absent, MS_AUTH_ENABLED
 * is false and every call will throw — guard with MS_AUTH_ENABLED first.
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
        postLogoutRedirectUri: window.location.origin,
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
 * iOS / iPadOS Safari blocks popups, forcing the auth code to land on the
 * main window instead. Detect this so we can use the redirect flow there.
 */
function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  // Classic iPhone/iPod/iPad UA, plus iPadOS 13+ which reports as MacIntel
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/**
 * Pre-warm MSAL and restore any cached account from a previous session.
 * MUST be called once on app mount — it also processes any pending OAuth
 * redirect response (the `#code=...` fragment Microsoft returns after a
 * redirect-flow sign-in on iOS).
 */
export async function initMsAuth(): Promise<AccountInfo | null> {
  if (!CLIENT_ID) return null;
  try {
    const pca = await getPca();
    // handleRedirectPromise() MUST be called on every page load.
    // On iOS, this consumes the #code fragment Microsoft redirected back
    // with and exchanges it for tokens. On desktop it's a no-op.
    const redirectResult = await pca.handleRedirectPromise();
    if (redirectResult?.account) return redirectResult.account;
    const accounts = pca.getAllAccounts();
    return accounts[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Open the Microsoft sign-in flow and return the signed-in account.
 *
 * Desktop: opens a popup — awaitable, returns the account directly.
 * iOS: navigates the page to Microsoft login (redirect flow). This function
 *   never resolves on iOS; the account is returned by the next initMsAuth()
 *   call after the page reloads.
 */
export async function msSignIn(): Promise<AccountInfo> {
  const pca = await getPca();
  if (isIosSafari()) {
    // Navigate away to Microsoft login; account captured via
    // handleRedirectPromise() in initMsAuth() on the next page load.
    await pca.loginRedirect({ scopes: SCOPES });
    // loginRedirect() navigates away — this line is never reached.
    return new Promise<AccountInfo>(() => {});
  }
  const result = await pca.loginPopup({ scopes: SCOPES, prompt: "login" });
  return result.account;
}

/** Sign the user out. Uses redirect on iOS, popup on desktop. */
export async function msSignOut(account: AccountInfo): Promise<void> {
  const pca = await getPca();
  if (isIosSafari()) {
    await pca.logoutRedirect({ account });
    return;
  }
  await pca.logoutPopup({ account });
}

/**
 * Acquire an access token for the Graph API.
 * Tries silent acquisition first; falls back to popup (desktop) or redirect
 * (iOS) if the token has expired or is not in the cache.
 */
export async function msGetToken(account: AccountInfo): Promise<string> {
  const pca = await getPca();
  try {
    const r = await pca.acquireTokenSilent({ scopes: SCOPES, account });
    return r.accessToken;
  } catch {
    if (isIosSafari()) {
      await pca.acquireTokenRedirect({ scopes: SCOPES, account });
      return new Promise<string>(() => {}); // never resolves, page navigates
    }
    const r = await pca.acquireTokenPopup({ scopes: SCOPES, account });
    return r.accessToken;
  }
}
