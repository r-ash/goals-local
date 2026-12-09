import { useEffect, useMemo, useState } from 'react';
import type { DocHandle } from '@automerge/automerge-repo';
import { usePresence } from '@automerge/automerge-repo-react-hooks';
import { Check, Copy, Share2, X } from 'lucide-react';
import { projectPeople, type ProjectDoc, type ProjectPerson } from '@lf-local/domain';
import { initials, useDisplayName } from '../lib/displayName';
import { relativeTime } from '../lib/historyFormat';
import { shareLink } from '../lib/share';
import { useSyncStatus } from '../lib/syncStatus';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
} from './ui';

/** Shown on hover over the faces and over "You're offline" while this device is offline. */
export const OFFLINE_EXPLANATION =
  "You're offline. Your changes are saved on this device and will sync with everyone when you're back online.";

/** Presence (ephemeral, never stored): who has this Project open right now. */
interface PresenceState {
  who: { deviceId: string; name: string };
}
const HEARTBEAT_MS = 5_000;
const PEER_TTL_MS = 15_000;

/** Other devices with this Project open now: device id -> display name. */
function useOnlinePeople(handle: DocHandle<unknown>, deviceId: string, name: string) {
  const { peerStates, update, start, stop } = usePresence<PresenceState>({
    handle,
    initialState: { who: { deviceId, name } },
    heartbeatMs: HEARTBEAT_MS,
    peerTtlMs: PEER_TTL_MS,
  });
  useEffect(() => update('who', { deviceId, name }), [update, deviceId, name]);
  // Closing the tab or leaving the app skips React's unmount: say goodbye then too, so others
  // see us leave at once rather than after the timeout. Resume if the page comes back (bfcache).
  useEffect(() => {
    const onHide = () => stop();
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) start();
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
    };
  }, [start, stop]);
  return useMemo(() => {
    const online = new Map<string, string>();
    for (const peer of Object.values(peerStates.value)) {
      const who = peer.value?.who;
      // Other tabs on this device are still "you".
      if (who?.deviceId && who.deviceId !== deviceId) online.set(who.deviceId, who.name);
    }
    return online;
  }, [peerStates, deviceId]);
}

const AVATAR_TONES = [
  'bg-orange-100 text-orange-900',
  'bg-emerald-100 text-emerald-900',
  'bg-violet-100 text-violet-900',
  'bg-pink-100 text-pink-900',
  'bg-amber-100 text-amber-900',
  'bg-slate-200 text-slate-800',
];
function toneFor(p: Pick<ProjectPerson, 'deviceId' | 'isYou'>): string {
  if (p.isYou) return 'bg-blue-100 text-blue-800'; // as in the header
  let h = 0;
  for (const ch of p.deviceId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length]!;
}

export function Avatar({
  person,
  size = 'md',
  showOnline = false,
  className,
}: {
  person: Pick<ProjectPerson, 'deviceId' | 'isYou' | 'name' | 'hereNow'>;
  size?: 'sm' | 'md';
  showOnline?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative flex shrink-0 items-center justify-center rounded-full border-2 border-white font-semibold',
        size === 'sm' ? 'h-6 w-6 text-[9px]' : 'h-8 w-8 text-[11px]',
        toneFor(person),
        className,
      )}
    >
      {initials(person.name)}
      {showOnline && person.hereNow && (
        <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-green-600" />
      )}
    </span>
  );
}

/** Overlapping avatars, at most `max`. */
export function AvatarStack({
  people,
  max = 3,
  size = 'md',
  showOnline = false,
  fadeAway = false,
  fadeAll = false,
}: {
  people: ProjectPerson[];
  max?: number;
  size?: 'sm' | 'md';
  showOnline?: boolean;
  /** Fade people who are not here now. */
  fadeAway?: boolean;
  /** Fade everyone, you included (this device is offline). */
  fadeAll?: boolean;
}) {
  const overlap = size === 'sm' ? '-ml-1.5' : '-ml-2';
  const shown = people.length > max ? people.slice(0, max - 1) : people;
  const rest = people.length - shown.length;
  return (
    <span className="flex">
      {shown.map((p, i) => (
        <Avatar
          key={p.deviceId}
          person={p}
          size={size}
          showOnline={showOnline}
          className={cn(
            i > 0 && overlap,
            (fadeAll || (fadeAway && !p.hereNow)) && 'opacity-50 grayscale',
          )}
        />
      ))}
      {rest > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full border-2 border-white bg-slate-100 font-semibold text-slate-700',
            size === 'sm' ? 'h-6 w-6 text-[9px]' : 'h-8 w-8 text-[11px]',
            overlap,
          )}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}

/** Everyone on the Project, for screen readers: "Thandi (you), Sipho, here now, Lindiwe". */
export function peopleLabel(people: ProjectPerson[]): string {
  return people
    .map((p) => (p.isYou ? `${p.name} (you)` : p.hereNow ? `${p.name}, here now` : p.name))
    .join('; ');
}

/** Short summary (tooltip): "Only you so far", "2 here now" or "3 people". */
export function peopleSummary(people: ProjectPerson[]): string {
  if (people.length <= 1) return 'Only you so far';
  const here = people.filter((p) => p.hereNow).length;
  return here > 1 ? `${here} here now` : `${people.length} people`;
}

