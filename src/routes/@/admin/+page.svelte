<script>
	import { SvelteMap } from 'svelte/reactivity';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';
	import * as Table from '$lib/components/ui/table';
	import * as AlertDialog from '$lib/components/ui/alert-dialog';
	import { AreaChart } from 'layerchart';
	import { curveCatmullRom } from 'd3-shape';
	import { scaleTime } from 'd3-scale';
	import { formatShortUrlParts, getSpotifyTypeMeta } from '$lib/spotify';

	const { data } = $props();

	const DAY_OPTIONS = [7, 30, 90, 0];
	const TABS = [
		{ id: 'overview', label: 'overview', icon: 'lucide:bar-chart-3' },
		{ id: 'users', label: 'users', icon: 'lucide:users' },
		{ id: 'moderation', label: 'moderation', icon: 'lucide:shield-alert' },
		{ id: 'health', label: 'health', icon: 'lucide:activity' }
	];

	const getInitialDays = () => data.initialDays ?? 30;
	const getInitialMetrics = () => data.initialMetrics ?? null;
	const getInitialLoadError = () => data.loadError ?? '';

	const rangeCache = new SvelteMap();
	if (getInitialMetrics()) {
		rangeCache.set(getInitialDays(), getInitialMetrics());
	}

	let activeTab = $state('overview');
	let selectedDays = $state(getInitialDays());
	let metrics = $state(getInitialMetrics());
	let isLoading = $state(false);
	let errorMessage = $state(getInitialLoadError());
	let activeController = null;

	// Users tab state
	let userQuery = $state('');
	let usersData = $state({ items: [], page: 1, totalPages: 1, totalItems: 0 });
	let usersLoading = $state(false);
	let usersLoaded = $state(false);
	let usersError = $state('');

	// Moderation tab state
	let linkQuery = $state('');
	let linksData = $state({ items: [], page: 1, totalPages: 1, totalItems: 0 });
	let linksLoading = $state(false);
	let linksLoaded = $state(false);
	let linksError = $state('');
	let linkToDelete = $state(null);
	let deleteConfirmOpen = $state(false);
	let deletingLink = $state(false);

	// Health tab state
	let healthData = $state(null);
	let healthLoading = $state(false);
	let healthError = $state('');

	let summary = $derived(
		metrics?.summary ?? {
			totalLinks: 0,
			linksCreatedInRange: 0,
			clicksInRange: 0,
			avgClicksPerLink: 0,
			totalUsers: 0,
			newUsersInRange: 0
		}
	);
	let aggregation = $derived(metrics?.aggregation ?? 'day');

	let linksByDay = $derived(metrics?.series?.linksByDay ?? []);
	let clicksByDay = $derived(metrics?.series?.clicksByDay ?? []);
	let linksChartData = $derived(
		linksByDay.map((item) => ({ date: parseBucketDate(item.date), count: item.count }))
	);
	let clicksChartData = $derived(
		clicksByDay.map((item) => ({ date: parseBucketDate(item.date), count: item.count }))
	);
	let countryBreakdown = $derived(metrics?.breakdowns?.countries ?? []);
	let browserBreakdown = $derived(metrics?.breakdowns?.browsers ?? []);
	let subdomainBreakdown = $derived(metrics?.breakdowns?.subdomains ?? []);
	let contentTypeBreakdown = $derived(metrics?.breakdowns?.contentTypes ?? []);
	let topLinks = $derived(metrics?.leaderboards?.topLinks ?? []);
	let topCreators = $derived(metrics?.leaderboards?.topCreators ?? []);

	let countryMax = $derived(getMaxCount(countryBreakdown));
	let browserMax = $derived(getMaxCount(browserBreakdown));
	let subdomainMax = $derived(getMaxCount(subdomainBreakdown));
	let contentTypeMax = $derived(getMaxCount(contentTypeBreakdown));

	async function loadMetrics(days, { refresh = false } = {}) {
		selectedDays = days;
		errorMessage = '';

		if (!refresh && rangeCache.has(days)) {
			metrics = rangeCache.get(days);
			return;
		}

		activeController?.abort();
		const controller = new AbortController();
		activeController = controller;
		isLoading = true;

		try {
			const query = refresh ? `?days=${days}&refresh=1` : `?days=${days}`;
			const response = await fetch(`/api/admin/metrics${query}`, {
				signal: controller.signal
			});

			if (!response.ok) {
				const body = await response.json().catch(() => null);
				throw new Error(body?.message || `Failed to load admin metrics (${response.status})`);
			}

			const payload = await response.json();
			rangeCache.set(days, payload);
			if (activeController === controller) {
				metrics = payload;
			}
		} catch (error) {
			if (error?.name === 'AbortError') return;
			console.error('[Admin Dashboard] Failed to refresh metrics', error);
			errorMessage =
				error instanceof Error ? error.message : 'Something went wrong while loading metrics.';
		} finally {
			if (activeController === controller) {
				isLoading = false;
				activeController = null;
			}
		}
	}

	async function loadUsers(page = 1) {
		usersLoading = true;
		usersError = '';
		try {
			const params = new URLSearchParams({ page: String(page), perPage: '20' });
			if (userQuery.trim()) params.set('q', userQuery.trim());
			const res = await fetch(`/api/admin/users?${params.toString()}`);
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(payload?.message || `Failed to load users (${res.status})`);
			usersData = payload;
			usersLoaded = true;
		} catch (err) {
			console.error('[Admin Dashboard] Failed to load users', err);
			usersError = err?.message || 'Failed to load users';
		} finally {
			usersLoading = false;
		}
	}

	async function loadModerationLinks(page = 1) {
		linksLoading = true;
		linksError = '';
		try {
			const params = new URLSearchParams({ page: String(page), perPage: '20' });
			if (linkQuery.trim()) params.set('q', linkQuery.trim());
			const res = await fetch(`/api/admin/links?${params.toString()}`);
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(payload?.message || `Failed to load links (${res.status})`);
			linksData = payload;
			linksLoaded = true;
		} catch (err) {
			console.error('[Admin Dashboard] Failed to load links', err);
			linksError = err?.message || 'Failed to load links';
		} finally {
			linksLoading = false;
		}
	}

	async function loadHealth() {
		healthLoading = true;
		healthError = '';
		try {
			const res = await fetch('/api/admin/health');
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(payload?.message || `Failed to load health (${res.status})`);
			healthData = payload;
		} catch (err) {
			console.error('[Admin Dashboard] Failed to load health', err);
			healthError = err?.message || 'Failed to load system health';
		} finally {
			healthLoading = false;
		}
	}

	function selectTab(tabId) {
		activeTab = tabId;
		if (tabId === 'users' && !usersLoaded && !usersLoading) {
			loadUsers(1);
		} else if (tabId === 'moderation' && !linksLoaded && !linksLoading) {
			loadModerationLinks(1);
		} else if (tabId === 'health' && !healthData && !healthLoading) {
			loadHealth();
		}
	}

	function promptDeleteLink(link) {
		linkToDelete = link;
		deleteConfirmOpen = true;
	}

	async function confirmDeleteLink() {
		if (!linkToDelete) return;
		deletingLink = true;
		try {
			const res = await fetch(`/api/admin/links/${encodeURIComponent(linkToDelete.id)}`, {
				method: 'DELETE'
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(payload?.message || 'Failed to delete link');

			linksData = {
				...linksData,
				items: linksData.items.filter((item) => item.id !== linkToDelete.id),
				totalItems: Math.max(0, (linksData.totalItems || 1) - 1)
			};
			rangeCache.clear();
			toast.success('link deleted', {
				description: `removed /${linkToDelete.id_url} and tombstoned edge cache.`
			});
			deleteConfirmOpen = false;
			linkToDelete = null;
		} catch (err) {
			console.error('[Admin Moderation] Delete failed:', err);
			toast.error(err?.message || 'Failed to delete link');
		} finally {
			deletingLink = false;
		}
	}

	function exportMetricsCsv() {
		if (!metrics) return;
		const rows = [
			['section', 'key', 'value', 'extra'],
			['summary', 'rangeDays', String(metrics.rangeDays ?? selectedDays), ''],
			['summary', 'totalLinks', String(summary.totalLinks), ''],
			['summary', 'linksCreatedInRange', String(summary.linksCreatedInRange), ''],
			['summary', 'clicksInRange', String(summary.clicksInRange), ''],
			['summary', 'avgClicksPerLink', String(summary.avgClicksPerLink), ''],
			['summary', 'totalUsers', String(summary.totalUsers ?? 0), ''],
			['summary', 'newUsersInRange', String(summary.newUsersInRange ?? 0), ''],
			...contentTypeBreakdown.map((item) => ['contentType', item.key, String(item.count), '']),
			...countryBreakdown.map((item) => ['country', item.key, String(item.count), '']),
			...browserBreakdown.map((item) => ['browser', item.key, String(item.count), '']),
			...subdomainBreakdown.map((item) => ['subdomain', item.key, String(item.count), '']),
			...topLinks.map((link) => ['topLink', link.id_url, String(link.utm_view), link.subdomain])
		];

		const csv = rows
			.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
			.join('\n');
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `sptfyin-admin-metrics-${selectedDays === 0 ? 'all' : `${selectedDays}d`}.csv`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
		toast.success('exported admin metrics csv');
	}

	function getMaxCount(items) {
		if (!Array.isArray(items) || items.length === 0) return 0;
		return items.reduce((max, item) => {
			const count = Number(item?.count ?? 0);
			return count > max ? count : max;
		}, 0);
	}

	function getBarWidth(value, max) {
		const safeValue = Number(value ?? 0);
		const safeMax = Number(max ?? 0);
		if (safeMax <= 0 || safeValue <= 0) return 0;
		return Math.max(4, Math.round((safeValue / safeMax) * 100));
	}

	function formatNumber(value) {
		const safe = Number(value ?? 0);
		return new Intl.NumberFormat().format(Number.isFinite(safe) ? safe : 0);
	}

	function formatPercentage(value, total) {
		const safeValue = Number(value ?? 0);
		const safeTotal = Number(total ?? 0);
		if (safeTotal <= 0 || safeValue <= 0) return '0%';
		return `${((safeValue / safeTotal) * 100).toFixed(1)}%`;
	}

	function parseBucketDate(value) {
		if (!value) return new Date();
		const weekMatch = value.match(/^(\d{4})-W(\d{2})$/);
		if (weekMatch) {
			const year = Number(weekMatch[1]);
			const week = Number(weekMatch[2]);
			const jan4 = new Date(Date.UTC(year, 0, 4));
			const dayOfWeek = jan4.getUTCDay() || 7;
			const offsetDays = 4 - dayOfWeek + 1 + (week - 1) * 7;
			return new Date(Date.UTC(year, 0, offsetDays));
		}
		if (/^\d{4}-\d{2}$/.test(value)) {
			const [year, month] = value.split('-');
			return new Date(Date.UTC(Number(year), Number(month) - 1, 1));
		}
		return new Date(value);
	}

	function formatGeneratedAt(iso) {
		if (!iso) return '';
		const parsed = new Date(iso);
		if (Number.isNaN(parsed.getTime())) return '';
		return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	}

	function formatShortDate(iso) {
		if (!iso) return '—';
		const parsed = new Date(iso);
		if (Number.isNaN(parsed.getTime())) return '—';
		return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	}

	function countryFlag(code) {
		if (!code || code.length !== 2) return '';
		return String.fromCodePoint(
			...code
				.toUpperCase()
				.split('')
				.map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
		);
	}

	function browserIcon(name) {
		const key = (name || '').toLowerCase();
		const icons = {
			chrome: 'logos:chrome',
			'mobile chrome': 'logos:chrome',
			chromium: 'logos:chrome',
			firefox: 'logos:firefox',
			safari: 'logos:safari',
			'mobile safari': 'logos:safari',
			edge: 'logos:microsoft-edge',
			opera: 'logos:opera',
			'samsung internet': 'simple-icons:samsung',
			instagram: 'mdi:instagram',
			facebook: 'mdi:facebook',
			unknown: 'mdi:web'
		};
		return icons[key] || 'mdi:web';
	}
</script>

<svelte:head>
	<title>admin dashboard - sptfy.in</title>
	<meta name="description" content="Internal admin metrics and operations dashboard" />
</svelte:head>

<div class="container mx-auto flex min-h-[96vh] flex-col gap-5 px-4 pb-24 pt-6 md:pb-10">
	<!-- Header -->
	<header
		class="rd-squircle rd-shadow-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 lg:flex-row lg:items-center lg:justify-between"
	>
		<div>
			<div class="flex flex-wrap items-center gap-2.5">
				<h1
					class="ss03 font-jak-display text-2xl font-black tracking-tight text-primary md:text-3xl"
				>
					admin dashboard
				</h1>
				<span
					class="rd-squircle rd-shadow-lift inline-flex -rotate-2 items-center rounded-full bg-rd-yellow px-2.5 py-0.5 text-[11px] font-extrabold text-rd-on-accent"
				>
					internal
				</span>
			</div>
			<p class="mt-1 text-xs text-rd-muted md:text-sm">
				overview of link activity, user growth, link moderation, and system health.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			{#each TABS as tab (tab.id)}
				<button
					type="button"
					onclick={() => selectTab(tab.id)}
					class="rd-squircle inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition {activeTab ===
					tab.id
						? 'rd-tab-active'
						: 'rd-tab-inactive'}"
				>
					<iconify-icon icon={tab.icon} width="14"></iconify-icon>
					<span>{tab.label}</span>
				</button>
			{/each}
		</div>
	</header>

	{#if activeTab === 'overview'}
		<!-- Range + Export Toolbar -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-1.5">
				{#each DAY_OPTIONS as days (days)}
					<button
						type="button"
						onclick={() => loadMetrics(days)}
						class="rd-squircle h-9 rounded-xl px-3 text-xs font-semibold transition {selectedDays ===
						days
							? 'rd-tab-active'
							: 'rd-tab-inactive'}"
					>
						{days === 0 ? 'all time' : `${days} days`}
					</button>
				{/each}
			</div>

			<div class="flex flex-wrap items-center gap-2">
				{#if metrics?.generatedAt}
					<span class="text-xs text-rd-muted">
						updated {formatGeneratedAt(metrics.generatedAt)}{metrics.cached ? ' (cached)' : ''}
					</span>
				{/if}
				<button
					type="button"
					onclick={exportMetricsCsv}
					disabled={!metrics}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3 text-xs font-semibold text-secondary-foreground transition disabled:opacity-50"
				>
					<iconify-icon icon="lucide:download" width="14"></iconify-icon>
					<span>export csv</span>
				</button>
				<button
					type="button"
					onclick={() => loadMetrics(selectedDays, { refresh: true })}
					disabled={isLoading}
					class="rd-squircle rd-shadow-submit inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-rd-on-accent transition hover:brightness-105 disabled:opacity-50"
				>
					<iconify-icon icon="lucide:refresh-cw" width="13" class={isLoading ? 'animate-spin' : ''}
					></iconify-icon>
					<span>{isLoading ? 'refreshing...' : 'refresh'}</span>
				</button>
			</div>
		</div>

		{#if errorMessage}
			<div
				class="rd-squircle rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-error"
				role="alert"
			>
				{errorMessage}
			</div>
		{/if}

		<!-- KPI Summary Grid -->
		<div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
			<div class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-4">
				<p class="text-xs font-medium text-rd-muted">total links</p>
				<p class="ss03 mt-2 font-jak-display text-2xl font-black text-foreground">
					{formatNumber(summary.totalLinks)}
				</p>
			</div>
			<div class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-4">
				<p class="text-xs font-medium text-rd-muted">links in range</p>
				<p class="ss03 mt-2 font-jak-display text-2xl font-black text-primary">
					{formatNumber(summary.linksCreatedInRange)}
				</p>
			</div>
			<div class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-4">
				<p class="text-xs font-medium text-rd-muted">clicks in range</p>
				<p class="ss03 mt-2 font-jak-display text-2xl font-black text-foreground">
					{formatNumber(summary.clicksInRange)}
				</p>
			</div>
			<div class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-4">
				<p class="text-xs font-medium text-rd-muted">avg clicks / link</p>
				<p class="ss03 mt-2 font-jak-display text-2xl font-black text-foreground">
					{formatNumber(summary.avgClicksPerLink)}
				</p>
			</div>
			<div class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-4">
				<p class="text-xs font-medium text-rd-muted">total users</p>
				<p class="ss03 mt-2 font-jak-display text-2xl font-black text-foreground">
					{formatNumber(summary.totalUsers ?? 0)}
				</p>
			</div>
			<div class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-4">
				<p class="text-xs font-medium text-rd-muted">new users</p>
				<p class="ss03 mt-2 font-jak-display text-2xl font-black text-rd-yellow">
					{formatNumber(summary.newUsersInRange ?? 0)}
				</p>
			</div>
		</div>

		<!-- Charts -->
		<div class="grid gap-4 lg:grid-cols-2">
			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<div class="mb-4">
					<h2 class="ss03 font-jak-display text-base font-extrabold text-foreground">
						links created per {aggregation}
					</h2>
					<p class="text-xs text-rd-muted">
						{aggregation === 'day' ? 'daily' : aggregation === 'week' ? 'weekly' : 'monthly'} link creations
						in the selected range.
					</p>
				</div>
				{#if linksByDay.length === 0}
					<p class="text-xs text-rd-muted">no link creation data in this range yet.</p>
				{:else}
					<div class="h-52">
						<AreaChart
							data={linksChartData}
							x="date"
							y="count"
							xScale={scaleTime()}
							yDomain={[0, null]}
							yNice
							axis="x"
							props={{
								area: { curve: curveCatmullRom, class: 'fill-primary/30' },
								line: { curve: curveCatmullRom, class: 'stroke-primary' }
							}}
							tooltip={{ snapToDataX: true }}
						/>
					</div>
				{/if}
			</section>

			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<div class="mb-4">
					<h2 class="ss03 font-jak-display text-base font-extrabold text-foreground">
						clicks per {aggregation}
					</h2>
					<p class="text-xs text-rd-muted">
						{aggregation === 'day' ? 'daily' : aggregation === 'week' ? 'weekly' : 'monthly'} click traffic
						from analytics events.
					</p>
				</div>
				{#if clicksByDay.length === 0}
					<p class="text-xs text-rd-muted">no click events recorded in this range yet.</p>
				{:else}
					<div class="h-52">
						<AreaChart
							data={clicksChartData}
							x="date"
							y="count"
							xScale={scaleTime()}
							yDomain={[0, null]}
							yNice
							axis="x"
							props={{
								area: { curve: curveCatmullRom, class: 'fill-secondary/30' },
								line: { curve: curveCatmullRom, class: 'stroke-secondary' }
							}}
							tooltip={{ snapToDataX: true }}
						/>
					</div>
				{/if}
			</section>
		</div>

		<!-- Breakdowns (4-up on xl) -->
		<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<h2 class="ss03 mb-4 font-jak-display text-sm font-extrabold text-foreground">
					spotify content types
				</h2>
				<div class="max-h-[340px] space-y-3 overflow-y-auto">
					{#if contentTypeBreakdown.length === 0}
						<p class="text-xs text-rd-muted">no content breakdown yet.</p>
					{:else}
						{#each contentTypeBreakdown as item (item.key)}
							{@const meta = getSpotifyTypeMeta(item.key)}
							<div class="space-y-1">
								<div class="flex items-center justify-between text-xs">
									<span class="inline-flex items-center gap-1.5 font-medium">
										<iconify-icon icon={meta.icon} width="13" class="text-primary"></iconify-icon>
										{meta.label}
									</span>
									<span class="text-rd-muted">
										{formatNumber(item.count)} ({formatPercentage(
											item.count,
											summary.linksCreatedInRange
										)})
									</span>
								</div>
								<div class="rd-shadow-inset h-2 rounded-full bg-background/40">
									<div
										class="h-2 rounded-full bg-rd-yellow"
										style={`width: ${getBarWidth(item.count, contentTypeMax)}%`}
									></div>
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</section>

			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<h2 class="ss03 mb-4 font-jak-display text-sm font-extrabold text-foreground">
					country breakdown
				</h2>
				<div class="max-h-[340px] space-y-3 overflow-y-auto">
					{#if countryBreakdown.length === 0}
						<p class="text-xs text-rd-muted">no country data to show yet.</p>
					{:else}
						{#each countryBreakdown as item (item.key)}
							<div class="space-y-1">
								<div class="flex items-center justify-between text-xs">
									<span class="font-medium">{countryFlag(item.key)} {item.key}</span>
									<span class="text-rd-muted">
										{formatNumber(item.count)} ({formatPercentage(
											item.count,
											summary.clicksInRange
										)})
									</span>
								</div>
								<div class="rd-shadow-inset h-2 rounded-full bg-background/40">
									<div
										class="h-2 rounded-full bg-primary/80"
										style={`width: ${getBarWidth(item.count, countryMax)}%`}
									></div>
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</section>

			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<h2 class="ss03 mb-4 font-jak-display text-sm font-extrabold text-foreground">
					browser breakdown
				</h2>
				<div class="max-h-[340px] space-y-3 overflow-y-auto">
					{#if browserBreakdown.length === 0}
						<p class="text-xs text-rd-muted">no browser data to show yet.</p>
					{:else}
						{#each browserBreakdown as item (item.key)}
							<div class="space-y-1">
								<div class="flex items-center justify-between text-xs">
									<span class="flex items-center gap-1.5 font-medium">
										<iconify-icon icon={browserIcon(item.key)} width="14" height="14"
										></iconify-icon>
										{item.key}
									</span>
									<span class="text-rd-muted">
										{formatNumber(item.count)} ({formatPercentage(
											item.count,
											summary.clicksInRange
										)})
									</span>
								</div>
								<div class="rd-shadow-inset h-2 rounded-full bg-background/40">
									<div
										class="h-2 rounded-full bg-secondary"
										style={`width: ${getBarWidth(item.count, browserMax)}%`}
									></div>
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</section>

			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<h2 class="ss03 mb-4 font-jak-display text-sm font-extrabold text-foreground">
					subdomain breakdown
				</h2>
				<div class="max-h-[340px] space-y-3 overflow-y-auto">
					{#if subdomainBreakdown.length === 0}
						<p class="text-xs text-rd-muted">no subdomain activity in this range yet.</p>
					{:else}
						{#each subdomainBreakdown as item (item.key)}
							<div class="space-y-1">
								<div class="flex items-center justify-between text-xs">
									<span class="font-medium">{item.key}</span>
									<span class="text-rd-muted">
										{formatNumber(item.count)} ({formatPercentage(
											item.count,
											summary.linksCreatedInRange
										)})
									</span>
								</div>
								<div class="rd-shadow-inset h-2 rounded-full bg-background/40">
									<div
										class="h-2 rounded-full bg-primary/70"
										style={`width: ${getBarWidth(item.count, subdomainMax)}%`}
									></div>
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</section>
		</div>

		<!-- Leaderboards -->
		<div class="grid gap-4 xl:grid-cols-2">
			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<div class="mb-3">
					<h2 class="ss03 font-jak-display text-base font-extrabold text-foreground">top links</h2>
					<p class="text-xs text-rd-muted">most clicked short links overall.</p>
				</div>
				{#if topLinks.length === 0}
					<p class="text-xs text-rd-muted">no links available yet.</p>
				{:else}
					<div class="overflow-x-auto">
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head>slug</Table.Head>
									<Table.Head>subdomain</Table.Head>
									<Table.Head class="text-right">clicks</Table.Head>
									<Table.Head class="text-right">stats</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each topLinks as link (link.id)}
									<Table.Row>
										<Table.Cell class="font-semibold text-primary">{link.id_url}</Table.Cell>
										<Table.Cell class="text-xs text-rd-muted">{link.subdomain}</Table.Cell>
										<Table.Cell class="text-right font-semibold"
											>{formatNumber(link.utm_view)}</Table.Cell
										>
										<Table.Cell class="text-right">
											<a
												href={`/${encodeURIComponent(link.id_url)}/s`}
												class="text-xs font-semibold text-primary no-underline hover:underline"
											>
												view →
											</a>
										</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
					</div>
				{/if}
			</section>

			<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
				<div class="mb-3">
					<h2 class="ss03 font-jak-display text-base font-extrabold text-foreground">
						top creators
					</h2>
					<p class="text-xs text-rd-muted">creators ranked by links created and clicks.</p>
				</div>
				{#if topCreators.length === 0}
					<p class="text-xs text-rd-muted">no creator activity in this range yet.</p>
				{:else}
					<div class="overflow-x-auto">
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head>user id</Table.Head>
									<Table.Head class="text-right">links created</Table.Head>
									<Table.Head class="text-right">total clicks</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each topCreators as creator (creator.userId)}
									<Table.Row>
										<Table.Cell class="font-mono text-xs font-medium">{creator.userId}</Table.Cell>
										<Table.Cell class="text-right">
											{formatNumber(creator.linksCreated)}
										</Table.Cell>
										<Table.Cell class="text-right font-semibold"
											>{formatNumber(creator.totalClicks)}</Table.Cell
										>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
					</div>
				{/if}
			</section>
		</div>
	{:else if activeTab === 'users'}
		<!-- Users Management Tab -->
		<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
			<div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div>
					<h2 class="ss03 font-jak-display text-lg font-extrabold text-foreground">
						user directory
					</h2>
					<p class="text-xs text-rd-muted">
						{formatNumber(usersData.totalItems)} registered user{usersData.totalItems === 1
							? ''
							: 's'}
					</p>
				</div>

				<form
					onsubmit={(e) => {
						e.preventDefault();
						loadUsers(1);
					}}
					class="flex items-center gap-2"
				>
					<div
						class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-9 items-center gap-2 rounded-xl border border-border bg-background/20 px-3 sm:w-64"
					>
						<iconify-icon icon="lucide:search" width="14" class="text-rd-muted"></iconify-icon>
						<input
							type="search"
							bind:value={userQuery}
							placeholder="username, email, or id..."
							class="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
						/>
					</div>
					<button
						type="submit"
						disabled={usersLoading}
						class="rd-squircle rd-shadow-submit h-9 rounded-xl bg-primary px-3.5 text-xs font-bold text-rd-on-accent"
					>
						{usersLoading ? '...' : 'search'}
					</button>
				</form>
			</div>

			{#if usersError}
				<p class="mb-3 text-xs text-error">{usersError}</p>
			{/if}

			{#if usersLoading && !usersLoaded}
				<p class="py-8 text-center text-xs text-rd-muted">loading users...</p>
			{:else if usersData.items.length === 0}
				<p class="py-8 text-center text-xs text-rd-muted">no users matched your search.</p>
			{:else}
				<div class="overflow-x-auto">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>user</Table.Head>
								<Table.Head>email</Table.Head>
								<Table.Head>spotify id</Table.Head>
								<Table.Head class="text-right">links</Table.Head>
								<Table.Head class="text-right">clicks</Table.Head>
								<Table.Head class="text-right">joined</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each usersData.items as u (u.id)}
								<Table.Row>
									<Table.Cell>
										<div class="flex flex-col">
											{#if u.username}
												<a
													href={`/u/${encodeURIComponent(u.username)}`}
													target="_blank"
													rel="noopener noreferrer"
													class="font-semibold text-primary no-underline hover:underline"
												>
													@{u.username}
												</a>
											{:else}
												<span class="font-mono text-xs text-rd-muted">{u.id}</span>
											{/if}
											{#if u.name}
												<span class="text-[11px] text-rd-muted">{u.name}</span>
											{/if}
										</div>
									</Table.Cell>
									<Table.Cell class="text-xs text-rd-ink-soft">{u.email || '—'}</Table.Cell>
									<Table.Cell class="font-mono text-xs text-rd-muted"
										>{u.spotify_id || '—'}</Table.Cell
									>
									<Table.Cell class="text-right font-semibold"
										>{formatNumber(u.linksCount)}</Table.Cell
									>
									<Table.Cell class="text-right">{formatNumber(u.totalClicks)}</Table.Cell>
									<Table.Cell class="text-right text-xs text-rd-muted">
										{formatShortDate(u.created)}
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>

				<div class="mt-4 flex items-center justify-between text-xs text-rd-muted">
					<span>page {usersData.page} of {usersData.totalPages}</span>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={usersData.page <= 1 || usersLoading}
							onclick={() => loadUsers(usersData.page - 1)}
							class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 font-semibold text-secondary-foreground disabled:opacity-40"
						>
							prev
						</button>
						<button
							type="button"
							disabled={usersData.page >= usersData.totalPages || usersLoading}
							onclick={() => loadUsers(usersData.page + 1)}
							class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 font-semibold text-secondary-foreground disabled:opacity-40"
						>
							next
						</button>
					</div>
				</div>
			{/if}
		</section>
	{:else if activeTab === 'moderation'}
		<!-- Link Moderation Tab -->
		<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
			<div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div>
					<h2 class="ss03 font-jak-display text-lg font-extrabold text-foreground">
						link moderation
					</h2>
					<p class="text-xs text-rd-muted">
						search across {formatNumber(linksData.totalItems)} links and remove abusive or broken entries.
					</p>
				</div>

				<form
					onsubmit={(e) => {
						e.preventDefault();
						loadModerationLinks(1);
					}}
					class="flex items-center gap-2"
				>
					<div
						class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-9 items-center gap-2 rounded-xl border border-border bg-background/20 px-3 sm:w-72"
					>
						<iconify-icon icon="lucide:search" width="14" class="text-rd-muted"></iconify-icon>
						<input
							type="search"
							bind:value={linkQuery}
							placeholder="slug, target url, or username..."
							class="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
						/>
					</div>
					<button
						type="submit"
						disabled={linksLoading}
						class="rd-squircle rd-shadow-submit h-9 rounded-xl bg-primary px-3.5 text-xs font-bold text-rd-on-accent"
					>
						{linksLoading ? '...' : 'search'}
					</button>
				</form>
			</div>

			{#if linksError}
				<p class="mb-3 text-xs text-error">{linksError}</p>
			{/if}

			{#if linksLoading && !linksLoaded}
				<p class="py-8 text-center text-xs text-rd-muted">loading links...</p>
			{:else if linksData.items.length === 0}
				<p class="py-8 text-center text-xs text-rd-muted">no links matched your search.</p>
			{:else}
				<div class="overflow-x-auto">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>short link</Table.Head>
								<Table.Head>destination</Table.Head>
								<Table.Head>owner</Table.Head>
								<Table.Head class="text-right">clicks</Table.Head>
								<Table.Head class="text-right">actions</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each linksData.items as link (link.id)}
								{@const short = formatShortUrlParts(link)}
								<Table.Row>
									<Table.Cell class="whitespace-nowrap font-semibold">
										<a
											href={`/${encodeURIComponent(link.id_url)}`}
											target="_blank"
											rel="noopener noreferrer"
											class="text-primary no-underline hover:underline"
										>
											{short.display}
										</a>
									</Table.Cell>
									<Table.Cell class="max-w-xs truncate text-xs text-rd-muted" title={link.from}>
										{link.from}
									</Table.Cell>
									<Table.Cell class="text-xs">
										{#if link.username}
											<a
												href={`/u/${encodeURIComponent(link.username)}`}
												target="_blank"
												rel="noopener noreferrer"
												class="text-rd-ink-soft no-underline hover:text-primary"
											>
												@{link.username}
											</a>
										{:else}
											<span class="text-rd-muted">guest</span>
										{/if}
									</Table.Cell>
									<Table.Cell class="text-right font-semibold">
										{formatNumber(link.utm_view)}
									</Table.Cell>
									<Table.Cell class="text-right">
										<div class="inline-flex items-center gap-1.5">
											<a
												href={`/${encodeURIComponent(link.id_url)}/s`}
												class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-7 items-center rounded-lg border border-secondary/20 bg-secondary/20 px-2 text-[11px] font-semibold text-secondary-foreground no-underline hover:outline-none"
											>
												stats
											</a>
											<button
												type="button"
												onclick={() => promptDeleteLink(link)}
												class="rd-squircle inline-flex h-7 items-center gap-1 rounded-lg border border-destructive/40 bg-destructive/15 px-2.5 text-[11px] font-semibold text-error transition hover:bg-destructive/25"
											>
												<iconify-icon icon="lucide:trash-2" width="12"></iconify-icon>
												<span>delete</span>
											</button>
										</div>
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>

				<div class="mt-4 flex items-center justify-between text-xs text-rd-muted">
					<span>page {linksData.page} of {linksData.totalPages}</span>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={linksData.page <= 1 || linksLoading}
							onclick={() => loadModerationLinks(linksData.page - 1)}
							class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 font-semibold text-secondary-foreground disabled:opacity-40"
						>
							prev
						</button>
						<button
							type="button"
							disabled={linksData.page >= linksData.totalPages || linksLoading}
							onclick={() => loadModerationLinks(linksData.page + 1)}
							class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 font-semibold text-secondary-foreground disabled:opacity-40"
						>
							next
						</button>
					</div>
				</div>
			{/if}
		</section>
	{:else if activeTab === 'health'}
		<!-- System Health Tab -->
		<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
			<div class="mb-5 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="ss03 font-jak-display text-lg font-extrabold text-foreground">
						system health & diagnostics
					</h2>
					<p class="text-xs text-rd-muted">
						live pocketbase query latency, collection row counts, and stats cache status.
					</p>
				</div>
				<button
					type="button"
					onclick={loadHealth}
					disabled={healthLoading}
					class="rd-squircle rd-shadow-submit inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-rd-on-accent"
				>
					<iconify-icon
						icon="lucide:refresh-cw"
						width="13"
						class={healthLoading ? 'animate-spin' : ''}
					></iconify-icon>
					<span>{healthLoading ? 'checking...' : 're-check'}</span>
				</button>
			</div>

			{#if healthError}
				<p class="text-xs text-error">{healthError}</p>
			{:else if healthLoading && !healthData}
				<p class="py-8 text-center text-xs text-rd-muted">checking PocketBase health...</p>
			{:else if healthData}
				<div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
					<div
						class="rd-squircle rd-shadow-inset rounded-2xl border border-border bg-background/25 p-4"
					>
						<p class="text-xs text-rd-muted">pocketbase status</p>
						<p class="mt-2 flex items-center gap-2 text-lg font-extrabold text-success">
							<span class="inline-block h-2.5 w-2.5 rounded-full bg-success"></span>
							{healthData.status}
						</p>
						<p class="mt-1 text-[11px] text-rd-muted">
							query latency: {healthData.queryLatencyMs}ms
						</p>
					</div>

					<div
						class="rd-squircle rd-shadow-inset rounded-2xl border border-border bg-background/25 p-4"
					>
						<p class="text-xs text-rd-muted">users rows</p>
						<p class="ss03 mt-2 font-jak-display text-2xl font-black text-foreground">
							{formatNumber(healthData.counts?.users)}
						</p>
					</div>

					<div
						class="rd-squircle rd-shadow-inset rounded-2xl border border-border bg-background/25 p-4"
					>
						<p class="text-xs text-rd-muted">random_short rows</p>
						<p class="ss03 mt-2 font-jak-display text-2xl font-black text-primary">
							{formatNumber(healthData.counts?.links)}
						</p>
					</div>

					<div
						class="rd-squircle rd-shadow-inset rounded-2xl border border-border bg-background/25 p-4"
					>
						<p class="text-xs text-rd-muted">analytics rows</p>
						<p class="ss03 mt-2 font-jak-display text-2xl font-black text-foreground">
							{formatNumber(healthData.counts?.analytics)}
						</p>
					</div>
				</div>

				<div class="mt-5">
					<h3 class="mb-2.5 text-xs font-bold uppercase tracking-wider text-rd-muted">
						stats hook cache windows ($app.store)
					</h3>
					<div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
						{#each healthData.statsCache || [] as entry (entry.days)}
							<div
								class="rd-squircle rd-shadow-inset flex items-center justify-between rounded-xl border border-border bg-background/20 px-3.5 py-2.5 text-xs"
							>
								<span class="font-semibold">
									{entry.days === 0 ? 'all time' : `${entry.days} days`}
								</span>
								<span class={entry.warm ? 'font-bold text-success' : 'text-rd-muted'}>
									{entry.warm ? `warm (${formatGeneratedAt(entry.cachedAt)})` : 'cold'}
								</span>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</section>
	{/if}
</div>

<AlertDialog.Root bind:open={deleteConfirmOpen}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<div class="m-auto flex min-h-[72px] w-[72px] items-center justify-center">
				<iconify-icon icon="fluent-emoji:warning" width="64"></iconify-icon>
			</div>
			<AlertDialog.Title class="text-center">delete moderated link?</AlertDialog.Title>
			<AlertDialog.Description class="text-center">
				{#if linkToDelete}
					permanently remove <strong>{formatShortUrlParts(linkToDelete).display}</strong> and tombstone
					its edge cache entry? this cannot be undone.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer class="flex gap-2 sm:justify-center">
			<AlertDialog.Cancel onclick={() => (deleteConfirmOpen = false)}>cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
				onclick={confirmDeleteLink}
				disabled={deletingLink}
			>
				{deletingLink ? 'deleting...' : 'delete link'}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
