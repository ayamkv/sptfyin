<script>
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';
	const { data } = $props();
	let query = $state('');
	let users = $state([]);
	let loading = $state(false);
	let selected = $state(null);
	let links = $state([]);
	let detailLoading = $state(false);
	let targetQuery = $state('');
	let targets = $state([]);
	let target = $state(null);
	let transferring = $state(false);

	async function searchUsers(value, targetMode = false) {
		const q = value.trim();
		if (!q) {
			if (targetMode) targets = [];
			else users = [];
			return;
		}
		if (targetMode) target = null;
		else selected = null;
		if (!targetMode) loading = true;
		try {
			const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}&perPage=8&page=1`);
			const payload = await res.json();
			if (!res.ok) throw new Error(payload.message || 'search failed');
			if (targetMode) targets = payload.items || [];
			else users = payload.items || [];
		} catch (err) {
			toast.error(err.message || 'search failed');
		} finally {
			if (!targetMode) loading = false;
		}
	}

	async function chooseUser(user) {
		selected = user;
		target = null;
		targetQuery = '';
		detailLoading = true;
		try {
			const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/links`);
			const payload = await res.json();
			if (!res.ok) throw new Error(payload.message || 'could not load links');
			selected = payload.user;
			links = payload.links || [];
		} catch (err) {
			toast.error(err.message || 'could not load links');
		} finally {
			detailLoading = false;
		}
	}

	async function transferLinks() {
		if (!selected || !target || !links.length) return;
		if (
			!confirm(
				`Transfer all ${links.length} links from ${selected.email || selected.username || selected.id} to ${target.email || target.username || target.id}?`
			)
		)
			return;
		transferring = true;
		try {
			const res = await fetch(
				`/api/admin/users/${encodeURIComponent(selected.id)}/transfer?targetUserId=${encodeURIComponent(target.id)}`,
				{ method: 'POST' }
			);
			const payload = await res.json();
			if (!res.ok) throw new Error(payload.message || 'transfer failed');
			toast.success(
				`transferred ${payload.transferred} link${payload.transferred === 1 ? '' : 's'}`
			);
			links = [];
			selected = { ...selected, linksCount: 0 };
			target = null;
			targets = [];
			targetQuery = '';
		} catch (err) {
			toast.error(err.message || 'transfer failed');
		} finally {
			transferring = false;
		}
	}

	function formatDate(value) {
		if (!value) return '—';
		return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(value)
		);
	}
</script>

