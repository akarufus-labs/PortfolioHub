/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  // The dev server is reached through the Sprite proxy (e.g. portfoliohub-dev-xxxx.sprites.app).
  // Next.js blocks cross-origin access to dev resources (HMR websocket, chunks, source maps)
  // unless the origin is allowed here. Only affects `next dev`.
  allowedDevOrigins: ["*.sprites.app"],
}

export default nextConfig
