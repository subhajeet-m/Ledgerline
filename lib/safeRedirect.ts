// Turns a path from the query string into a URL that is certain to stay on this site.
// Checking the text isn't enough: browsers read "/\evil.com" as "//evil.com", which is another site.
// So this parses it the way a browser does, then compares where it really leads.
export function safeRedirect(path: string | null, requestUrl: string, fallback = "/dashboard"): URL{
    const home = new URL(fallback, requestUrl);
    if(!path?.startsWith("/") || !URL.canParse(path, requestUrl))
        return home;

    const target = new URL(path, requestUrl);
    return target.origin===home.origin? target: home;
}
