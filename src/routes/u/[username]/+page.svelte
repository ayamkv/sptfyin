<script>
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';
	import * as AlertDialog from '$lib/components/ui/alert-dialog';
	import QrDrawer from '$lib/components/home/qr-drawer.svelte';
	import { generateQrDataUrl } from '$lib/qr';
	import { formatNumber, localizeDate } from '$lib/utils';
	import { formatShortUrlParts, getSpotifyTypeMeta, parseSpotifyUrl } from '$lib/spotify';

	const { data } = $props();

	let profile = $derived(data.profile);
	let stats = $derived(data.stats);
	let links = $derived(data.links || []);
	let isOwner = $derived(data.isOwner);

	let searchQuery = $state('');
	let selectedType = $state('all');
	let errorOpen = $state(false);
	let errorTitle = $state('');
	let errorDescription = $state('');

	const TYPE_FILTERS = [
		{ id: 'all', label: 'all' },
		{ id: 'track', label: 'tracks' },
		{ id: 'playlist', label: 'playlists' },
		{ id: 'album', label: 'albums' },
		{ id: 'artist', label: 'artists' },
		{ id: 'show', label: 'podcasts' }
	];

	let availableTypes = $derived.by(() => {
		const counts = { all: links.length };
		for (const link of links) {
			const { type } = parseSpotifyUrl(link.from);
			counts[type] = (counts[type] || 0) + 1;
		}
		return TYPE_FILTERS.filter((filter) => filter.id === 'all' || (counts[filter.id] || 0) > 0).map(
			(filter) => ({
				...filter,
				count: counts[filter.id] || 0
			})
		);
	});

	let filteredLinks = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return links.filter((link) => {
			const { type } = parseSpotifyUrl(link.from);
			if (selectedType !== 'all' && type !== selectedType) return false;
			if (!q) return true;
			const parts = formatShortUrlParts(link);
			return (
				parts.display.toLowerCase().includes(q) ||
				String(link.metaTitle || '')
					.toLowerCase()
					.includes(q) ||
				String(link.from || '')
					.toLowerCase()
					.includes(q)
			);
		});
	});

	function formatJoinedDate(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
	}

	async function copyText(text, successTitle, successDesc) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(successTitle, { description: successDesc });
		} catch (err) {
			console.error('[Public Profile] Copy failed:', err);
			errorTitle = 'could not copy link';
			errorDescription = 'your browser blocked clipboard access. please copy the link manually.';
			errorOpen = true;
		}
	}

	async function shareProfile() {
		const profileUrl = `https://sptfy.in/u/${profile.username}`;
		if (typeof navigator !== 'undefined' && navigator.share) {
			try {
				await navigator.share({
					title: `${profile.name} (@${profile.username}) on sptfy.in`,
					url: profileUrl
				});
				return;
			} catch (err) {
				if (err?.name === 'AbortError') return;
			}
		}
		await copyText(profileUrl, 'profile link copied!', profileUrl);
	}
</script>

