<script>
	import 'iconify-icon';
	import { page } from '$app/state';
	import { ABOUT_SECTIONS } from '$lib/about/sections';

	/**
	 * @typedef {Object} Props
	 * @property {import('svelte').Snippet} [children]
	 */

	/** @type {Props} */
	let { children } = $props();

	const navItems = ABOUT_SECTIONS;
</script>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-4 px-3.5 py-5 sm:px-4 md:py-8">
	<div class="grid grid-cols-1 items-start gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
		<!-- Responsive Section Navigation: wrapped tactile tabs on mobile, sticky rail on md+ -->
		<nav aria-label="About sections" class="flex flex-wrap gap-2 md:sticky md:top-6 md:flex-col">
			{#each navItems as nav (nav.id)}
				{@const active = page.url.pathname === nav.href}
				<a
					href={nav.href}
					aria-current={active ? 'page' : undefined}
					class="rd-squircle inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold no-underline transition hover:outline-none md:w-full md:px-3.5 md:py-2.5 md:text-sm {active
						? 'rd-tab-active text-primary'
						: 'rd-tab-inactive text-rd-ink-soft hover:text-foreground'}"
				>
					<iconify-icon icon={nav.icon} width="16" class="block shrink-0"></iconify-icon>
					<span>{nav.label}</span>
				</a>
			{/each}
		</nav>

		<!-- Content Article Panel -->
		<article
			class="about-article rd-squircle rd-shadow-panel min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-7"
		>
			{@render children?.()}
		</article>
	</div>
</div>

<style>
	.about-article :global(.prose) {
		max-width: 65ch;
	}
	.about-article :global(.prose h1),
	.about-article :global(.prose h2) {
		letter-spacing: -0.02em;
	}
	/* Strip default typography backtick pseudo-elements around inline code */
	.about-article :global(.prose code::before),
	.about-article :global(.prose code::after) {
		content: none;
	}
	.about-article :global(.prose :not(pre) > code) {
		font-weight: 600;
		font-size: 0.85em;
		padding: 0.15rem 0.4rem;
		border-radius: 0.45rem;
		background-color: hsl(var(--background) / 0.65);
		color: hsl(var(--primary));
		box-shadow:
			inset 1px 2px 3px 1px #09071177,
			0.1px 1px 1.2px 0 #3e385866;
	}
	.about-article :global(.prose table) {
		border-collapse: collapse;
		border-spacing: 0;
		width: 100%;
		border-radius: 0.75rem;
		overflow: hidden;
		border: 1px solid hsl(var(--border));
	}
	.about-article :global(.prose th),
	.about-article :global(.prose td) {
		border: 1px solid hsl(var(--border));
		padding: 0.65rem 0.75rem;
	}
	.about-article :global(.prose th) {
		background-color: hsl(var(--background) / 0.5);
		font-weight: 600;
	}
</style>
