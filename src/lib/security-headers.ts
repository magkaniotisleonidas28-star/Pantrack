/**
 * Browser protections for every response the Worker sends. Files served straight
 * from Cloudflare's asset store never reach the Worker: public/_headers covers them.
 */

type PolicyOptions = Readonly<{
  nonce: string;
  /** The Vite dev server adds its own inline scripts and a live-reload socket. */
  development?: boolean;
}>;

/** Only Pantrack's own scripts may run: inline ones must carry this request's nonce. */
export function contentSecurityPolicy({ nonce, development = false }: PolicyOptions) {
  return [
    "default-src 'self'",
    development
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : `script-src 'self' 'nonce-${nonce}'`,
    // Menus, dialogs and charts set their position with inline styles.
    "style-src 'self' 'unsafe-inline'",
    // A photo being checked for waste is previewed from a blob.
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    development ? "connect-src 'self' ws:" : "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const ALWAYS: ReadonlyArray<readonly [string, string]> = [
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'no-referrer'],
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Cross-Origin-Resource-Policy', 'same-origin'],
  // Choosing or taking a waste photo uses a file picker, which needs no permission.
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'],
];

/** The nonce in this request's policy, for a script a page adds itself. */
export function policyNonce(policy: string | null): string | undefined {
  return /script-src [^;]*'nonce-([A-Za-z0-9+/=]+)'/.exec(policy ?? '')?.[1];
}

function requestNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

/** Passes the request on with a fresh nonce, then adds the protections to the response. */
export async function withSecurityHeaders(
  request: Request,
  respond: (request: Request) => Response | Promise<Response>,
  { development = false }: { development?: boolean } = {},
): Promise<Response> {
  const policy = contentSecurityPolicy({ nonce: requestNonce(), development });
  // vinext puts the nonce from this request header on its inline scripts. It
  // replaces anything a caller sent under these names.
  const forwarded = new Request(request);
  forwarded.headers.delete('Content-Security-Policy-Report-Only');
  forwarded.headers.set('Content-Security-Policy', policy);
  const response = await respond(forwarded);
  // An upgraded socket can't be rebuilt, and no page is served over one.
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', policy);
  for (const [name, value] of ALWAYS) if (!headers.has(name)) headers.set(name, value);
  if (new URL(request.url).protocol === 'https:')
    headers.set('Strict-Transport-Security', 'max-age=31536000');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
