# lf-local

A local-first tool for exploring HIV intervention scenarios with the Goals model. Users import a Spectrum projection, adjust intervention inputs, and compare the projected epidemic impact — working offline and syncing with collaborators when connected.

## Language

### Projects and inputs

**Project**:
The unit of work and of sharing, created from exactly one PJNZ. A Project has one **Baseline** and one or more **Scenarios**.
_Avoid_: Projection (that's Spectrum's word for the PJNZ contents), file, workspace

**PJNZ**:
A Spectrum projection file. The source a **Project** is created from; never modified by this tool.

**Baseline**:
The Goals inputs as imported from a **Project**'s PJNZ. Immutable — nobody edits the Baseline.
_Avoid_: Original, defaults, base scenario

**Scenario**:
A named set of **Edits** layered over the **Baseline**. Every **Project** starts with one Scenario that has no Edits, so it reproduces the PJNZ.
_Avoid_: Run, version, branch

**Edit**:
A user's replacement of one whole **Input series** in a **Scenario**, overriding the **Baseline** for that series. A Scenario has at most one Edit per Input series.
_Avoid_: Change, modification, delta, override

**Input series**:
The smallest unit of input a user can change: all years of one **Intervention** input for one sex × **Risk group** (or one sex, for **ART coverage**). For **PrEP product mix** an Input series covers all **Products** together, so its shares always stay summing to 100%.
_Avoid_: Row, cell, indicator

### Interventions

**Intervention**:
A programme whose coverage a user can change in a **Scenario** to see its effect on the epidemic. In scope: **PrEP coverage**, **PrEP product mix**, **ART coverage**.
_Avoid_: Programme, service, indicator

**Goals base year**:
The last year of the **Baseline** that reflects observed programme data; **Interventions** only take effect in years after it. Years up to and including it are history and cannot be edited.
_Avoid_: Start year, current year

**Locked year**:
A year of an **Input series** that stays fixed while the user reshapes the rest of the series. Years up to and including the **Goals base year** are always locked. A user may lock or unlock other years as a personal editing aid. These manual locks belong to that user on that device: they are not part of the **Edit** and are not shared with **Collaborators**.
_Avoid_: Pinned, frozen, anchor

**Risk group**:
A Goals population stratum defined by sexual or injecting behaviour: not sexually active, low-, medium- and high-risk heterosexual, people who inject drugs, and MSM (low, medium, high risk, and MSM who inject drugs).
_Avoid_: FSW / clients (high-risk heterosexual approximates these but is not the same thing), key population

**PrEP coverage**:
The fraction of a sex × **Risk group** who are on any PrEP **Product** in a year.

**Product**:
A specific PrEP option, e.g. daily oral, monthly oral, 2-monthly injectable (CAB-LA), 6-monthly injectable (lenacapavir), ring, implant, bNAbs.
_Avoid_: Method (Spectrum's word), drug, regimen

**PrEP product mix**:
For one sex × **Risk group** and year, the share of PrEP users on each **Product**. Shares always sum to 100%.
_Avoid_: Method mix

**ART coverage**:
The fraction of adults (15+) of one sex living with HIV who are on antiretroviral treatment in a year. Not broken down by **Risk group**.
_Avoid_: Treatment coverage, number on ART (the Baseline may express past years as numbers; a **Scenario** expresses future ART as coverage)

### Collaboration

**Collaborator**:
Anyone who holds a **Project**'s share link or **Project file**. All Collaborators can view and edit; there are no roles. Shown by a display name. Each device starts with a generated name (such as "wandering_wombat"), which the Collaborator can change at any time. A Project lists every device that has opened it (ADR-0004), so one person on two devices is two Collaborators. A Project nobody else has opened is "only you so far".
_Avoid_: User account, owner, member

**Here now**:
A **Collaborator** who has the **Project** open at this moment, as told by short-lived presence messages through the sync server. Never stored.
_Avoid_: Online (the device may be online without the Project open), active

**Project file**:
A single file containing a whole **Project** (Baseline, Scenarios, Edits and their history) for sharing without a server. Importing it merges with any copy of that Project already present.
_Avoid_: Export, backup, PJNZ (a Project file is not a PJNZ)

**Conflict**:
Two collaborators made different **Edits** to the same **Input series** of the same **Scenario** without seeing each other's change. One version is kept; the other remains visible and can be adopted.
_Avoid_: Clash, merge error

**History**:
The record of every change made to a **Project**: what changed, when and by which **Collaborator**. Made of **History entries**. Kept forever and shared with the Project.
_Avoid_: Audit log, changelog, versions

**History entry**:
One meaningful change in a **Project**'s **History**, described in domain terms (e.g. an **Edit** set or reverted, a **Scenario** added or renamed, a **Conflict** resolved). Repeated changes by one Collaborator to the same **Input series** in quick succession form a single entry.
_Avoid_: Commit, change, revision

### Outputs

**Results**:
The Goals model outputs for one **Scenario**. Always derived from the **Baseline** plus that Scenario's **Edits** — never authored, stored or shared as a source of truth. Produced only when a user runs the model.
_Avoid_: Outputs, projection

**Out of date**:
The state of a **Scenario**'s **Results** when its **Edits** have changed since they were produced — whether by this user or by a **Collaborator**'s synced Edit.
_Avoid_: Stale, dirty, invalid

**Indicator**:
One epidemic measure shown over time: new infections, incidence (15–49), prevalence (15–49), number on ART, AIDS deaths.
_Avoid_: Output, metric, variable

**Reference Scenario**:
The **Scenario** that others are compared against when calculating **Impact**. Defaults to the Project's first (unedited) Scenario.
_Avoid_: Baseline (the Baseline is inputs, not a Scenario), counterfactual, status quo

**Impact**:
For a **Scenario**, the cumulative new infections and AIDS deaths averted relative to the **Reference Scenario** over a period.
_Avoid_: Benefit, effect

## Example dialogue

> **Dev:** If Thandi changes FSW PrEP coverage, does that change the Baseline?
> **Domain expert:** No — the Baseline is what came out of the PJNZ. She's making an Edit in a Scenario, say "Oral PrEP for FSW to 40%".
> **Dev:** And if she wants to compare that with doing nothing?
> **Domain expert:** The Project's first Scenario has no Edits, so its Results are the status quo. She overlays the two Scenarios' Results.
