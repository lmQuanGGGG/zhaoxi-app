import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ZhaoXi 赵喜",
    short_name: "ZhaoXi",
    description: "ZhaoXi life services in Da Nang",
    start_url: "/",
    display: "standalone",
    background_color: "#F6F4EF",
    theme_color: "#2E7D63",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
