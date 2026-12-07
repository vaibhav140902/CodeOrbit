import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/roast", "/practice", "/pricing", "/recruiters", "/api/v2-card"],
      disallow: ["/api/", "/admin/", "/account", "/readiness", "/u/", "/campus-drive/"],
    },
  };
}
