import type { MetadataRoute } from "next";

const site = "https://www.rushhourkidstransportation.com";
const pages = ["", "/services", "/our-app", "/service-areas", "/about", "/faq", "/contact", "/application"];

export default function sitemap(): MetadataRoute.Sitemap {
  return pages.map((path) => ({ url: `${site}${path}` }));
}
