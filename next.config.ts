import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Testing only: lets phones on the same Wi-Fi open the laptop's dev server
  // (the QR code points at the laptop's Wi-Fi address). Ignored in production.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
};

export default nextConfig;
