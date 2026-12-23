<script>
	import { onMount, untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';
	import { MAX_LINK_PAGES, PAGE_SIZE, recentPage } from './recent-pages';
	import { formatShortUrlParts } from '$lib/spotify';
	import { localizeDate } from '$lib/utils';

	const NOTE_PAGE = MAX_LINK_PAGES + 1;

	const { data } = $props();
	let records = $state(untrack(() => data.records ?? []));
	let currentPage = $state(1);
	let actualTotalPages = $state(untrack(() => data.totalPages ?? (data.hasNext ? 2 : 1)));
	let hasHiddenPages = $derived(actualTotalPages > MAX_LINK_PAGES);
	let visibleTotalPages = $derived(hasHiddenPages ? NOTE_PAGE : actualTotalPages);
	let hiddenPageCount = $derived(Math.max(0, actualTotalPages - MAX_LINK_PAGES));
	let isNotePage = $derived(currentPage === NOTE_PAGE && hasHiddenPages);
	let pendingPage = $state(untrack(() => (data.pending ? 1 : null)));
	let failedPage = $state(untrack(() => (data.hasError ? 1 : null)));
	let isLoading = $derived(pendingPage !== null);
	let showSkeleton = $derived(isLoading && !records.length && !isNotePage);
	let rows = $derived(
		showSkeleton ? Array.from({ length: PAGE_SIZE }, (_, i) => data.preview?.[i]) : records
	);

	onMount(() => {
		if (data.pending) data.pending.then((result) => applyPage(1, result));
	});

	function applyPage(page, result) {
		pendingPage = null;
		if (result.hasError) {
			failedPage = page;
			return;
		}
		// Links may have been deleted since the first page supplied the count.
		if (page > 1 && !result.records.length) {
			actualTotalPages = page - 1;
			if (currentPage >= page) fetchData(page - 1);
			return;
		}
		records = result.records;
		if (result.totalPages) actualTotalPages = result.totalPages;
		else if (result.hasNext) actualTotalPages = Math.min(MAX_LINK_PAGES, page + 1);
		else actualTotalPages = page;
		currentPage = page;
	}

	function preloadPage(page) {
		if (isLoading || page < 1 || page > Math.min(MAX_LINK_PAGES, actualTotalPages)) return;
		if (navigator.connection?.saveData) return;
		recentPage(page);
	}

	async function fetchData(page) {
		if (isLoading || page < 1 || page > visibleTotalPages) return;
		failedPage = null;
		if (page === NOTE_PAGE) {
			currentPage = page;
			return;
		}

		pendingPage = page;
		const result = recentPage(page);
		applyPage(page, result.pending ? await result.pending : result);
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
	<title>recent links - sptfy.in</title>
	<meta name="description" content="view recently created short links on sptfy.in" />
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
				<h1 class="ss03 font-jak-display text-2xl font-black tracking-tight text-primary">
					recent links
				</h1>
				<p class="mt-0.5 text-xs text-rd-muted">latest shortened spotify urls</p>
			</div>
			<a
				href="/@/top"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center gap-1.5 rounded-xl bg-rd-chip px-3 text-xs font-semibold text-rd-ink-soft no-underline transition hover:text-rd-yellow hover:outline-none"
			>
				<iconify-icon icon="lucide:flame" width="13" class="text-rd-yellow"></iconify-icon>
				<span>top links</span>
			</a>
		</header>

		{#if failedPage && !records.length}
			<div
				class="rd-shadow-inset flex flex-col items-center gap-3 rounded-xl bg-background/45 px-4 py-10 text-center"
			>
				<p class="text-sm font-medium text-error">failed to load recent links.</p>
				<button
					type="button"
					onclick={() => fetchData(failedPage)}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-xl bg-rd-chip px-4 py-2 text-xs font-semibold text-foreground"
				>
					try again
				</button>
			</div>
		{:else if isNotePage}
			<div
				class="rd-shadow-inset space-y-3 rounded-xl bg-background/45 p-4 text-center text-xs text-rd-muted"
			>
				<pre class="overflow-x-auto text-center text-[11px] leading-none text-rd-ink-soft">
				a@@@@a
        a@@@@@@@@@@@@a
      a@@@@@@by@@@@@@@@a
    a@@@@@S@C@E@S@W@@@@@@a
    @@@@@@@@@@@@@@@@@@@@@@
     `@@@@@@`\\//'@@@@@@'
          ,,  ||  ,, S.C.E.S.W.
         /(-\ || /.)m
    ,---' /`-'||`-'\ `----,
   /( )__))   ||   ((,==( )\
_ /_//___\\ __|| ___\\ __\\ ____
    ``    `` /MM\   ''   '' </pre>
				<p class="leading-relaxed">
					woah hold your horses, pal. there are
					<span class="font-bold text-primary">{actualTotalPages}</span>
					recent pages total, with
					<span class="font-bold text-primary">{hiddenPageCount}</span> older pages past this point.
					we cap link browsing at 25 pages so this feed stays fast.
				</p>
				<p class="text-[11px] opacity-75">ascii art by Stephen C.E.S. Wilson (S.C.E.S.W.)</p>
			</div>
		{:else if rows.length > 0}
			<div
				aria-busy={isLoading}
				class="rd-shadow-inset flex flex-col rounded-xl bg-background/45 px-3 py-1"
			>
				{#each rows as item, index (item ? item.id || item.id_url : index)}
					<div
						class="flex items-center justify-between gap-3 border-b border-border/40 py-2.5 last:border-0"
					>
						{#if item}
							{@const short = formatShortUrlParts(item)}
							<div class="min-w-0 flex-1">
								<a
									href={short.href}
									target="_blank"
									rel="noopener noreferrer"
									class="block truncate font-mono text-xs font-semibold text-foreground no-underline transition hover:text-primary hover:outline-none sm:text-sm"
									title={short.display}
								>
									<span class="text-rd-muted">{short.host}/</span><span class="text-primary"
										>{short.slug}</span
									>
								</a>
								<div class="mt-0.5 text-[11px] tabular-nums text-rd-muted">
									{localizeDate(item.created, true)}
								</div>
							</div>

							<div class="flex shrink-0 items-center gap-1.5">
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
						{:else}
							<div aria-hidden="true" class="min-w-0 flex-1 motion-safe:animate-pulse">
								<div class="flex h-[1lh] items-center text-xs sm:text-sm">
									<div
										class="h-2.5 max-w-full rounded-md bg-secondary sm:h-3"
										style:width={`${[7.5, 9, 8, 10][index % 4]}rem`}
									></div>
								</div>
								<div class="mt-0.5 flex h-[1lh] items-center text-[11px]">
									<div class="h-2 w-11 rounded-md bg-secondary/70"></div>
								</div>
							</div>
							<div
								aria-hidden="true"
								class="flex shrink-0 items-center gap-1.5 motion-safe:animate-pulse"
							>
								<div class="size-8 rounded-lg bg-rd-chip"></div>
								<div class="size-8 rounded-lg bg-rd-chip"></div>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{:else}
			<p
				class="rd-shadow-inset rounded-xl bg-background/45 py-10 text-center text-xs text-rd-muted"
			>
				no links have been created yet.
			</p>
		{/if}

		{#if rows.length || isNotePage}
			<div class="flex items-center justify-between pt-1 text-xs text-rd-muted">
				<button
					type="button"
					onclick={() => fetchData(currentPage - 1)}
					onpointerenter={() => preloadPage(currentPage - 1)}
					onfocus={() => preloadPage(currentPage - 1)}
					disabled={isLoading || currentPage === 1}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center rounded-xl bg-rd-chip px-3 font-semibold text-foreground transition disabled:cursor-not-allowed disabled:opacity-40"
				>
					← prev
				</button>
				<span role="status" class="min-w-0 truncate px-1 tabular-nums">
					{#if failedPage}
						<button type="button" class="text-error underline" onclick={() => fetchData(failedPage)}
							>retry page {failedPage}</button
						>
					{:else if showSkeleton}
						fresh links incoming~
					{:else if isLoading}
						loading page {pendingPage}…
					{:else}
						page {currentPage} / {visibleTotalPages}
					{/if}
				</span>
				<button
					type="button"
					onclick={() => fetchData(currentPage + 1)}
					onpointerenter={() => preloadPage(currentPage + 1)}
					onfocus={() => preloadPage(currentPage + 1)}
					disabled={isLoading || currentPage === visibleTotalPages}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center rounded-xl bg-rd-chip px-3 font-semibold text-foreground transition disabled:cursor-not-allowed disabled:opacity-40"
				>
					next →
				</button>
			</div>
		{/if}
	</section>
</div>
