import { useRef, useState } from 'react';
import { Copy, Download, MoreHorizontal, Pencil, Play, Star, Trash2 } from 'lucide-react';
import type { ResultsStatus, Scenario } from '@lf-local/domain';
import type { exportScenarioPjnz } from '../lib/exportPjnz';
import { usePjnzExport } from './usePjnzExport';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  cn,
  type BadgeTone,
} from './ui';

export const STATUS_LABEL: Record<ResultsStatus, string> = {
  none: 'No Results yet',
  current: 'Results up to date',
  'out-of-date': 'Results out of date',
};

const STATUS_TONE: Record<ResultsStatus, BadgeTone> = {
  none: 'neutral',
  current: 'green',
  'out-of-date': 'amber',
};

export interface ScenarioSidebarItemProps {
  /** The Scenario id (used for stable test ids). */
  id: string;
  scenario: Pick<Scenario, 'name' | 'edits'>;
  /** Same colour as the Scenario's line in the charts. */
  colour: string;
  selected: boolean;
  isReference: boolean;
  /** The last Scenario of a Project cannot be deleted. */
  isOnly: boolean;
  status: ResultsStatus;
  running: boolean;
  /** Run is disabled while the Baseline loads or another run is in progress. */
  runDisabled: boolean;
  conflictCount: number;
  sourceFilename: string;
  onSelect: () => void;
  onRun: () => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onSetReference: () => void;
  onDelete: () => void;
  /** Test seam for the server-side PJNZ export. */
  exporter?: typeof exportScenarioPjnz;
}

/** One Scenario in the sidebar: select it, run it, or open its `⋯` menu for everything else. */
export function ScenarioSidebarItem(props: ScenarioSidebarItemProps) {
  const { scenario, selected, isReference, isOnly, status, running, conflictCount } = props;
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // When Rename was chosen, the menu must not hand focus back to its trigger: the name box has it.
  const focusNameBox = useRef(false);
  const pjnz = usePjnzExport(scenario, props.exporter);
  const editCount = Object.keys(scenario.edits).length;

  return (
    <li
      data-testid={`scenario-${props.id}`}
      className={cn(
        'relative rounded-md border px-2.5 py-2',
        selected ? 'border-blue-300 bg-blue-50' : 'border-transparent hover:bg-slate-50',
      )}
    >
      <div className="flex items-center gap-1.5">
        {renaming ? (
          <form
            className="flex min-w-0 flex-1 items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draftName.trim()) return;
              props.onRename(draftName);
              setRenaming(false);
            }}
          >
            <input
              aria-label="Scenario name"
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
              value={draftName}
              autoFocus
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)}
            />
            <Button type="submit" size="sm" variant="primary">
              Save name
            </Button>
          </form>
        ) : (
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="selected-scenario"
              className="peer sr-only"
              aria-label={scenario.name}
              checked={selected}
              onChange={props.onSelect}
            />
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ background: props.colour }}
            />
            <span className="min-w-0 truncate font-medium" title={scenario.name}>
              {scenario.name}
            </span>
            <span className="pointer-events-none absolute inset-0 rounded-md peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600" />
          </label>
        )}
        <IconButton
          label="Run"
          icon={<Play size={16} />}
          disabled={props.runDisabled}
          onClick={props.onRun}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              label={`Actions for ${scenario.name}`}
              icon={<MoreHorizontal size={16} />}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(e) => {
              if (focusNameBox.current) {
                e.preventDefault();
                focusNameBox.current = false;
              }
            }}
          >
            <DropdownMenuItem
              onSelect={() => {
                focusNameBox.current = true;
                setDraftName(scenario.name);
                setRenaming(true);
              }}
            >
              <Pencil size={14} aria-hidden="true" /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={props.onDuplicate}>
              <Copy size={14} aria-hidden="true" /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isReference} onSelect={props.onSetReference}>
              <Star size={14} aria-hidden="true" /> Set as Reference Scenario
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!pjnz.online || pjnz.busy}
              aria-describedby={pjnz.online ? undefined : pjnz.noteId}
              title={
                pjnz.online
                  ? `Choose the original ${props.sourceFilename} to write this Scenario into`
                  : undefined
              }
              onSelect={pjnz.openPicker}
            >
              <Download size={14} aria-hidden="true" />{' '}
              {pjnz.busy ? 'Exporting…' : 'Download as PJNZ'}
            </DropdownMenuItem>
            {pjnz.reason && (
              <p id={pjnz.noteId} className="max-w-[16rem] px-2 pb-1 text-xs text-slate-600">
                {pjnz.reason}
              </p>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              destructive
              disabled={isOnly}
              onSelect={() => setConfirmingDelete(true)}
            >
              <Trash2 size={14} aria-hidden="true" /> Delete
              {isOnly && <span className="ml-auto text-xs text-slate-500">Last Scenario</span>}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-5 text-xs text-slate-600">
        {isReference && <Badge tone="blue">Reference</Badge>}
        {running ? (
          <span role="status">Running…</span>
        ) : (
          <Badge
            tone={STATUS_TONE[status]}
            data-testid={`results-status-${props.id}`}
            data-status={status}
          >
            {STATUS_LABEL[status]}
          </Badge>
        )}
        {conflictCount > 0 && (
          <Badge tone="red">
            {conflictCount} {conflictCount === 1 ? 'conflict' : 'conflicts'}
          </Badge>
        )}
        {editCount > 0 && <span>{editCount} edited series</span>}
      </div>
      {pjnz.fileInput}
      {pjnz.feedback && <div className="mt-1 pl-5">{pjnz.feedback}</div>}

      <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <AlertDialogContent>
          <AlertDialogTitle>Delete “{scenario.name}”?</AlertDialogTitle>
          <AlertDialogDescription className="mt-2">
            This removes the Scenario and its Edits for every Collaborator. Its Results on this
            device are discarded.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmingDelete(false);
                props.onDelete();
              }}
            >
              Confirm delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
