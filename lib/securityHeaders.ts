// Sent with every response. They tell the browser what a page may load and who may embed it.
export function securityHeaders(isDev: boolean){
    const csp = {
        "default-src": ["'self'"],
        // Next.js puts small inline scripts in each page. Dropping 'unsafe-inline' needs a nonce, which
        // would stop the public pages from being prebuilt. React needs eval in development only, and
        // Vercel Analytics loads from its own site there; in production it comes from /_vercel on this one.
        "script-src": ["'self'", "'unsafe-inline'", ...(isDev? ["'unsafe-eval'", "https://va.vercel-scripts.com"]: [])],
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "data:", "blob:"],
        "font-src": ["'self'"],
        // ws: is for hot reload
        "connect-src": ["'self'", ...(isDev? ["ws:"]: [])],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
    };

    return [
        {key: "Content-Security-Policy", value: Object.entries(csp).map(([name, sources])=> `${name} ${sources.join(" ")}`).join("; ")},
        {key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains"},
        {key: "Referrer-Policy", value: "strict-origin-when-cross-origin"},
        {key: "X-Content-Type-Options", value: "nosniff"},
        // For old browsers that don't know frame-ancestors
        {key: "X-Frame-Options", value: "DENY"},
    ];
}
