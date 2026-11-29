<script lang="ts">
  import Card from '../atoms/Card.svelte';
  import Text from '../atoms/Text.svelte';
  interface Props {
    title: string;
    id?: string;
    phone?: boolean;
  }

  let { title, id = 'ph-title', phone = false }: Props = $props();
</script>

<Card element="section" variant={phone ? 'phone' : 'board'} aria-labelledby={id}>
  <Text element="h1" variant={phone ? 'phone-title' : 'card-title'} {id}>{title}</Text>
  <Text element="p" variant={phone ? 'phone-body' : 'meta'}>This screen is still being built.</Text>
</Card>
