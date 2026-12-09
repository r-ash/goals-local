import type { AutomergeUrl } from '@automerge/automerge-repo';

const PREFIX = 'automerge:';

/** The Project's id in routes and share links: its Automerge URL without the scheme. */
export function projectIdOf(url: AutomergeUrl): string {
  return url.slice(PREFIX.length);
}

/** `/project/<document id>`. */
export function projectPath(url: AutomergeUrl): string {
  return `/project/${projectIdOf(url)}`;
}

export function projectUrlFromParam(id: string): AutomergeUrl {
  return `${PREFIX}${id}` as AutomergeUrl;
}
