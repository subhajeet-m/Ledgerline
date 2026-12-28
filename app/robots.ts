import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: "*",
            allow: ["/", "/signin", "/signup", "/terms", "/privacy"],
            disallow: ["/dashboard", "/transfer", "/transactions", "/settings", "/api"],
        },
        sitemap: `${SITE_URL}/sitemap.xml`,
    };
}
