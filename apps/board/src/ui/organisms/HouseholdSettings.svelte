<script module lang="ts">
  export type Table = 'Chores' | 'Routines' | 'Inventory' | 'Rewards' | 'Family';
  export type HouseholdSection = Table | 'Calendars';
  export type Row = { id: string; active?: boolean } & Record<string, unknown>;
  export type Calendar = { id: string; name: string; writable: boolean };
  export type HouseholdResult = { calendars?: Calendar[]; already?: boolean };
</script>

<script lang="ts">
  import { PERSON_COLORS } from '@daylight/shared';

  let {
    rows,
    fixedSection,
    today,
    familyCalendar,
    rewardsVisible,
    loadError,
    newId,
    invoke,
  }: {
    rows: Record<Table, Row[]>;
    fixedSection?: HouseholdSection;
    today: string;
    familyCalendar: string;
    rewardsVisible: boolean;
    loadError: boolean;
    newId: (table: Table) => string;
    invoke: (change: Record<string, unknown>) => Promise<HouseholdResult>;
  } = $props();

  const days = [
    ['MO', 'Mon'],
    ['TU', 'Tue'],
    ['WE', 'Wed'],
    ['TH', 'Thu'],
    ['FR', 'Fri'],
    ['SA', 'Sat'],
    ['SU', 'Sun'],
  ];
  // The wizard keys this component by step so each editor gets a fresh draft.
  // svelte-ignore state_referenced_locally
  let section = $state<HouseholdSection>(fixedSection ?? 'Chores');
  let id = $state('');
  let title = $state('');
  let assignees = $state<string[]>([]);
  let when = $state('any');
  let starts = $state('');
  let schedule = $state('daily');
  let weekdays = $state<string[]>([]);
  let preserved = $state('');
  let stars = $state(0);
  let order = $state(0);
  let quantity = $state(0);
  let level = $state(0);
  let unit = $state('');
  let staple = $state(false);
  let color = $state('sky');
  let isKid = $state(false);
  let calendars = $state<Calendar[]>([]);
  let member = $state('family');
  let calendar = $state('');
  let calendarName = $state('');
  let status = $state('');
  let failed = $state(false);
  let pending = $state(false);
  const people = $derived(rows.Family.filter((r) => r.active !== false));
  const connected = $derived(
    String(
      member === 'family'
        ? familyCalendar
        : (people.find((person) => person.id === member)?.['calendarId'] ?? ''),
    ),
  );

  function edit(row?: Row) {
    id = row?.id ?? '';
    title = String(row?.['title'] ?? row?.['name'] ?? '');
    const assignee = String(row?.['assignee'] ?? '');
    assignees =
      section === 'Rewards'
        ? ((row?.['eligibleMembers'] as string[] | undefined) ?? [])
        : assignee
          ? assignee.split(',')
          : [];
    when = String(row?.['partOfDay'] ?? (section === 'Routines' ? 'morning' : 'any'));
    starts = String(row?.['startDate'] ?? today);
    preserved = String(row?.['recurrence'] ?? row?.['days'] ?? '');
    weekdays =
      preserved.startsWith('FREQ=WEEKLY;BYDAY=') &&
      /^FREQ=WEEKLY;BYDAY=(?:[A-Z]{2},)*[A-Z]{2}$/.test(preserved)
        ? preserved.slice('FREQ=WEEKLY;BYDAY='.length).split(',')
        : [];
    schedule = weekdays.length
      ? 'weekly'
      : preserved === 'FREQ=DAILY' || !row
        ? 'daily'
        : preserved
          ? 'custom'
          : 'once';
    stars = Number(row?.['stars'] ?? row?.['starCost'] ?? 0);
    order = Number(row?.['order'] ?? 0);
    quantity = Number(row?.['quantity'] ?? 0);
    level = Number(row?.['replacementLevel'] ?? 0);
    unit = String(row?.['unit'] ?? '');
    staple = row?.['staple'] === true;
    color = String(row?.['color'] ?? 'sky');
    isKid = row?.['isKid'] === true;
  }

  async function run(work: () => Promise<string>) {
    pending = true;
    failed = false;
    status = 'Saving…';
    try {
      status = await work();
    } catch (error) {
      failed = true;
      status =
        error instanceof Error && error.message !== 'internal'
          ? error.message
          : 'Daylight couldn’t save this change. Try again.';
    } finally {
      pending = false;
    }
  }

  function save(archive = false) {
    let fields: Record<string, unknown> = { active: !archive };
    if (!archive) {
      const recurrence =
        schedule === 'custom'
          ? preserved
          : schedule === 'once'
            ? ''
            : schedule === 'daily'
              ? 'FREQ=DAILY'
              : `FREQ=WEEKLY;BYDAY=${weekdays.join(',')}`;
      if (
        (section === 'Chores' || section === 'Routines') &&
        (!assignees.some(Boolean) || (schedule === 'weekly' && !weekdays.length))
      ) {
        failed = true;
        status = 'Choose who will do this and which days it repeats.';
        return;
      }
      const details = {
        Chores: {
          title,
          assignee: assignees.includes('*') ? '*' : assignees.join(','),
          recurrence,
          startDate: starts,
          partOfDay: when,
          stars,
        },
        Routines: {
          title,
          assignee: assignees[0],
          days: recurrence,
          partOfDay: when,
          stars,
          order,
        },
        Inventory: { title, quantity, unit, replacementLevel: level, staple },
        Rewards: { title, starCost: stars, eligibleMembers: assignees },
        Family: { name: title, color, isKid, sort: order },
      };
      if (section === 'Calendars') return;
      fields = { ...fields, ...details[section] };
    }
    // Keep the same ID if the response is lost and the adult retries.
    id ||= newId(section as Table);
    void run(async () => {
      await invoke({ action: 'save', table: section, id, fields });
      edit();
      return archive ? 'Archived.' : 'Saved.';
    });
  }

  function low(row: Row): boolean {
    return (
      Number(row['quantity']) <= Number(row['replacementLevel']) ||
      (row['staple'] === true && Number(row['quantity']) === 0)
    );
  }

  function grocery(row: Row) {
    void run(async () => {
      const name = String(row['title']);
      const data = await invoke({ action: 'grocery', id: row.id });
      if (data.already) return `${name} is already on Grocery.`;
      return `Added ${name} to Grocery.`;
    });
  }

  function loadCalendars() {
    void run(async () => {
      calendars = (await invoke({ action: 'calendars' })).calendars ?? [];
      return calendars.length ? 'Google calendars loaded.' : 'No Google calendars available.';
    });
  }

  function saveCalendar(disconnect = false) {
    void run(async () => {
      await invoke({
        action: 'calendar',
        memberId: member,
        calendarId: disconnect ? '' : calendar,
        ...(calendar === 'new' && !disconnect ? { name: calendarName } : {}),
      });
      calendar = '';
      calendarName = '';
      return disconnect ? 'Calendar disconnected.' : 'Calendar saved. Events appear after sync.';
    });
  }

  edit();
