<script lang="ts">
  import Tab, { type FollowLink, type TabOption } from '../molecules/Tab.svelte';

  interface Props {
    options: readonly TabOption[];
    selected: string;
    inert?: boolean;
    follow?: FollowLink;
  }

  let { options, selected, inert = false, follow }: Props = $props();
</script>

<nav class="tabbar" aria-label="Screens" {inert}>
  {#each options as option (option.path)}
    <Tab {option} current={option.path === selected} {follow} phone />
  {/each}
</nav>

<style>
  .tabbar {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    background: var(--surface);
    box-shadow: var(--shadow-tabbar);
    /* The home indicator's inset on a Home Screen iPhone. */
    padding: var(--s-1) var(--s-1) max(var(--s-1), env(safe-area-inset-bottom));
  }
</style>
