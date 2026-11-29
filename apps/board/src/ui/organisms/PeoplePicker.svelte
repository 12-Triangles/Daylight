<script lang="ts">
  import { colorOf, type Member } from '../../app/home-logic';
  import PersonPill from '../molecules/PersonPill.svelte';

  interface Props {
    members: readonly (Member & { id: string })[];
    label: string;
    field?: boolean;
    phone?: boolean;
    pressed: (memberId: string) => boolean;
    ontoggle: (memberId: string) => void;
  }

  let { members, label, field = false, phone = false, pressed, ontoggle }: Props = $props();
</script>

<div class="people" data-field={field} data-phone={phone} role="group" aria-label={label}>
  {#each members as member (member.id)}
    <PersonPill
      name={member.name}
      color={colorOf(member.color)}
      pressed={pressed(member.memberId)}
      ontoggle={() => ontoggle(member.memberId)}
    />
  {/each}
</div>

<style>
  .people {
    display: flex;
    gap: var(--gap-col);
  }

  .people[data-phone='true'] {
    max-width: 100%;
    overflow-x: auto;
    gap: var(--s-1);
  }

  .people[data-field='true'] {
    flex-wrap: wrap;
    justify-content: var(--event-field-people-align, flex-end);
    gap: var(--event-field-people-gap, var(--gap-col));
    max-width: var(--event-field-max-width);
    overflow-x: var(--event-field-people-overflow);
  }

  .people::-webkit-scrollbar {
    display: none;
  }
</style>
