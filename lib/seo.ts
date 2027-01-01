import type { Metadata } from "next";
import { getSiteUrl, SITE_NAME } from "./site";

type PageMetadataInput = {
  title?: string;
  description: string;
  path: string;
  type?: "website" | "article";
  noIndex?: boolean;
};

export const OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "BatchDoc AI — batch PDF data extraction with human review",
};

export function createPageMetadata({ title, description, path, type = "website", noIndex = false }: PageMetadataInput): Metadata {
  const url = `${getSiteUrl()}${path === "/" ? "" : path}`;
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} — Batch PDF Invoice & Contract Extraction`;
  return {
    title: title ?? { absolute: fullTitle },
    description,
    alternates: { canonical: path },
    openGraph: {
      title: fullTitle,
      description,
      url,
      siteName: SITE_NAME,
      locale: "en_US",
      type,
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [OG_IMAGE.url],
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}
