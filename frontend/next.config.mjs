/** @type {import('next').NextConfig} */
export default {
  // NEXT_DIST_DIR: another build folder (e.g. a second dev server next to yours); scripts/check-css.mjs reads it too
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // The Blog Admin lives under /blog. The old addresses (bookmarks, shared links, notification emails) still work.
  async redirects() {
    const old = ["articles", "calendar", "portfolio", "search", "settings", "profile"];
    return [
      { source: "/", destination: "/blog", permanent: false },
      ...old.map((p) => ({ source: `/${p}`, destination: `/blog/${p}`, permanent: false })),
    ];
  },
};