</script>

<section class="household" class:embedded={!!fixedSection} aria-labelledby="household-title">
  <h2 id="household-title">
    {fixedSection === 'Family'
      ? 'People'
      : fixedSection === 'Inventory'
        ? 'Kitchen inventory'
        : (fixedSection ?? 'Household setup')}
  </h2>
  {#if loadError}<p role="alert">
      Couldn’t load all household settings. Reopen Settings to try again.
    </p>{/if}
  {#if !fixedSection}<label
      >Manage
      <select
        bind:value={section}
        disabled={pending}
        onchange={() => {
          edit();
          status = '';
        }}
      >
        <option value="Family">People</option>
        <option>Chores</option><option>Routines</option><option value="Inventory"
          >Kitchen inventory</option
        >
        <option>Calendars</option><option>Rewards</option>
      </select>
    </label>{/if}
  {#if section === 'Calendars'}
    <p>Connect calendars shared with your household Google account. Manage events from Calendar.</p>
    <label
      >Calendar for
      <select bind:value={member} disabled={pending}>
        <option value="family">Whole family</option>
        {#each people as person (person.id)}<option value={person.id}>{person['name']}</option
          >{/each}
      </select>
    </label>
    {#if connected}
      <p>Connected: {calendars.find((item) => item.id === connected)?.name ?? connected}</p>
      <button type="button" disabled={pending} onclick={() => saveCalendar(true)}
        >Disconnect calendar</button
      >
    {/if}
    <button type="button" disabled={pending} onclick={loadCalendars}>Load Google calendars</button>
    <label
      >Choose a calendar
      <select bind:value={calendar} disabled={pending}>
        <option value="">Select a calendar</option>
        {#each calendars as item (item.id)}<option value={item.id}
            >{item.name}{item.writable ? '' : ' (read only)'}</option
          >{/each}
        <option value="new">Create a calendar</option>
      </select>
    </label>
    {#if calendar === 'new'}<label
        >Calendar name <input bind:value={calendarName} maxlength="100" /></label
      >{/if}
    <button
      type="button"
      disabled={pending || !calendar || (calendar === 'new' && !calendarName.trim())}
      onclick={() => saveCalendar()}>Save calendar</button
    >
  {:else}
    {#if section === 'Rewards'}
      <label class="check">
        <input
          type="checkbox"
          checked={rewardsVisible}
          disabled={pending}
          onchange={(event) => {
            const visible = event.currentTarget.checked;
            void run(async () => {
              await invoke({ action: 'visibility', visible });
              return 'Visibility saved.';
            });
          }}
        />
        Show rewards in Chores
      </label>
    {/if}
    {#each rows[section].filter((row) => row.active !== false) as row (row.id)}
      <div class="record">
        <span
          >{row['title'] ?? row['name']}{section === 'Inventory'
            ? ` · ${row['quantity']} ${row['unit']}`
            : ''}</span
        >
        {#if section === 'Inventory' && low(row)}
          <span>{row['staple'] && !row['quantity'] ? 'Staple out of stock' : 'Low stock'}</span>
          <button type="button" disabled={pending} onclick={() => grocery(row)}
            >Add to Grocery</button
          >
        {/if}
        <button
          type="button"
          disabled={pending}
          aria-label={`Edit ${row['title'] ?? row['name']}`}
          onclick={() => edit(row)}>Edit</button
        >
      </div>
    {:else}
      <p>
        No {section === 'Inventory'
          ? 'items'
          : section === 'Family'
            ? 'people'
            : section.toLowerCase()} yet.
      </p>
    {/each}
    <form
      onsubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <fieldset disabled={pending}>
        <legend>{id ? 'Edit entry' : 'Add entry'}</legend>
        <label
          >{section === 'Family' ? 'Name' : 'Title'}
          <input required bind:value={title} maxlength="120" /></label
        >
        {#if section === 'Chores' || section === 'Routines' || section === 'Rewards'}
          {#if section === 'Routines'}
            <label
              >Assigned to <select
                value={assignees[0] ?? ''}
                onchange={(event) => (assignees = [event.currentTarget.value])}
                required
              >
                <option value="">Choose a person</option>
                {#each people as person (person.id)}<option value={person.id}
                    >{person['name']}</option
                  >{/each}
              </select></label
            >
          {:else}
            <fieldset>
              <legend
                >{section === 'Rewards'
                  ? 'Eligible kids (empty means all kids)'
                  : 'Assigned to'}</legend
              >
              {#if section === 'Chores'}
                <label class="check"
                  ><input type="checkbox" bind:group={assignees} value="*" /> Whole family</label
                >
              {/if}
              {#each people.filter((person) => section !== 'Rewards' || person['isKid']) as person (person.id)}
                <label class="check"
                  ><input type="checkbox" bind:group={assignees} value={person.id} />
                  {person['name']}</label
                >
              {/each}
            </fieldset>
          {/if}
          <label
            >{section === 'Rewards' ? 'Star cost' : 'Stars earned'}
            <input type="number" min="0" max="10000" required bind:value={stars} /></label
          >
        {/if}
        {#if section === 'Chores' || section === 'Routines'}
          {#if section === 'Chores'}<label
              >Start date <input type="date" required bind:value={starts} /></label
            >{/if}
          <label
            >Time of day <select bind:value={when}>
              {#if section === 'Chores'}<option value="any">Any time</option>{/if}
              <option value="morning">Morning</option><option value="afternoon">Afternoon</option
              ><option value="evening">Evening</option>
            </select></label
          >
          <label
            >Repeat <select bind:value={schedule}>
              {#if section === 'Chores'}<option value="once">Once</option>{/if}
              <option value="daily">Every day</option><option value="weekly"
                >Selected weekdays</option
              >
              {#if preserved}<option value="custom">Keep existing schedule</option>{/if}
            </select></label
          >
          {#if schedule === 'weekly'}
            <fieldset class="choices">
              <legend>Weekdays</legend>
              {#each days as [value, name] (value)}<label class="check"
                  ><input type="checkbox" bind:group={weekdays} {value} /> {name}</label
                >{/each}
            </fieldset>
          {/if}
        {/if}
        {#if section === 'Inventory'}
          <label
            >Quantity <input
              type="number"
              min="0"
              step="any"
              required
              bind:value={quantity}
            /></label
          >
          <label
            >Unit <input
              required
              maxlength="40"
              placeholder="e.g. cartons"
              bind:value={unit}
            /></label
          >
          <label
            >Replacement level <input
              type="number"
              min="0"
              step="any"
              required
              bind:value={level}
            /></label
          >
          <label class="check"><input type="checkbox" bind:checked={staple} /> Kitchen staple</label
          >
        {/if}
        {#if section === 'Family'}
          <label
            >Color <select bind:value={color}>
              {#each PERSON_COLORS as value (value)}<option {value}>{value}</option>{/each}
            </select></label
          >
          <label class="check"><input type="checkbox" bind:checked={isKid} /> Child</label>
        {/if}
        {#if section === 'Family' || section === 'Routines'}
          <label>Display order <input type="number" min="0" required bind:value={order} /></label>
        {/if}
        <div class="actions">
          <button type="submit">Save</button>
          {#if id && rows[section].some((row) => row.id === id)}
            <button type="button" onclick={() => edit()}>Cancel edit</button>
            <button type="button" onclick={() => save(true)}>Archive</button>
          {/if}
        </div>
      </fieldset>
    </form>
  {/if}
  <p role={failed ? 'alert' : 'status'}>{status}</p>
</section>

<style>
  .embedded {
    margin-block-start: var(--s-1);
  }
  .household {
    flex: none;
    overflow-wrap: anywhere;
    font-size: var(--t-xs);
    background: var(--surface);
    border: 1px solid var(--hairline);
    border-radius: var(--r-card);
    padding: var(--card-padding);
    display: grid;
    gap: var(--s-2);
  }
  .household.embedded {
    border: 0;
    padding: 0;
  }
  h2,
  p {
    margin: 0;
  }
  fieldset {
    display: grid;
    gap: var(--s-2);
    min-inline-size: 0;
    border: 0;
    padding: 0;
    margin: 0;
  }
  legend {
    font-weight: 700;
    margin-block-end: var(--s-1);
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
  }
  label {
    display: grid;
    gap: var(--s-1);
  }
  .check {
    display: flex;
    align-items: center;
  }
  input[type='checkbox'] {
    inline-size: var(--hit);
    block-size: var(--hit);
    margin: 0;
    accent-color: var(--accent);
  }
  .record,
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--s-1);
  }
  :is(input, select, button) {
    font: inherit;
    color: inherit;
  }
  :is(input, select, button):not([type='checkbox']) {
    background: var(--surface);
    border: 1px solid var(--hairline);
    border-radius: var(--r-chip);
    padding-inline: var(--s-1);
    min-block-size: var(--hit);
    min-inline-size: var(--hit);
    max-inline-size: 100%;
  }
</style>