/**
 * Project header controls for sharing: the faces of who is on the Project (who is here now) and
 * a Share button; both open the share dialog.
 */
export function ProjectSharing({
  handle,
  project,
  projectId,
}: {
  handle: DocHandle<ProjectDoc>;
  project: ProjectDoc;
  projectId: string;
}) {
  const { deviceId, name } = useDisplayName();
  const online = useOnlinePeople(handle as DocHandle<unknown>, deviceId, name);
  // Offline, we cannot know who else is here: nobody shows as here now.
  const offline = useSyncStatus() === 'offline';
  const people = projectPeople(project, deviceId, name, offline ? new Map() : online);
  const [open, setOpen] = useState(false);
  const summary = offline ? OFFLINE_EXPLANATION : peopleSummary(people);

  return (
    <>
      {/* Who is on the Project: faces only (here now: green dot; away: faded; this device
          offline: all faded). Opens the dialog. -mx-1 keeps the row's spacing even. */}
      <TooltipProvider delayDuration={250}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              data-testid="people-indicator"
              data-offline={offline || undefined}
              aria-label={`People on this Project: ${peopleLabel(people)}${
                offline ? '. You are offline' : ''
              }`}
              onClick={() => setOpen(true)}
              className="-mx-1 flex h-10 items-center rounded-full px-1 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
            >
              <AvatarStack
                people={people}
                showOnline={!offline && people.length > 1}
                fadeAway
                fadeAll={offline}
                max={4}
              />
            </button>
          </TooltipTrigger>
          <TooltipContent>{summary}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Share2 size={16} aria-hidden="true" /> Share
      </Button>
      <ShareDialog
        open={open}
        onOpenChange={setOpen}
        projectName={project.name}
        link={shareLink(projectId)}
        people={people}
        offline={offline}
      />
    </>
  );
}

function personStatus(p: ProjectPerson, now: number): string {
  if (p.hereNow) return 'Here now';
  if (p.lastEditAt) return `Last edit ${relativeTime(Date.parse(p.lastEditAt), now)}`;
  if (p.firstOpenedAt) return `Opened ${relativeTime(Date.parse(p.firstOpenedAt), now)}`;
  return '';
}

export function ShareDialog({
  open,
  onOpenChange,
  projectName,
  link,
  people,
  offline = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
  link: string;
  people: ProjectPerson[];
  /** This device is offline: everyone greyed, and "You're offline" on your row. */
  offline?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const now = Date.now();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogClose
          aria-label="Close"
          className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
        >
          <X size={18} aria-hidden="true" />
        </DialogClose>
        <DialogHeader className="pr-8">
          <DialogTitle>Share “{projectName}”</DialogTitle>
          <DialogDescription asChild>
            <label htmlFor="share-link">
              Anyone with this link can open and edit this Project, including all its Scenarios.
            </label>
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <input
            id="share-link"
            readOnly
            className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-3 text-sm text-slate-700"
            value={link}
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            variant="primary"
            className={cn('h-10 min-w-24', copied && 'bg-green-700 hover:bg-green-700')}
            onClick={() => {
              void navigator.clipboard?.writeText(link);
              setCopied(true);
            }}
          >
            {copied ? (
              <>
                <Check size={16} aria-hidden="true" /> Copied
              </>
            ) : (
              <>
                <Copy size={16} aria-hidden="true" /> Copy
              </>
            )}
          </Button>
        </div>

        <section className="mt-5 border-t border-slate-200 pt-4" aria-labelledby="people-heading">
          <h3 id="people-heading" className="text-sm font-semibold text-slate-700">
            People on this Project
          </h3>
          <ul className="mt-3 space-y-3" data-testid="project-people">
            {people.map((p) => {
              const youOffline = offline && p.isYou;
              const status = personStatus(p, now);
              return (
                <li key={p.deviceId} className="flex items-center gap-2.5 text-sm">
                  <Avatar person={p} className={cn(offline && 'opacity-50 grayscale')} />
                  <span className="min-w-0 truncate">
                    {p.name}
                    {p.isYou && <span className="text-slate-600"> (you)</span>}
                  </span>
                  {youOffline ? (
                    <TooltipProvider delayDuration={150}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            data-testid="you-offline"
                            aria-describedby="offline-explanation"
                            className="ml-auto flex shrink-0 cursor-help items-center gap-1.5 rounded text-slate-700 underline decoration-slate-400 decoration-dotted underline-offset-4 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
                          >
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full bg-slate-400"
                            />
                            You’re offline
                          </span>
                        </TooltipTrigger>
                        <TooltipContent id="offline-explanation">
                          {OFFLINE_EXPLANATION}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    <span
                      className={cn(
                        'ml-auto flex shrink-0 items-center gap-1.5',
                        p.hereNow ? 'text-green-800' : 'text-slate-600',
                      )}
                    >
                      {p.hereNow && (
                        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-green-600" />
                      )}
                      {status}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {people.length <= 1 && (
            <p className="mt-3 text-sm text-slate-600">
              Nobody else has opened this Project yet. Send them the link above.
            </p>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