<svelte:head>
	<title>@{profile.username} - sptfy.in</title>
	<meta
		name="description"
		content="{profile.name}'s Spotify links on sptfy.in — {stats.totalLinks} curated short links."
	/>
	<meta property="og:title" content="{profile.name} (@{profile.username}) - sptfy.in" />
	<meta
		property="og:description"
		content="{profile.name}'s Spotify links on sptfy.in — {stats.totalLinks} curated short links."
	/>
	<meta property="og:image" content={profile.avatarUrl} />
	<meta property="og:type" content="profile" />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<div class="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-3.5 py-5 sm:px-4 md:py-8">
	<!-- Profile Hero Panel -->
	<section
		class="rd-squircle rd-shadow-panel relative overflow-hidden rounded-2xl border border-border bg-card p-5 md:p-7"
	>
		<div class="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
			<div class="flex items-center gap-4">
				<div
					class="rd-squircle rd-shadow-raised h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-border bg-rd-chip sm:h-20 sm:w-20"
				>
					<img
						src={profile.avatarUrl}
						alt="{profile.name} avatar"
						class="h-full w-full object-cover"
						width="80"
						height="80"
					/>
				</div>

				<div class="min-w-0">
					<div class="flex flex-wrap items-center gap-2">
						<h1
							class="ss03 truncate font-jak-display text-2xl font-black tracking-tight text-primary sm:text-3xl"
						>
							{profile.name}
						</h1>
						{#if isOwner}
							<span
								class="rd-squircle inline-flex items-center rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary"
							>
								you
							</span>
						{/if}
					</div>
					<p class="mt-0.5 text-sm font-medium text-rd-muted">@{profile.username}</p>

					<div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-rd-muted">
						{#if formatJoinedDate(profile.joinedAt)}
							<span class="inline-flex items-center gap-1">
								<iconify-icon icon="lucide:calendar" width="13"></iconify-icon>
								joined {formatJoinedDate(profile.joinedAt)}
							</span>
						{/if}
						{#if profile.spotifyId}
							<span>·</span>
							<a
								href={`https://open.spotify.com/user/${encodeURIComponent(profile.spotifyId)}`}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1 font-semibold text-primary no-underline transition hover:underline hover:outline-none"
							>
								<iconify-icon icon="simple-icons:spotify" width="12"></iconify-icon>
								<span>spotify</span>
							</a>
						{/if}
					</div>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
				<div class="flex items-center gap-2">
					<span
						class="rd-squircle rd-shadow-lift inline-flex items-center gap-1 rounded-full bg-rd-yellow px-3 py-1 text-xs font-extrabold text-rd-on-accent"
					>
						<iconify-icon icon="lucide:link-2" width="13"></iconify-icon>
						{stats.totalLinks}
						{stats.totalLinks === 1 ? 'link' : 'links'}
					</span>
					<span
						class="rd-squircle rd-shadow-inset inline-flex items-center gap-1 rounded-full border border-border bg-rd-chip px-3 py-1 text-xs font-bold text-rd-ink-soft"
					>
						<iconify-icon icon="lucide:bar-chart-2" width="13"></iconify-icon>
						{stats.totalClicks > 0 ? `${formatNumber(stats.totalClicks)} clicks` : '0 clicks'}
					</span>
				</div>

				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={shareProfile}
						class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3 text-xs font-semibold text-secondary-foreground transition"
					>
						<iconify-icon icon="lucide:share-2" width="14"></iconify-icon>
						<span>share</span>
					</button>
					{#if isOwner}
						<a
							href="/@/dash/links"
							class="rd-squircle rd-shadow-submit inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-rd-on-accent no-underline transition hover:outline-none hover:brightness-105"
						>
							<iconify-icon icon="lucide:sliders-horizontal" width="14"></iconify-icon>
							<span>manage links</span>
						</a>
					{/if}
				</div>
			</div>
		</div>
	</section>

	<!-- Filter & Search Bar -->
	{#if links.length > 0}
		<section
			class="rd-squircle rd-shadow-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between"
		>
			<div class="flex flex-wrap items-center gap-1.5">
				{#each availableTypes as filter (filter.id)}
					<button
						type="button"
						onclick={() => (selectedType = filter.id)}
						class="rd-squircle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition {selectedType ===
						filter.id
							? 'rd-tab-active'
							: 'rd-tab-inactive'}"
					>
						<span>{filter.label}</span>
						<span class="text-[10px] opacity-70">{filter.count}</span>
					</button>
				{/each}
			</div>

			<div
				class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-9 items-center gap-2 rounded-xl border border-border bg-background/20 px-3 sm:w-56"
			>
				<iconify-icon icon="lucide:search" width="14" class="text-rd-muted"></iconify-icon>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder="search links..."
					aria-label="search profile links"
					class="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
				/>
			</div>
		</section>
	{/if}

	<!-- Links Grid -->
	<section class="flex-1">
		{#if links.length === 0}
			<div
				class="rd-squircle rd-shadow-panel flex flex-col items-center justify-center rounded-2xl border border-border bg-card px-6 py-14 text-center"
			>
				<div
					class="rd-squircle rd-shadow-inset mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rd-chip text-rd-muted"
				>
					<iconify-icon icon="lucide:music-2" width="26"></iconify-icon>
				</div>
				<h2 class="ss03 font-jak-display text-lg font-extrabold text-foreground">no links yet</h2>
				<p class="mt-1 max-w-xs text-xs text-rd-muted">
					@{profile.username} hasn't shared any Spotify short links here yet.
				</p>
				{#if isOwner}
					<a
						href="/@/dash/links"
						class="rd-squircle rd-shadow-submit mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-rd-on-accent no-underline transition hover:outline-none hover:brightness-105"
					>
						<iconify-icon icon="lucide:plus" width="15"></iconify-icon>
						<span>create your first link</span>
					</a>
				{/if}
			</div>
		{:else if filteredLinks.length === 0}
			<div
				class="rd-squircle rd-shadow-panel flex flex-col items-center justify-center rounded-2xl border border-border bg-card px-6 py-10 text-center"
			>
				<p class="text-sm font-semibold text-foreground">no matching links</p>
				<p class="mt-1 text-xs text-rd-muted">try clearing your search or switching filters.</p>
				<button
					type="button"
					onclick={() => {
						searchQuery = '';
						selectedType = 'all';
					}}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset mt-3 rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 text-xs font-semibold text-secondary-foreground"
				>
					reset filters
				</button>
			</div>
		{:else}
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				{#each filteredLinks as link (link.id)}
					{@const short = formatShortUrlParts(link)}
					{@const meta = getSpotifyTypeMeta(link.from)}
					{@const qrUrl = generateQrDataUrl(short.href)}
					<article
						class="rd-squircle rd-shadow-panel flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-border bg-card p-4 transition hover:border-secondary/60"
					>
						<div class="flex items-center gap-3">
							<div
								class="rd-squircle rd-shadow-raised h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-rd-chip"
							>
								{#if link.metaImage}
									<img
										src={link.metaImage}
										alt={link.metaTitle || short.slug}
										class="h-full w-full object-cover"
										loading="lazy"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center text-rd-muted">
										<iconify-icon icon={meta.icon} width="20"></iconify-icon>
									</div>
								{/if}
							</div>

							<div class="min-w-0 flex-1">
								<p
									class="truncate text-sm font-bold text-foreground"
									title={link.metaTitle || short.slug}
								>
									{link.metaTitle || short.slug}
								</p>
								<div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-rd-muted">
									<span class="inline-flex items-center gap-1 font-semibold text-primary">
										<span class="inline-block h-1.5 w-1.5 rounded-full bg-primary"></span>
										{meta.label}
									</span>
									{#if link.created}
										<span>·</span>
										<span class="tabular-nums">{localizeDate(link.created, true)}</span>
									{/if}
								</div>
							</div>

							<a
								href={`/${encodeURIComponent(short.slug)}/s`}
								class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex shrink-0 items-center gap-1 rounded-lg bg-rd-chip px-2 py-1 text-[11px] font-bold tabular-nums text-rd-ink-soft no-underline transition hover:text-primary hover:outline-none"
								title="{link.utm_view || 0} clicks — view analytics"
							>
								<iconify-icon icon="lucide:bar-chart-2" width="12" class="text-primary"
								></iconify-icon>
								{link.utm_view ? formatNumber(link.utm_view) : '0'}
							</a>
						</div>

						<a
							href={`/${encodeURIComponent(short.slug)}`}
							target="_blank"
							rel="noopener noreferrer"
							class="rd-shadow-inset block truncate rounded-xl bg-background/45 px-3 py-2 font-mono text-xs font-semibold text-foreground no-underline transition hover:text-primary hover:outline-none"
							title={short.display}
						>
							<span class="text-rd-muted">{short.host}/</span><span class="text-primary"
								>{short.slug}</span
							>
						</a>

						<div class="flex items-center justify-between gap-2">
							<div class="flex items-center gap-1.5">
								<button
									type="button"
									onclick={() => copyText(short.href, 'copied!', short.display)}
									class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rd-chip text-secondary-foreground transition hover:text-foreground"
									aria-label="copy {short.display}"
									title="Copy link"
								>
									<iconify-icon icon="lucide:copy" width="14"></iconify-icon>
								</button>

								<QrDrawer
									{qrUrl}
									shortIdDisplay={short.slug}
									iconWidth="15"
									triggerClass="rd-squircle rd-shadow-raised hover:rd-shadow-inset h-8 w-8 rounded-xl bg-rd-chip p-0 text-secondary-foreground"
								/>

								<a
									href={`/${encodeURIComponent(short.slug)}/s`}
									class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rd-chip text-secondary-foreground no-underline transition hover:text-primary hover:outline-none"
									title="view link stats"
									aria-label="view stats for {short.display}"
								>
									<iconify-icon icon="lucide:bar-chart-2" width="14"></iconify-icon>
								</a>
							</div>

							<a
								href={`/${encodeURIComponent(short.slug)}`}
								target="_blank"
								rel="noopener noreferrer"
								class="rd-squircle rd-shadow-submit inline-flex h-8 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-bold text-rd-on-accent no-underline transition hover:outline-none hover:brightness-105"
							>
								<span>open</span>
								<iconify-icon icon="lucide:arrow-up-right" width="13"></iconify-icon>
							</a>
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Watermark Pill for Free Tier -->
	{#if !profile.isPro}
		<footer class="mt-2 flex justify-center">
			<a
				href="/"
				class="rd-squircle rd-shadow-inset inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-rd-muted no-underline transition hover:border-primary/40 hover:text-primary hover:outline-none"
			>
				<span>created with</span>
				<span class="ss03 font-jak-display font-black text-primary">sptfy.in</span>
				<span
					class="rd-squircle rounded-full bg-rd-yellow px-2 py-0.5 text-[10px] font-extrabold text-rd-on-accent"
				>
					free
				</span>
			</a>
		</footer>
	{/if}
</div>

<AlertDialog.Root bind:open={errorOpen}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<div class="m-auto flex min-h-[72px] w-[72px] items-center justify-center">
				<iconify-icon icon="fluent-emoji:crying-cat" width="64"></iconify-icon>
			</div>
			<AlertDialog.Title class="text-center">{errorTitle}</AlertDialog.Title>
			<AlertDialog.Description class="text-center">{errorDescription}</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Action class="min-w-full font-semibold" onclick={() => (errorOpen = false)}>
				okay, got it
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
