import path from "node:path";
import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV !== "production";
const isPreview = process.env.VERCEL_ENV === "preview";
const previewOrigin = isPreview || isDevelopment ? " https://vercel.live" : "";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src https://challenges.cloudflare.com 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://apis.google.com/ https://checkout.razorpay.com https://cdn.razorpay.com https://*.razorpay.com https://razorpay.com${previewOrigin}${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://*.razorpay.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' https://fonts.gstatic.com data: https://*.razorpay.com",
  `connect-src https://challenges.cloudflare.com 'self' blob: data: https://cdn.jsdelivr.net https://pypi.org https://files.pythonhosted.org https://cdnjs.cloudflare.com https://asia-south2-leetcode-clone-3ac0a.cloudfunctions.net https://*.supabase.co https://generativelanguage.googleapis.com https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://api.razorpay.com https://lumberjack.razorpay.com https://*.razorpay.com https://razorpay.com${previewOrigin}${isDevelopment ? " ws://localhost:* http://localhost:* http://127.0.0.1:*" : ""}`,
  `frame-src https://challenges.cloudflare.com 'self' https://*.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://checkout.razorpay.com https://api.razorpay.com https://*.razorpay.com https://razorpay.com https://accounts.google.com${previewOrigin}`,
  "worker-src 'self' blob: 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "child-src 'self' blob: https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://*.razorpay.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.razorpay.com",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  eslint: {
    ignoreDuringBuilds: true,
  },
  outputFileTracingRoot: path.join(__dirname, "../../"),
  transpilePackages: ["@codeorbit/ui", "@codeorbit/schema"],
  serverExternalPackages: ["pdf-parse", "mammoth", "pdf-lib", "@react-pdf/renderer", "docx"],
  async redirects() {
    return [
      { source: "/dashboard", destination: "/readiness", permanent: false },
      { source: "/activity", destination: "/readiness", permanent: false },
      { source: "/readiness-score", destination: "/readiness", permanent: false },
      { source: "/gauntlet", destination: "/practice", permanent: false },
      { source: "/tracks", destination: "/practice", permanent: false },
      { source: "/problems", destination: "/practice", permanent: false },
      { source: "/prep", destination: "/practice", permanent: false },
      { source: "/recruiter-beta", destination: "/recruiters", permanent: false },
      { source: "/for-recruiters", destination: "/recruiters", permanent: false },
      { source: "/campus-beta", destination: "/campus-drive", permanent: false },
      { source: "/for-campuses", destination: "/campus-drive", permanent: false },
      { source: "/resume", destination: "/roast", permanent: false },
      { source: "/resume-roaster", destination: "/roast", permanent: false },
      { source: "/signup", destination: "/login", permanent: false },
      { source: "/proof/:handle", destination: "/u/:handle", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
