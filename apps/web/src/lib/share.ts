/** The link a Collaborator opens to get this Project: the app's own URL with the Project route. */
export function shareLink(
  projectId: string,
  loc: Pick<Location, 'origin' | 'pathname'> = location,
) {
  return `${loc.origin}${loc.pathname}#/project/${projectId}`;
}