<svelte:head><title>link ownership - admin - sptfy.in</title></svelte:head>
<div class="container mx-auto min-h-full px-4 py-6 md:pb-10">
	<div class="mb-5 flex flex-wrap items-start justify-between gap-3">
		<div>
			<a href="/@/admin" class="text-xs font-semibold text-primary no-underline hover:underline"
				>← admin dashboard</a
			>
			<h1 class="ss03 mt-2 font-jak-display text-3xl font-black tracking-tight text-primary">
				link ownership
			</h1>
			<p class="mt-1 text-sm text-rd-muted">
				find an account, inspect its links, and move them safely.
			</p>
		</div>
		<div
			class="rounded-xl border border-rd-yellow/30 bg-rd-yellow/10 px-3 py-2 text-xs text-rd-ink-soft"
		>
			signed in as {data.user?.email || 'admin'}
		</div>
	</div>

	<div class="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.6fr)]">
		<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
			<h2 class="font-jak-display text-base font-extrabold">choose source user</h2>
			<p class="mt-1 text-xs text-rd-muted">search by email, username, name, or id.</p>
			<form
				class="mt-4 flex gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					searchUsers(query);
				}}
			>
				<input
					bind:value={query}
					oninput={() => searchUsers(query)}
					placeholder="email or username"
					class="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background/30 px-3 text-sm outline-none focus:border-primary"
				/>
				<button
					class="rounded-xl bg-primary px-3 text-xs font-bold text-rd-on-accent"
					disabled={loading}>search</button
				>
			</form>
			<div class="mt-4 space-y-2">
				{#each users as user (user.id)}
					<button
						type="button"
						onclick={() => chooseUser(user)}
						class="w-full rounded-xl border border-border bg-background/20 p-3 text-left transition hover:border-primary/50 {selected?.id ===
						user.id
							? 'border-primary bg-primary/10'
							: ''}"
					>
						<div class="flex items-center justify-between gap-2">
							<span class="truncate text-sm font-bold"
								>{user.email || user.username || user.id}</span
							><span class="text-xs text-rd-muted">{user.linksCount} links</span>
						</div>
						<div class="mt-1 truncate text-xs text-rd-muted">
							{user.username ? `@${user.username}` : user.name || user.id}
						</div>
					</button>
				{:else}<p class="py-5 text-center text-xs text-rd-muted">
						{query && !loading ? 'no users found.' : 'search for a user to begin.'}
					</p>{/each}
			</div>
		</section>

		<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
			{#if !selected}
				<div class="flex min-h-72 items-center justify-center text-center">
					<div>
						<iconify-icon icon="lucide:folder-search" width="32" class="text-rd-muted"
						></iconify-icon>
						<p class="mt-3 text-sm font-semibold">pick a user to inspect their links</p>
						<p class="mt-1 text-xs text-rd-muted">
							creation dates and destinations will show here.
						</p>
					</div>
				</div>
			{:else}
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 class="font-jak-display text-xl font-black">
							{selected.email || selected.username || selected.id}
						</h2>
						<p class="mt-1 text-xs text-rd-muted">
							{selected.username ? `@${selected.username} · ` : ''}joined {formatDate(
								selected.created
							)}
						</p>
					</div>
					<span class="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary"
						>{links.length} links</span
					>
				</div>
				<div class="mt-5 rounded-xl border border-rd-yellow/30 bg-rd-yellow/10 p-4">
					<div class="flex flex-wrap items-end gap-3">
						<label class="min-w-52 flex-1 text-xs font-semibold"
							>transfer all links to another user<input
								bind:value={targetQuery}
								oninput={() => searchUsers(targetQuery, true)}
								placeholder="search target email"
								class="mt-2 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal outline-none focus:border-primary"
							/></label
						>{#if target}<div class="rounded-lg bg-background px-3 py-2 text-xs font-semibold">
								to {target.email || target.username}<button
									type="button"
									onclick={() => (target = null)}
									class="ml-2 text-error">×</button
								>
							</div>{/if}<button
							type="button"
							onclick={transferLinks}
							disabled={!target || !links.length || transferring}
							class="h-10 rounded-xl bg-rd-yellow px-4 text-xs font-black text-rd-on-accent disabled:opacity-40"
							>{transferring ? 'transferring...' : 'transfer links'}</button
						>
					</div>
					{#if targets.length}<div class="mt-2 space-y-1">
							{#each targets as item (item.id)}<button
									type="button"
									onclick={() => {
										target = item;
										targets = [];
									}}
									class="block w-full rounded-lg bg-background/80 px-3 py-2 text-left text-xs hover:bg-background"
									>{item.email || item.username || item.id}
									<span class="text-rd-muted"
										>{item.id === selected.id ? '(current user)' : ''}</span
									></button
								>{/each}
						</div>{/if}
				</div>
				{#if detailLoading}<p class="py-8 text-center text-xs text-rd-muted">
						loading links...
					</p>{:else if links.length === 0}<p class="py-8 text-center text-xs text-rd-muted">
						this user has no links.
					</p>{:else}<div class="mt-5 overflow-x-auto">
						<table class="w-full text-left text-xs">
							<thead
								class="border-b border-border text-[11px] uppercase tracking-wide text-rd-muted"
								><tr
									><th class="pb-3 pr-3">slug</th><th class="pb-3 pr-3">destination</th><th
										class="pb-3 pr-3">created</th
									><th class="pb-3 text-right">clicks</th></tr
								></thead
							><tbody
								>{#each links as link (link.id)}<tr class="border-b border-border/60"
										><td class="py-3 pr-3 font-bold text-primary">/{link.id_url}</td><td
											class="max-w-xs truncate py-3 pr-3 text-rd-muted"
											title={link.from}>{link.from}</td
										><td class="whitespace-nowrap py-3 pr-3 text-rd-muted"
											>{formatDate(link.created)}</td
										><td class="py-3 text-right font-semibold">{link.utm_view || 0}</td></tr
									>{/each}</tbody
							>
						</table>
					</div>{/if}
			{/if}
		</section>
	</div>
</div>
