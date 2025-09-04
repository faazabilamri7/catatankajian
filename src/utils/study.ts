import type { PaginateFunction } from 'astro';
import { getCollection, render } from 'astro:content';
import type { CollectionEntry } from 'astro:content';
import type { Study } from '~/types';
import { APP_STUDY } from 'astrowind:config';
import { cleanSlug, trimSlash, STUDY_BASE, STUDY_PERMALINK_PATTERN, STUDY_CATEGORY_BASE, STUDY_TAG_BASE } from './permalinks';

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

  const permalink = STUDY_PERMALINK_PATTERN.replace('%slug%', slug)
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

const getNormalizedStudy = async (study: CollectionEntry<'study'>): Promise<Study> => {
  const { id, data } = study;
  const { Content, remarkPluginFrontmatter } = await render(study);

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

const load = async function (): Promise<Array<Study>> {
  const studies = await getCollection('study');
  const normalizedStudies = studies.map(async (study) => await getNormalizedStudy(study));

  const results = (await Promise.all(normalizedStudies))
    .sort((a, b) => b.publishDate.valueOf() - a.publishDate.valueOf())
    .filter((study) => !study.draft);

  return results;
};

let _studies: Array<Study>;

/** */
export const isStudyEnabled = APP_STUDY.isEnabled;
export const isRelatedStudiesEnabled = APP_STUDY.isRelatedPostsEnabled;
export const isStudyListRouteEnabled = APP_STUDY.list.isEnabled;
export const isStudyPostRouteEnabled = APP_STUDY.post.isEnabled;
export const isStudyCategoryRouteEnabled = APP_STUDY.category.isEnabled;
export const isStudyTagRouteEnabled = APP_STUDY.tag.isEnabled;

export const studyListRobots = APP_STUDY.list.robots;
export const studyPostRobots = APP_STUDY.post.robots;
export const studyCategoryRobots = APP_STUDY.category.robots;
export const studyTagRobots = APP_STUDY.tag.robots;

export const studyPostsPerPage = APP_STUDY?.postsPerPage;

/** */
export const fetchStudies = async (): Promise<Array<Study>> => {
  if (!_studies) {
    _studies = await load();
  }

  return _studies;
};

/** */
export const findStudiesBySlugs = async (slugs: Array<string>): Promise<Array<Study>> => {
  if (!Array.isArray(slugs)) return [];

  const studies = await fetchStudies();

  return slugs.reduce(function (r: Array<Study>, slug: string) {
    studies.some(function (study: Study) {
      return slug === study.slug && r.push(study);
    });
    return r;
  }, []);
};

/** */
export const findStudiesByIds = async (ids: Array<string>): Promise<Array<Study>> => {
  if (!Array.isArray(ids)) return [];

  const studies = await fetchStudies();

  return ids.reduce(function (r: Array<Study>, id: string) {
    studies.some(function (study: Study) {
      return id === study.id && r.push(study);
    });
    return r;
  }, []);
};

/** */
export const findLatestStudies = async ({ count }: { count?: number }): Promise<Array<Study>> => {
  const _count = count || 4;
  const studies = await fetchStudies();

  return studies ? studies.slice(0, _count) : [];
};

/** */
export const getStaticPathsStudyList = async ({ paginate }: { paginate: PaginateFunction }) => {
  if (!isStudyEnabled || !isStudyListRouteEnabled) return [];
  return paginate(await fetchStudies(), {
    params: { study: STUDY_BASE || undefined },
    pageSize: studyPostsPerPage,
  });
};

/** */
export const getStaticPathsStudyPost = async () => {
  if (!isStudyEnabled || !isStudyPostRouteEnabled) return [];
  return (await fetchStudies()).flatMap((study) => ({
    params: {
      study: study.permalink,
    },
    props: { study },
  }));
};

/** */
export const getStaticPathsStudyCategory = async ({ paginate }: { paginate: PaginateFunction }) => {
  if (!isStudyEnabled || !isStudyCategoryRouteEnabled) return [];

  const studies = await fetchStudies();
  const categories = {};
  studies.map((study) => {
    if (study.category?.slug) {
      categories[study.category?.slug] = study.category;
    }
  });

  return Array.from(Object.keys(categories)).flatMap((categorySlug) =>
    paginate(
      studies.filter((study) => study.category?.slug && categorySlug === study.category?.slug),
      {
        params: { category: categorySlug, study: STUDY_CATEGORY_BASE || undefined },
        pageSize: studyPostsPerPage,
        props: { category: categories[categorySlug] },
      }
    )
  );
};

/** */
export const getStaticPathsStudyTag = async ({ paginate }: { paginate: PaginateFunction }) => {
  if (!isStudyEnabled || !isStudyTagRouteEnabled) return [];

  const studies = await fetchStudies();
  const tags = {};
  studies.map((study) => {
    if (Array.isArray(study.tags)) {
      study.tags.map((tag) => {
        tags[tag?.slug] = tag;
      });
    }
  });

  return Array.from(Object.keys(tags)).flatMap((tagSlug) =>
    paginate(
      studies.filter((study) => Array.isArray(study.tags) && study.tags.find((elem) => elem.slug === tagSlug)),
      {
        params: { tag: tagSlug, study: STUDY_TAG_BASE || undefined },
        pageSize: studyPostsPerPage,
        props: { tag: tags[tagSlug] },
      }
    )
  );
};

/** */
export async function getRelatedStudies(originalStudy: Study, maxResults: number = 4): Promise<Study[]> {
  const allStudies = await fetchStudies();
  const originalTagsSet = new Set(originalStudy.tags ? originalStudy.tags.map((tag) => tag.slug) : []);

  const studiesWithScores = allStudies.reduce((acc: { study: Study; score: number }[], iteratedStudy: Study) => {
    if (iteratedStudy.slug === originalStudy.slug) return acc;

    let score = 0;
    if (iteratedStudy.category && originalStudy.category && iteratedStudy.category.slug === originalStudy.category.slug) {
      score += 5;
    }

    if (iteratedStudy.tags) {
      iteratedStudy.tags.forEach((tag) => {
        if (originalTagsSet.has(tag.slug)) {
          score += 1;
        }
      });
    }

    acc.push({ study: iteratedStudy, score });
    return acc;
  }, []);

  studiesWithScores.sort((a, b) => b.score - a.score);

  const selectedStudies: Study[] = [];
  let i = 0;
  while (selectedStudies.length < maxResults && i < studiesWithScores.length) {
    selectedStudies.push(studiesWithScores[i].study);
    i++;
  }

  return selectedStudies;
}