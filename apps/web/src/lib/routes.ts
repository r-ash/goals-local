import type { AutomergeUrl } from '@automerge/automerge-repo';

const PREFIX = 'automerge:';

/** `/project/<document id>` — the Project's Automerge URL without the scheme. */
export function projectPath(url: AutomergeUrl): string {
  return `/project/${url.slice(PREFIX.length)}`;
}

export function projectUrlFromParam(id: string): AutomergeUrl {
  return `${PREFIX}${id}` as AutomergeUrl;
}
