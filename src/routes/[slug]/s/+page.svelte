<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';

	import * as Dialog from '$lib/components/ui/dialog';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { downloadQrImage, generateQrDataUrl } from '$lib/qr';
	import { formatShortUrlParts, getSpotifyTypeMeta } from '$lib/spotify';
	import { localizeDate } from '$lib/utils';

	const { data } = $props();

	const VIEW_MODE_KEY = 'sptfyin_stats_view_mode';

	let slug = $derived(data.slug);
	let short = $derived(formatShortUrlParts({ id_url: data.slug, subdomain: data.subdomain }));
	let typeMeta = $derived(getSpotifyTypeMeta(data.from));
	let utmView = $derived(Number(data.utmView || 0));
	let analytics = $derived(data.analytics || []);
	let pagination = $derived(
		data.pagination || { page: 1, perPage: 10, totalItems: analytics.length, totalPages: 1 }
	);
	let breakdowns = $derived(
		data.breakdowns || {
			sampleSize: 0,
			mobileSharePct: 0,
			topCountry: null,
			topBrowser: null,
			countries: [],
			browsers: [],
			os: []
		}
	);
	let destinationMeta = $derived(data.destinationMeta || null);
	let qrUrl = $derived(generateQrDataUrl(short.href));

	let viewMode = $state('detailed');
	let copiedHero = $state(false);
	let shareModalOpen = $state(false);
	let infoTipOpen = $state(false);
	let qrLoaded = $state(false);
	let qrReady = $derived(qrLoaded || Boolean(qrUrl?.startsWith('data:')));
	let copyResetTimer;

	let rangeStart = $derived(
		pagination.totalItems === 0 ? 0 : (pagination.page - 1) * pagination.perPage + 1
	);
	let rangeEnd = $derived(Math.min(pagination.totalItems, rangeStart + analytics.length - 1));

	onMount(() => {
		const saved = localStorage.getItem(VIEW_MODE_KEY);
		if (saved === 'detailed' || saved === 'compact') {
			viewMode = saved;
		} else if (window.innerWidth < 520) {
			viewMode = 'compact';
		}

		const closeTip = () => {
			infoTipOpen = false;
		};
		window.addEventListener('click', closeTip);
		return () => {
			window.removeEventListener('click', closeTip);
			clearTimeout(copyResetTimer);
		};
	});

	function setViewMode(nextMode) {
		viewMode = nextMode;
		try {
			localStorage.setItem(VIEW_MODE_KEY, nextMode);
		} catch {
			// Ignore storage quota errors
		}
	}

	function formatCreatedDate(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	}

	function formatRelativeTime(iso) {
		if (!iso) return '—';
		const ts = new Date(iso).getTime();
		if (Number.isNaN(ts)) return '—';
		const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
		if (diffSec < 60) return 'just now';
		const diffMin = Math.floor(diffSec / 60);
		if (diffMin < 60) return `${diffMin}m ago`;
		const diffHr = Math.floor(diffMin / 60);
		if (diffHr < 24) return `${diffHr}h ago`;
		const diffDay = Math.floor(diffHr / 24);
		if (diffDay < 30) return `${diffDay}d ago`;
		return localizeDate(iso, true);
	}

	function cleanDestUrl(raw) {
		if (!raw) return '';
		return String(raw).replace(/^https?:\/\//i, '');
	}

	async function copyShortUrl() {
		try {
			await navigator.clipboard.writeText(short.href);
			copiedHero = true;
			clearTimeout(copyResetTimer);
			copyResetTimer = setTimeout(() => {
				copiedHero = false;
			}, 1400);
			toast.success('copied to clipboard', { description: short.display });
		} catch (err) {
			console.error('[Stats] Failed to copy short URL:', err);
			toast.error('could not copy link');
		}
	}

	async function shareStatsPage() {
		const statsUrl =
			typeof window !== 'undefined' ? window.location.href : `https://sptfy.in/${slug}/s`;
		if (typeof navigator !== 'undefined' && navigator.share) {
			try {
				await navigator.share({
					title: `stats for ${short.display} - sptfy.in`,
					url: statsUrl
				});
				return;
			} catch (err) {
				if (err?.name === 'AbortError') return;
			}
		}
		try {
			await navigator.clipboard.writeText(statsUrl);
			toast.success('stats link copied', { description: statsUrl.replace(/^https?:\/\//i, '') });
		} catch (err) {
			console.error('[Stats] Failed to share/copy stats URL:', err);
			toast.error('could not copy stats link');
		}
	}

	async function handleDownloadQr() {
		try {
			await downloadQrImage(qrUrl, `sptfyin_qr_${slug}`);
			toast.success('qr code downloaded', { description: `sptfyin_qr_${slug}.png` });
		} catch (err) {
			console.error('[Stats] QR download failed:', err);
			toast.error('download failed');
		}
	}

	async function goToPage(nextPage) {
		if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === pagination.page) return;
		const isMock = $page.url.searchParams.get('mock') === '1';
		const mockPart = isMock ? '&mock=1' : '';
		await goto(`/${encodeURIComponent(slug)}/s?page=${nextPage}${mockPart}`, {
			noScroll: true,
			keepFocus: true
		});
	}
</script>

<svelte:head>
	<title>stats for {short.display} - sptfy.in</title>
	<meta
		name="description"
		content="Live click analytics for {short.display} on sptfy.in — {utmView.toLocaleString()} all-time clicks."
	/>
</svelte:head>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-4 px-3.5 py-5 sm:px-4 md:py-7">
	<!-- Hero Card: Subtle Meta Top-Left + 3 Compact Icon-Only Actions Top-Right -->
	<header
		class="rd-squircle rd-shadow-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
	>
		<div class="flex items-center justify-between gap-3">
			<div class="flex min-w-0 items-center gap-2 text-xs font-semibold text-rd-muted">
				<span class="inline-flex items-center gap-1.5 text-primary">
					<iconify-icon icon={typeMeta.icon} width="14" class="block shrink-0"></iconify-icon>
					<span>{typeMeta.label}</span>
				</span>
				{#if formatCreatedDate(data.created)}
					<span>·</span>
					<span class="truncate">{formatCreatedDate(data.created)}</span>
				{/if}
			</div>

			<!-- 3 Compact Icon-Only Actions: Copy, Merged Share + QR Modal, Open -->
			<div class="flex shrink-0 items-center gap-1.5">
				<button
					type="button"
					onclick={copyShortUrl}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rd-chip text-foreground transition hover:text-primary"
					title="Copy short link"
					aria-label="Copy short link"
				>
					<iconify-icon
						icon={copiedHero ? 'lucide:check' : 'lucide:copy'}
						width="16"
						class={copiedHero ? 'text-primary' : ''}
					></iconify-icon>
				</button>

				<button
					type="button"
					onclick={() => (shareModalOpen = true)}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rd-chip text-foreground transition hover:text-primary"
					title="Share & QR code"
					aria-label="Share and QR code"
				>
					<iconify-icon icon="lucide:qr-code" width="16"></iconify-icon>
				</button>

				<a
					href={short.href}
					target="_blank"
					rel="noopener noreferrer"
					class="rd-squircle rd-shadow-submit inline-flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-rd-on-accent no-underline transition hover:outline-none hover:brightness-105"
					title="Open short link"
					aria-label="Open short link"
				>
					<iconify-icon icon="lucide:arrow-up-right" width="17"></iconify-icon>
				</a>
			</div>
		</div>

		<h1
			class="ss03 break-all font-jak-display text-2xl font-black tracking-tight text-foreground sm:text-3xl"
		>
			<span class="text-rd-muted">{short.host}/</span><span class="text-primary">{short.slug}</span>
		</h1>

		{#if data.from}
			<a
				href={data.from}
				target="_blank"
				rel="noopener noreferrer"
				class="rd-squircle rd-shadow-inset flex max-w-full items-center gap-3 self-start rounded-xl bg-background/45 px-3 py-2 no-underline transition hover:bg-background/60 hover:outline-none"
			>
				<div class="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-rd-chip">
					{#if destinationMeta?.thumbnailUrl}
						<img
							src={destinationMeta.thumbnailUrl}
							alt={destinationMeta.title || 'Spotify artwork'}
							class="h-full w-full object-cover"
						/>
					{:else}
						<div class="flex h-full w-full items-center justify-center text-primary">
							<iconify-icon icon={typeMeta.icon} width="16"></iconify-icon>
						</div>
					{/if}
				</div>
				<div class="min-w-0">
					{#if destinationMeta?.title}
						<p class="truncate text-xs font-bold text-foreground">{destinationMeta.title}</p>
					{/if}
					<p class="truncate text-[11px] text-rd-muted">{cleanDestUrl(data.from)}</p>
				</div>
			</a>
		{/if}
	</header>

	<!-- 4 KPI Cards -->
	<section class="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Link summary metrics">
		<div
			class="rd-squircle rd-shadow-panel flex flex-col gap-1 rounded-2xl border border-border bg-card p-4"
		>
			<span class="text-xs font-medium text-rd-muted">all-time clicks</span>
			<span class="font-jak-display text-2xl font-black tabular-nums text-rd-yellow">
				{utmView.toLocaleString()}
			</span>
			<span class="text-[11px] text-rd-muted">total redirects</span>
		</div>

		<div
			class="rd-squircle rd-shadow-panel flex flex-col gap-1 rounded-2xl border border-border bg-card p-4"
		>
			<span class="text-xs font-medium text-rd-muted">logged events</span>
			<span class="font-jak-display text-2xl font-black tabular-nums text-primary">
				{pagination.totalItems.toLocaleString()}
			</span>
			<span class="text-[11px] text-rd-muted">detailed click logs</span>
		</div>

		<div
			class="rd-squircle rd-shadow-panel flex flex-col gap-1 rounded-2xl border border-border bg-card p-4"
		>
			<span class="text-xs font-medium text-rd-muted">top country</span>
			{#if breakdowns.topCountry}
				<div class="flex items-center gap-2 text-base font-extrabold text-foreground">
					<iconify-icon
						icon={`flag:${breakdowns.topCountry.flagCode}-4x3`}
						width="18"
						class="block shrink-0 rounded-[2px]"
					></iconify-icon>
					<span class="truncate">{breakdowns.topCountry.label}</span>
				</div>
				<span class="text-[11px] tabular-nums text-rd-muted">
					{breakdowns.topCountry.pct}% of recent clicks
				</span>
			{:else}
				<span class="text-lg font-bold text-rd-muted">—</span>
				<span class="text-[11px] text-rd-muted">no data yet</span>
			{/if}
		</div>

		<div
			class="rd-squircle rd-shadow-panel flex flex-col gap-1 rounded-2xl border border-border bg-card p-4"
		>
			<span class="text-xs font-medium text-rd-muted">top platform</span>
			{#if breakdowns.topBrowser}
				<div class="flex items-center gap-2 text-base font-extrabold text-foreground">
					<iconify-icon icon={breakdowns.topBrowser.icon} width="16" class="block shrink-0"
					></iconify-icon>
					<span class="truncate">{breakdowns.topBrowser.label}</span>
				</div>
				<span class="text-[11px] tabular-nums text-rd-muted">
					{breakdowns.mobileSharePct}% mobile traffic
				</span>
			{:else}
				<span class="text-lg font-bold text-rd-muted">—</span>
				<span class="text-[11px] text-rd-muted">no data yet</span>
			{/if}
		</div>
	</section>

	<!-- 3 Breakdown Panels -->
	{#if breakdowns.sampleSize > 0}
		<section class="grid grid-cols-1 gap-3 md:grid-cols-3" aria-label="Traffic breakdowns">
			<div
				class="rd-squircle rd-shadow-panel flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4"
			>
				<h2 class="text-xs font-bold text-foreground">top countries</h2>
				<div class="flex flex-col gap-2.5">
					{#each breakdowns.countries as item (item.key)}
						<div class="flex flex-col gap-1">
							<div class="flex items-center justify-between gap-2 text-xs">
								<span class="inline-flex min-w-0 items-center gap-2 font-medium text-rd-ink-soft">
									<iconify-icon
										icon={`flag:${item.flagCode}-4x3`}
										width="16"
										class="block shrink-0 rounded-[2px]"
									></iconify-icon>
									<span class="truncate">{item.label}</span>
								</span>
								<span class="shrink-0 tabular-nums text-rd-muted">{item.count}</span>
							</div>
							<div class="rd-shadow-inset h-1.5 overflow-hidden rounded-full bg-background/50">
								<div class="h-full rounded-full bg-primary" style={`width: ${item.barPct}%;`}></div>
							</div>
						</div>
					{/each}
				</div>
			</div>

			<div
				class="rd-squircle rd-shadow-panel flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4"
			>
				<h2 class="text-xs font-bold text-foreground">browsers</h2>
				<div class="flex flex-col gap-2.5">
					{#each breakdowns.browsers as item (item.key)}
						<div class="flex flex-col gap-1">
							<div class="flex items-center justify-between gap-2 text-xs">
								<span class="inline-flex min-w-0 items-center gap-2 font-medium text-rd-ink-soft">
									<iconify-icon icon={item.icon} width="15" class="block shrink-0"></iconify-icon>
									<span class="truncate">{item.label}</span>
								</span>
								<span class="shrink-0 tabular-nums text-rd-muted">{item.pct}%</span>
							</div>
							<div class="rd-shadow-inset h-1.5 overflow-hidden rounded-full bg-background/50">
								<div
									class="h-full rounded-full bg-rd-yellow"
									style={`width: ${item.barPct}%;`}
								></div>
							</div>
						</div>
					{/each}
				</div>
			</div>

			<div
				class="rd-squircle rd-shadow-panel flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4"
			>
				<h2 class="text-xs font-bold text-foreground">operating systems</h2>
				<div class="flex flex-col gap-2.5">
					{#each breakdowns.os as item (item.key)}
						<div class="flex flex-col gap-1">
							<div class="flex items-center justify-between gap-2 text-xs">
								<span class="inline-flex min-w-0 items-center gap-2 font-medium text-rd-ink-soft">
									<iconify-icon icon={item.icon} width="15" class="block shrink-0"></iconify-icon>
									<span class="truncate">{item.label}</span>
								</span>
								<span class="shrink-0 tabular-nums text-rd-muted">{item.pct}%</span>
							</div>
							<div class="rd-shadow-inset h-1.5 overflow-hidden rounded-full bg-background/50">
								<div
									class="h-full rounded-full bg-indigo-400"
									style={`width: ${item.barPct}%;`}
								></div>
							</div>
						</div>
					{/each}
				</div>
			</div>
		</section>
	{/if}

	<!-- Recent Click Events Table (tooltip icon hides description; borderless icons) -->
	<section
		class="rd-squircle rd-shadow-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
	>
		<div class="flex flex-wrap items-center justify-between gap-2.5">
			<div class="flex items-center gap-1.5">
				<h2 class="text-sm font-bold text-foreground">recent click events</h2>

				<div class="group relative inline-flex items-center">
					<button
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							infoTipOpen = !infoTipOpen;
						}}
						aria-label="About recent click events"
						aria-expanded={infoTipOpen}
						class="inline-flex h-6 w-6 items-center justify-center rounded-full text-rd-muted transition hover:bg-secondary/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
					>
						<iconify-icon icon="lucide:info" width="14" class="block"></iconify-icon>
					</button>
					<div
						role="tooltip"
						class="rd-squircle rd-shadow-panel pointer-events-none absolute left-0 top-full z-20 mt-2 w-60 max-w-[calc(100vw-4rem)] rounded-xl border border-border bg-popover px-3 py-2 text-xs font-medium leading-relaxed text-rd-ink-soft shadow-xl transition-opacity duration-150 {infoTipOpen
							? 'opacity-100'
							: 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}"
					>
						recent redirects with server-parsed country, browser, and OS. hover any flag or icon for
						full details.
					</div>
				</div>
			</div>

			<div
				class="rd-shadow-inset inline-flex items-center gap-1 rounded-xl bg-background/45 p-1"
				role="group"
				aria-label="Event table view mode"
			>
				<button
					type="button"
					onclick={() => setViewMode('detailed')}
					class="rd-squircle rounded-lg px-2.5 py-1 text-xs font-semibold transition {viewMode ===
					'detailed'
						? 'rd-shadow-raised bg-rd-chip text-primary'
						: 'text-rd-muted hover:text-foreground'}"
				>
					detailed
				</button>
				<button
					type="button"
					onclick={() => setViewMode('compact')}
					class="rd-squircle rounded-lg px-2.5 py-1 text-xs font-semibold transition {viewMode ===
					'compact'
						? 'rd-shadow-raised bg-rd-chip text-primary'
						: 'text-rd-muted hover:text-foreground'}"
				>
					icon-only
				</button>
			</div>
		</div>

		<div class="rd-shadow-inset overflow-x-auto rounded-xl bg-background/45 px-2 py-1">
			<table class="w-full border-collapse text-xs sm:text-sm">
				<thead>
					{#if viewMode === 'detailed'}
						<tr class="border-b border-border/70 text-left text-[11px] font-semibold text-rd-muted">
							<th class="px-2.5 py-2.5">country</th>
							<th class="px-2.5 py-2.5">browser</th>
							<th class="px-2.5 py-2.5">os</th>
							<th class="px-2.5 py-2.5 text-right">time</th>
						</tr>
					{:else}
						<tr class="border-b border-border/70 text-left text-[11px] font-semibold text-rd-muted">
							<th class="px-2.5 py-2.5">client</th>
							<th class="px-2.5 py-2.5 text-right">time</th>
						</tr>
					{/if}
				</thead>
				<tbody>
					{#if analytics.length === 0}
						<tr>
							<td
								colspan={viewMode === 'detailed' ? 4 : 2}
								class="px-4 py-10 text-center text-xs text-rd-muted"
							>
								no click events recorded yet — share this link to start seeing activity.
							</td>
						</tr>
					{:else if viewMode === 'detailed'}
						{#each analytics as ev (ev.id)}
							<tr class="border-b border-border/40 last:border-b-0 hover:bg-white/[0.02]">
								<td class="px-2.5 py-2.5">
									<span
										class="inline-flex items-center gap-2 font-medium text-foreground"
										title={ev.countryCode
											? `${ev.countryLabel} (${ev.countryCode})`
											: ev.countryLabel}
									>
										<iconify-icon
											icon={`flag:${ev.flagCode}-4x3`}
											width="18"
											class="block shrink-0 rounded-[2px]"
										></iconify-icon>
										<span>{ev.countryLabel}</span>
										{#if ev.countryCode}
											<span class="text-[11px] text-rd-muted">{ev.countryCode}</span>
										{/if}
									</span>
								</td>
								<td class="px-2.5 py-2.5">
									<span class="inline-flex items-center gap-2 font-medium text-foreground">
										<iconify-icon icon={ev.browserIcon} width="16" class="block shrink-0"
										></iconify-icon>
										<span>{ev.browserName}</span>
									</span>
								</td>
								<td class="px-2.5 py-2.5">
									<span class="inline-flex items-center gap-2 font-medium text-foreground">
										<iconify-icon icon={ev.osIcon} width="16" class="block shrink-0"></iconify-icon>
										<span>{ev.osName}</span>
									</span>
								</td>
								<td
									class="px-2.5 py-2.5 text-right tabular-nums text-rd-muted"
									title={ev.created ? new Date(ev.created).toLocaleString() : ''}
								>
									{formatRelativeTime(ev.created)}
								</td>
							</tr>
						{/each}
					{:else}
						{#each analytics as ev (ev.id)}
							<tr class="border-b border-border/40 last:border-b-0 hover:bg-white/[0.02]">
								<td class="px-2.5 py-2.5">
									<div class="inline-flex items-center gap-3.5">
										<span
											class="inline-flex items-center"
											title={ev.countryCode
												? `${ev.countryLabel} (${ev.countryCode})`
												: ev.countryLabel}
											aria-label={ev.countryLabel}
										>
											<iconify-icon
												icon={`flag:${ev.flagCode}-4x3`}
												width="18"
												class="block shrink-0 rounded-[2px]"
											></iconify-icon>
										</span>
										<span
											class="inline-flex items-center"
											title={`Browser: ${ev.browserName}`}
											aria-label={ev.browserName}
										>
											<iconify-icon icon={ev.browserIcon} width="17" class="block shrink-0"
											></iconify-icon>
										</span>
										<span
											class="inline-flex items-center"
											title={`OS: ${ev.osName}`}
											aria-label={ev.osName}
										>
											<iconify-icon icon={ev.osIcon} width="17" class="block shrink-0"
											></iconify-icon>
										</span>
									</div>
								</td>
								<td
									class="px-2.5 py-2.5 text-right tabular-nums text-rd-muted"
									title={ev.created ? new Date(ev.created).toLocaleString() : ''}
								>
									{formatRelativeTime(ev.created)}
								</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>

		{#if pagination.totalItems > 0}
			<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-rd-muted">
				<button
					type="button"
					disabled={pagination.page <= 1}
					onclick={() => goToPage(pagination.page - 1)}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center gap-1 rounded-xl bg-rd-chip px-3 font-semibold text-foreground transition disabled:cursor-not-allowed disabled:opacity-40"
				>
					<span>← prev</span>
				</button>

				<span class="tabular-nums">
					page {pagination.page} of {pagination.totalPages} · showing {rangeStart}–{rangeEnd} of {pagination.totalItems.toLocaleString()}
					events
				</span>

				<button
					type="button"
					disabled={pagination.page >= pagination.totalPages}
					onclick={() => goToPage(pagination.page + 1)}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center gap-1 rounded-xl bg-rd-chip px-3 font-semibold text-foreground transition disabled:cursor-not-allowed disabled:opacity-40"
				>
					<span>next →</span>
				</button>
			</div>
		{/if}
	</section>
</div>

<!-- Merged Share & QR Code Modal -->
<Dialog.Root bind:open={shareModalOpen}>
	<Dialog.Content
		class="rd-squircle rd-shadow-panel max-w-[340px] rounded-2xl border border-border bg-card p-5"
	>
		<Dialog.Header>
			<Dialog.Title class="ss03 font-jak-display text-base font-black text-foreground">
				share &amp; qr code
			</Dialog.Title>
			<Dialog.Description class="text-xs text-rd-muted">
				scan the code or share the public analytics link
			</Dialog.Description>
		</Dialog.Header>

		<div class="flex flex-col items-center gap-3.5 pt-2">
			<div
				class="relative flex h-[200px] w-[200px] items-center justify-center rounded-2xl bg-white p-3 shadow-lg"
			>
				<img
					src={qrUrl}
					alt={`QR code for ${short.display}`}
					class="h-full w-full rounded-lg object-contain"
					onload={() => (qrLoaded = true)}
				/>
				{#if !qrReady}
					<Skeleton class="absolute inset-0 h-[200px] w-[200px] rounded-2xl" />
				{/if}
			</div>

			<div
				class="rd-shadow-inset w-full truncate rounded-xl bg-background/50 px-3 py-2 text-center font-mono text-xs font-semibold"
			>
				<span class="text-rd-muted">{short.host}/</span><span class="text-primary"
					>{short.slug}</span
				>
			</div>

			<div class="grid w-full grid-cols-2 gap-2">
				<button
					type="button"
					onclick={handleDownloadQr}
					class="rd-squircle rd-shadow-submit inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-rd-on-accent transition hover:brightness-105"
				>
					<iconify-icon icon="lucide:download" width="14"></iconify-icon>
					<span>download qr</span>
				</button>

				<button
					type="button"
					onclick={shareStatsPage}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-rd-chip px-3 text-xs font-semibold text-foreground transition"
				>
					<iconify-icon icon="lucide:share-2" width="14"></iconify-icon>
					<span>share stats</span>
				</button>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
