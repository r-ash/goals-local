# Collaborators are recorded in the Project; who is here now is ephemeral

To show who a Project is shared with ("Only you so far", "3 people") and who has it open ("2 here now"), each device gets a random device id (stored locally, not an account) and records itself in the Project document under `collaborators[deviceId] = { name, firstOpenedAt }` the first time it opens the Project, keeping the name current. Opening a Project is therefore a (small) change that syncs to everyone. History ignores it.

Who has the Project open right now is not stored. It uses automerge-repo's presence messages, which go through the sync relay like sync messages but are never persisted: each open Project page sends its device id and display name with a heartbeat every 5 s, says goodbye when it closes, and is forgotten 15 s after its last message.

We record Collaborators in the document (instead of deriving them from who has edited) because sharing a Project and someone opening it is the event people care about: a colleague who has only looked has still joined. "Last edit" times come from the Edits themselves (`editedBy`/`editedAt`), so the Projects list does not have to walk the change history.

## Consequences

- One person on two devices or browsers is two Collaborators. Several tabs on one device are one.
- A Project created before this change says "Only you so far" on a device until someone opens it again; each device adds itself on open.
- New Projects start with an empty `collaborators` map, so two devices joining at once never race to create it. If a concurrent change does drop a record, the device writes it again.
- Device ids and names are self-asserted, like display names. They are for awareness, not access control: anyone with the link can still edit.

## Considered Options

- **Derive Collaborators from History authors** — free, but misses people who opened without editing, and walking the change log for every Project card is slow.
- **Presence only** — shows who is here now, but the Project would forget everyone as soon as they leave.
