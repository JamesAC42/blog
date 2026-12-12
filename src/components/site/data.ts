import "server-only";
import { cache } from "react";
import { getCopy, getSettings, getVisibleProjects } from "@/lib/content/site";
import { countPublishedPosts, listPublishedPosts } from "@/lib/content/posts";

/*
 * What the home page shows, computed once per request. The header reads the
 * same answer on every public page, so a nav item only appears when its
 * section is on the home page.
 */
export const getHomeData = cache(async () => {
  const [copy, projects, settings, posts, postCount] = await Promise.all([
    getCopy(),
    getVisibleProjects(),
    getSettings(),
    listPublishedPosts(),
    countPublishedPosts(),
  ]);
  const homePosts = posts.filter((p) => p.showOnHome && !p.series).slice(0, 6);
  const categories = new Map(settings.categories.map((c) => [c.id, c.name]));
  const about = copy.text.about.trim();
  return {
    copy,
    now: projects.now,
    before: projects.before,
    homePosts,
    postCount,
    categories,
    show: {
      now: projects.now.length > 0,
      before: projects.before.length > 0,
      writing: postCount > 0,
      about: about !== "",
    },
  };
});

export type HomeData = Awaited<ReturnType<typeof getHomeData>>;
