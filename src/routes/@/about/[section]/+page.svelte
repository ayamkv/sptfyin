<script>
	import { ABOUT_SECTION_COMPONENTS } from '$lib/about/section-components';
	import { ABOUT_SECTIONS } from '$lib/about/sections';

	/** @type {import('./$types').PageProps} */
	let { data } = $props();

	const Section = $derived(ABOUT_SECTION_COMPONENTS[data.section]);
	const sectionMeta = $derived(ABOUT_SECTIONS.find((item) => item.id === data.section));
</script>

<svelte:head>
	<title>{sectionMeta?.label ? `${sectionMeta.label} - sptfy.in` : 'about - sptfy.in'}</title>
</svelte:head>

<div class="prose prose-sm prose-gray max-w-none dark:prose-invert sm:prose-base">
	{#if Section}
		<Section />
	{/if}
</div>
