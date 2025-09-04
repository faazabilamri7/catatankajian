import type { PaginateFunction } from 'astro';
import { getCollection, render } from 'astro:content';
import type { CollectionEntry } from 'astro:content';
import type { Session } from '~/types';
import { APP_SESSION } from 'astrowind:config';
import { cleanSlug, trimSlash, SESSION_BASE, SESSION_PERMALINK_PATTERN, SESSION_CATEGORY_BASE, SESSION_TAG_BASE } from './permalinks';

const generatePermalink = async ({
  id,
  slug,
  publishDate,
  category,
}: {
  id: string;
  slug: string;
  publishDate: Date;
  category: string | undefined;
}) => {
  const year = String(publishDate.getFullYear()).padStart(4, '0');
  const month = String(publishDate.getMonth() + 1).padStart(2, '0');
  const day = String(publishDate.getDate()).padStart(2, '0');
  const hour = String(publishDate.getHours()).padStart(2, '0');
  const minute = String(publishDate.getMinutes()).padStart(2, '0');
  const second = String(publishDate.getSeconds()).padStart(2, '0');

  const permalink = SESSION_PERMALINK_PATTERN.replace('%slug%', slug)
    .replace('%id%', id)
    .replace('%category%', category || '')
    .replace('%year%', year)
    .replace('%month%', month)
    .replace('%day%', day)
    .replace('%hour%', hour)
    .replace('%minute%', minute)
    .replace('%second%', second);

  return permalink
    .split('/')
    .map((el) => trimSlash(el))
    .filter((el) => !!el)
    .join('/');
};

const getNormalizedSession = async (session: CollectionEntry<'session'>): Promise<Session> => {
  const { id, data } = session;
  const { Content, remarkPluginFrontmatter } = await render(session);

  const {
    publishDate: rawPublishDate = new Date(),
    updateDate: rawUpdateDate,
    title,
    excerpt,
    image,
    tags: rawTags = [],
    category: rawCategory,
    author,
    draft = false,
    metadata = {},
  } = data;

  const slug = cleanSlug(id); // cleanSlug(rawSlug.split('/').pop());
  const publishDate = new Date(rawPublishDate);
  const updateDate = rawUpdateDate ? new Date(rawUpdateDate) : undefined;

  const category = rawCategory
    ? {
        slug: cleanSlug(rawCategory),
        title: rawCategory,
      }
    : undefined;

  const tags = rawTags.map((tag: string) => ({
    slug: cleanSlug(tag),
    title: tag,
  }));

  return {
    id: id,
    slug: slug,
    permalink: await generatePermalink({ id, slug, publishDate, category: category?.slug }),

    publishDate: publishDate,
    updateDate: updateDate,

    title: title,
    excerpt: excerpt,
    image: image,

    category: category,
    tags: tags,
    author: author,

    draft: draft,

    metadata,

    Content: Content,
    // or 'content' in case you consume from API

    readingTime: remarkPluginFrontmatter?.readingTime,
  };
};

const load = async function (): Promise<Array<Session>> {
  const sessions = await getCollection('session');
  const normalizedSessions = sessions.map(async (session) => await getNormalizedSession(session));

  const results = (await Promise.all(normalizedSessions))
    .sort((a, b) => b.publishDate.valueOf() - a.publishDate.valueOf())
    .filter((session) => !session.draft);

  return results;
};

let _sessions: Array<Session>;

/** */
export const isSessionEnabled = APP_SESSION.isEnabled;
export const isRelatedSessionsEnabled = APP_SESSION.isRelatedPostsEnabled;
export const isSessionListRouteEnabled = APP_SESSION.list.isEnabled;
export const isSessionPostRouteEnabled = APP_SESSION.post.isEnabled;
export const isSessionCategoryRouteEnabled = APP_SESSION.category.isEnabled;
export const isSessionTagRouteEnabled = APP_SESSION.tag.isEnabled;

export const sessionListRobots = APP_SESSION.list.robots;
export const sessionPostRobots = APP_SESSION.post.robots;
export const sessionCategoryRobots = APP_SESSION.category.robots;
export const sessionTagRobots = APP_SESSION.tag.robots;

export const sessionPostsPerPage = APP_SESSION?.postsPerPage;

/** */
export const fetchSessions = async (): Promise<Array<Session>> => {
  if (!_sessions) {
    _sessions = await load();
  }

  return _sessions;
};

