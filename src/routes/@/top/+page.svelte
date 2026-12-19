<script>
	import { onMount, untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { getTopLinks } from '$lib/pocketbase';
	import { formatShortUrlParts } from '$lib/spotify';
	import { formatNumber } from '$lib/utils';

	const { data } = $props();
	let records = $state(untrack(() => data.records ?? []));
	let isLoading = $state(untrack(() => Boolean(data.pending)));
	let hasError = $state(untrack(() => data.hasError));
	onMount(() => {
		data.pending?.then((result) => {
			records = result.records;

			hasError = result.hasError;
			isLoading = false;
		});
	});

	async function retryFetch() {
		isLoading = true;
		try {
			const response = await getTopLinks();
			records = response.items || [];
			hasError = false;
		} catch {
			hasError = true;
		} finally {
			isLoading = false;
		}
	}

	function getRankClass(index) {
		if (index === 0) return 'text-rd-yellow';
		if (index === 1) return 'text-zinc-200';
		if (index === 2) return 'text-orange-400';
		return 'text-rd-muted';
	}

	async function copyShort(item) {
		const short = formatShortUrlParts(item);
		try {
			await navigator.clipboard.writeText(short.href);
			toast.success('copied to clipboard', { description: short.display });
		} catch {
			toast.error('could not copy link');
		}
	}
</script>

<svelte:head>
	<title>top links - sptfy.in</title>
	<meta name="description" content="view the most clicked short links on sptfy.in" />
</svelte:head>

<div
	class="mx-auto flex min-h-full w-full max-w-2xl flex-1 flex-col justify-center px-3.5 py-6 sm:px-4 md:py-8"
	data-vaul-drawer-wrapper
>
	<section
		class="rd-squircle rd-shadow-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
	>
		<header class="flex items-start justify-between gap-3">
			<div>
				<h1 class="ss03 font-jak-display text-2xl font-black tracking-tight text-rd-yellow">
					top links
				</h1>
				<p class="mt-0.5 text-xs text-rd-muted">most clicked short links of all time</p>
			</div>
			<a
				href="/@/recent"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center gap-1.5 rounded-xl bg-rd-chip px-3 text-xs font-semibold text-rd-ink-soft no-underline transition hover:text-primary hover:outline-none"
			>
				<iconify-icon icon="lucide:history" width="13" class="text-primary"></iconify-icon>
				<span>recent</span>
			</a>
		</header>

		{#if isLoading}
			<div class="rd-shadow-inset flex flex-col rounded-xl bg-background/45 px-3 py-1">
				{#each Array(10) as _, idx (idx)}
					<div
						class="flex items-center justify-between border-b border-border/40 py-3 last:border-0"
					>
						<div class="mr-4 flex min-w-0 flex-1 items-center gap-3">
							<Skeleton class="h-4 w-7" />
							<Skeleton class="h-4 w-44 max-w-full" />
						</div>
						<Skeleton class="h-4 w-16" />
					</div>
				{/each}
			</div>
			<p class="text-center text-xs text-rd-muted">loading top links~</p>
		{:else if hasError}
			<div
				class="rd-shadow-inset flex flex-col items-center gap-3 rounded-xl bg-background/45 px-4 py-10 text-center"
			>
				<p class="text-sm font-medium text-error">failed to load top links.</p>
				<button
					type="button"
					onclick={retryFetch}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-xl bg-rd-chip px-4 py-2 text-xs font-semibold text-foreground"
				>
					try again
				</button>
			</div>
		{:else if records.length > 0}
			<div class="rd-shadow-inset flex flex-col rounded-xl bg-background/45 px-3 py-1">
				{#each records as item, i (item.id || item.id_url || i)}
					{@const short = formatShortUrlParts(item)}
					<div
						class="flex items-center justify-between gap-3 border-b border-border/40 py-2.5 last:border-0"
					>
						<div class="flex min-w-0 flex-1 items-center gap-3">
							<span
								class="w-7 shrink-0 text-center text-xs font-extrabold tabular-nums {getRankClass(
									i
								)}"
							>
								#{i + 1}
							</span>
							<a
								href={short.href}
								target="_blank"
								rel="noopener noreferrer"
								class="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-foreground no-underline transition hover:text-primary hover:outline-none sm:text-sm"
								title={short.display}
							>
								<span class="text-rd-muted">{short.host}/</span><span class="text-foreground"
									>{short.slug}</span
								>
							</a>
						</div>

						<div class="flex shrink-0 items-center gap-2">
							<span
								class="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold tabular-nums text-primary"
								title={`${item.utm_view || 0} clicks`}
							>
								{formatNumber(item.utm_view)}
							</span>

							<button
								type="button"
								onclick={() => copyShort(item)}
								class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft transition hover:text-foreground"
								title="Copy link"
								aria-label="Copy {short.display}"
							>
								<iconify-icon icon="lucide:copy" width="14"></iconify-icon>
							</button>

							<a
								href={`/${encodeURIComponent(short.slug)}/s`}
								class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft no-underline transition hover:text-primary hover:outline-none"
								title="View analytics"
								aria-label="View stats for {short.display}"
							>
								<iconify-icon icon="lucide:bar-chart-2" width="14"></iconify-icon>
							</a>
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<p
				class="rd-shadow-inset rounded-xl bg-background/45 py-10 text-center text-xs text-rd-muted"
			>
				no links with clicks yet.
			</p>
		{/if}
	</section>
</div>
