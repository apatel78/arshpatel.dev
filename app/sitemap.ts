import type { MetadataRoute } from "next"
import { featuredProjects, profile } from "@/lib/content"

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/play", "/skills", "/projects", ...featuredProjects.map(({ slug }) => `/projects/${slug}`)]
  return paths.map((path) => ({ url: `${profile.siteUrl}${path}` }))
}