/** */
export const findSessionsBySlugs = async (slugs: Array<string>): Promise<Array<Session>> => {
  if (!Array.isArray(slugs)) return [];

  const sessions = await fetchSessions();

  return slugs.reduce(function (r: Array<Session>, slug: string) {
    sessions.some(function (session: Session) {
      return slug === session.slug && r.push(session);
    });
    return r;
  }, []);
};

/** */
export const findSessionsByIds = async (ids: Array<string>): Promise<Array<Session>> => {
  if (!Array.isArray(ids)) return [];

  const sessions = await fetchSessions();

  return ids.reduce(function (r: Array<Session>, id: string) {
    sessions.some(function (session: Session) {
      return id === session.id && r.push(session);
    });
    return r;
  }, []);
};

/** */
export const findLatestSessions = async ({ count }: { count?: number }): Promise<Array<Session>> => {
  const _count = count || 4;
  const sessions = await fetchSessions();

  return sessions ? sessions.slice(0, _count) : [];
};

/** */
export const getStaticPathsSessionList = async ({ paginate }: { paginate: PaginateFunction }) => {
  if (!isSessionEnabled || !isSessionListRouteEnabled) return [];
  return paginate(await fetchSessions(), {
    params: { session: SESSION_BASE || undefined },
    pageSize: sessionPostsPerPage,
  });
};

/** */
export const getStaticPathsSessionPost = async () => {
  if (!isSessionEnabled || !isSessionPostRouteEnabled) return [];
  return (await fetchSessions()).flatMap((session) => ({
    params: {
      slug: session.permalink,
    },
    props: { session },
  }));
};

/** */
export const getStaticPathsSessionCategory = async ({ paginate }: { paginate: PaginateFunction }) => {
  if (!isSessionEnabled || !isSessionCategoryRouteEnabled) return [];

  const sessions = await fetchSessions();
  const categories = {};
  sessions.map((session) => {
    if (session.category?.slug) {
      categories[session.category?.slug] = session.category;
    }
  });

  return Array.from(Object.keys(categories)).flatMap((categorySlug) =>
    paginate(
      sessions.filter((session) => session.category?.slug && categorySlug === session.category?.slug),
      {
        params: { category: categorySlug, session: SESSION_CATEGORY_BASE || undefined },
        pageSize: sessionPostsPerPage,
        props: { category: categories[categorySlug] },
      }
    )
  );
};

/** */
export const getStaticPathsSessionTag = async ({ paginate }: { paginate: PaginateFunction }) => {
  if (!isSessionEnabled || !isSessionTagRouteEnabled) return [];

  const sessions = await fetchSessions();
  const tags = {};
  sessions.map((session) => {
    if (Array.isArray(session.tags)) {
      session.tags.map((tag) => {
        tags[tag?.slug] = tag;
      });
    }
  });

  return Array.from(Object.keys(tags)).flatMap((tagSlug) =>
    paginate(
      sessions.filter((session) => Array.isArray(session.tags) && session.tags.find((elem) => elem.slug === tagSlug)),
      {
        params: { tag: tagSlug, session: SESSION_TAG_BASE || undefined },
        pageSize: sessionPostsPerPage,
        props: { tag: tags[tagSlug] },
      }
    )
  );
};

/** */
export async function getRelatedSessions(originalSession: Session, maxResults: number = 4): Promise<Session[]> {
  const allSessions = await fetchSessions();
  const originalTagsSet = new Set(originalSession.tags ? originalSession.tags.map((tag) => tag.slug) : []);

  const sessionsWithScores = allSessions.reduce((acc: { session: Session; score: number }[], iteratedSession: Session) => {
    if (iteratedSession.slug === originalSession.slug) return acc;

    let score = 0;
    if (iteratedSession.category && originalSession.category && iteratedSession.category.slug === originalSession.category.slug) {
      score += 5;
    }

    if (iteratedSession.tags) {
      iteratedSession.tags.forEach((tag) => {
        if (originalTagsSet.has(tag.slug)) {
          score += 1;
        }
      });
    }

    acc.push({ session: iteratedSession, score });
    return acc;
  }, []);

  sessionsWithScores.sort((a, b) => b.score - a.score);

  const selectedSessions: Session[] = [];
  let i = 0;
  while (selectedSessions.length < maxResults && i < sessionsWithScores.length) {
    selectedSessions.push(sessionsWithScores[i].session);
    i++;
  }

  return selectedSessions;
}