<script>
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';
	import * as Dialog from '$lib/components/ui/dialog';
	import { sanitizeCustomSlug } from '$lib/utils';

	let {
		open = $bindable(false),
		defaultSpotifyId = '',
		disabled = false,
		onCreated = () => {}
	} = $props();

	let activeTab = $state('profile'); // 'profile' | 'paste'
	let spotifyIdInput = $state('');
	let pasteInput = $state('');
	let defaultSubdomain = $state('playlist');

	let loadingPlaylists = $state(false);
	let submitting = $state(false);
	let fetchError = $state('');
	let fetchHint = $state('');

	let playlists = $state([]);
	let selectedIds = new SvelteSet();
	let customSlugs = new SvelteMap();

	const SUBDOMAIN_OPTIONS = [
		{ value: 'playlist', label: 'playlist.sptfy.in' },
		{ value: 'sptfy.in', label: 'sptfy.in' }
	];

	$effect(() => {
		if (open && !spotifyIdInput && defaultSpotifyId) {
			spotifyIdInput = defaultSpotifyId;
		}
	});

	let selectedCount = $derived(selectedIds.size);
	let allSelected = $derived(playlists.length > 0 && selectedIds.size === playlists.length);

	function resetMessages() {
		fetchError = '';
		fetchHint = '';
	}

	function setLoadedPlaylists(list, mode = '') {
		playlists = list;
		selectedIds.clear();
		customSlugs.clear();
		for (const pl of list) {
			selectedIds.add(pl.id);
		}
		if (list.length === 0 && mode === 'paste-only') {
			fetchHint =
				'no public playlists were detected automatically — switch to "paste links" to import any Spotify playlist URLs directly.';
		}
	}

	async function loadProfilePlaylists(event) {
		event?.preventDefault?.();
		resetMessages();

		const target = spotifyIdInput.trim();
		if (!target) {
			fetchError = 'enter your spotify user id or profile link first.';
			return;
		}

		loadingPlaylists = true;
		try {
			const res = await fetch(`/api/spotify/playlists?spotifyId=${encodeURIComponent(target)}`);
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(payload?.message || `could not load playlists (${res.status})`);
			}

			setLoadedPlaylists(payload.playlists || [], payload.mode);
			if ((payload.playlists || []).length > 0) {
				toast.success(`loaded ${payload.playlists.length} playlists`);
			}
		} catch (err) {
			console.error('[Playlist Import] Profile fetch failed:', err);
			fetchError = err?.message || 'failed to load Spotify playlists.';
		} finally {
			loadingPlaylists = false;
		}
	}

	async function resolvePastedPlaylists(event) {
		event?.preventDefault?.();
		resetMessages();

		const lines = pasteInput
			.split(/[\n,\s]+/)
			.map((line) => line.trim())
			.filter(Boolean);

		if (lines.length === 0) {
			fetchError = 'paste one or more open.spotify.com/playlist/... links.';
			return;
		}

		loadingPlaylists = true;
		try {
			const res = await fetch('/api/spotify/playlists', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ urls: lines })
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(payload?.message || `could not resolve playlist links (${res.status})`);
			}

			setLoadedPlaylists(payload.playlists || []);
			if (payload.invalidCount > 0) {
				fetchHint = `skipped ${payload.invalidCount} invalid or non-playlist link${payload.invalidCount > 1 ? 's' : ''}.`;
			}
		} catch (err) {
			console.error('[Playlist Import] Resolve failed:', err);
			fetchError = err?.message || 'failed to preview playlist links.';
		} finally {
			loadingPlaylists = false;
		}
	}

	function togglePlaylist(id) {
		if (selectedIds.has(id)) {
			selectedIds.delete(id);
		} else {
			selectedIds.add(id);
		}
	}

	function toggleAll() {
		if (allSelected) {
			selectedIds.clear();
		} else {
			for (const pl of playlists) {
				selectedIds.add(pl.id);
			}
		}
	}

	function updateCustomSlug(id, value) {
		const sanitized = sanitizeCustomSlug(value);
		if (sanitized) {
			customSlugs.set(id, sanitized);
		} else {
			customSlugs.delete(id);
		}
	}

	async function shortenSelected() {
		resetMessages();
		const chosen = playlists.filter((pl) => selectedIds.has(pl.id));
		if (chosen.length === 0) {
			fetchError = 'select at least one playlist to shorten.';
			return;
		}

		submitting = true;
		try {
			const res = await fetch('/api/spotify/playlists/shorten', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					defaultSubdomain,
					items: chosen.map((pl) => ({
						url: pl.url,
						name: pl.name,
						slug: customSlugs.get(pl.id) || '',
						subdomain: defaultSubdomain
					}))
				})
			});

			const payload = await res.json().catch(() => ({}));
			const created = Array.isArray(payload.created) ? payload.created : [];
			const failed = Array.isArray(payload.failed) ? payload.failed : [];

			if (created.length > 0) {
				onCreated(created);
				toast.success(
					`created ${created.length} playlist short link${created.length > 1 ? 's' : ''}!`,
					{
						description:
							failed.length > 0
								? `${failed.length} failed — check custom slugs or duplicates.`
								: 'added to your dashboard.'
					}
				);
			}

			if (failed.length > 0) {
				fetchError = failed.map((item) => `${item.name || item.url}: ${item.error}`).join(' • ');
				const failedUrls = new Set(failed.map((f) => f.url));
				playlists = playlists.filter((pl) => failedUrls.has(pl.url));
				selectedIds.clear();
				for (const pl of playlists) selectedIds.add(pl.id);
			} else if (created.length > 0) {
				playlists = [];
				selectedIds.clear();
				customSlugs.clear();
				pasteInput = '';
				open = false;
			} else if (!res.ok) {
				throw new Error(payload?.message || 'failed to create playlist links.');
			}
		} catch (err) {
			console.error('[Playlist Import] Shorten failed:', err);
			fetchError = err?.message || 'failed to shorten playlists.';
		} finally {
			submitting = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="rd-squircle rd-shadow-panel max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 sm:max-w-xl"
	>
		<Dialog.Header>
			<div class="flex items-center justify-between gap-2 pr-6">
				<Dialog.Title
					class="ss03 flex items-center gap-2 font-jak-display text-xl font-black text-primary"
				>
					<iconify-icon icon="lucide:list-music" width="20"></iconify-icon>
					<span>import spotify playlists</span>
				</Dialog.Title>
				{#if selectedCount > 0}
					<span
						class="rd-squircle rd-shadow-lift rounded-full bg-rd-yellow px-2.5 py-0.5 text-[11px] font-extrabold text-rd-on-accent"
					>
						{selectedCount} selected
					</span>
				{/if}
			</div>
			<Dialog.Description class="text-xs text-rd-muted">
				batch-shorten your Spotify playlists into clean <span class="text-primary"
					>playlist.sptfy.in</span
				> links.
			</Dialog.Description>
		</Dialog.Header>

		<!-- Mode Switcher -->
		<div class="mt-2 grid grid-cols-2 gap-2">
			<button
				type="button"
				onclick={() => {
					activeTab = 'profile';
					resetMessages();
				}}
				class="rd-squircle flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition {activeTab ===
				'profile'
					? 'rd-tab-active'
					: 'rd-tab-inactive'}"
			>
				<iconify-icon icon="simple-icons:spotify" width="13"></iconify-icon>
				<span>spotify profile</span>
			</button>
			<button
				type="button"
				onclick={() => {
					activeTab = 'paste';
					resetMessages();
				}}
				class="rd-squircle flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition {activeTab ===
				'paste'
					? 'rd-tab-active'
					: 'rd-tab-inactive'}"
			>
				<iconify-icon icon="lucide:clipboard-paste" width="13"></iconify-icon>
				<span>paste links</span>
			</button>
		</div>

		<!-- Input Form -->
		{#if activeTab === 'profile'}
			<form onsubmit={loadProfilePlaylists} class="mt-3 space-y-2">
				<label for="playlist-spotify-id" class="block text-xs font-semibold text-rd-ink-soft">
					spotify user id or profile url
				</label>
				<div class="flex gap-2">
					<div
						class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-10 flex-1 items-center rounded-2xl border border-border bg-background/20 px-3"
					>
						<input
							id="playlist-spotify-id"
							type="text"
							bind:value={spotifyIdInput}
							placeholder="username or https://open.spotify.com/user/..."
							class="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
						/>
					</div>
					<button
						type="submit"
						disabled={loadingPlaylists}
						class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl border border-secondary/20 bg-secondary/20 px-4 text-xs font-semibold text-secondary-foreground transition disabled:opacity-50"
					>
						<iconify-icon
							icon={loadingPlaylists ? 'lucide:loader-2' : 'lucide:search'}
							width="14"
							class={loadingPlaylists ? 'animate-spin' : ''}
						></iconify-icon>
						<span>{loadingPlaylists ? 'loading...' : 'load'}</span>
					</button>
				</div>
			</form>
		{:else}
			<form onsubmit={resolvePastedPlaylists} class="mt-3 space-y-2">
				<label for="playlist-paste-urls" class="block text-xs font-semibold text-rd-ink-soft">
					spotify playlist urls (one per line, up to 25)
				</label>
				<div
					class="inverseShadow has-[textarea:focus]:rd-shadow-focus rounded-2xl border border-border bg-background/20 p-3"
				>
					<textarea
						id="playlist-paste-urls"
						rows="3"
						bind:value={pasteInput}
						placeholder="https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
						class="w-full resize-none bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
					></textarea>
				</div>
				<div class="flex justify-end">
					<button
						type="submit"
						disabled={loadingPlaylists}
						class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3.5 text-xs font-semibold text-secondary-foreground transition disabled:opacity-50"
					>
						<iconify-icon
							icon={loadingPlaylists ? 'lucide:loader-2' : 'lucide:sparkles'}
							width="14"
							class={loadingPlaylists ? 'animate-spin' : ''}
						></iconify-icon>
						<span>{loadingPlaylists ? 'previewing...' : 'preview playlists'}</span>
					</button>
				</div>
			</form>
		{/if}

		{#if fetchError}
			<div
				class="rd-squircle mt-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-error"
				role="alert"
			>
				{fetchError}
			</div>
		{/if}

		{#if fetchHint}
			<div
				class="rd-squircle mt-2 rounded-xl border border-border bg-rd-chip/80 px-3 py-2 text-xs text-rd-muted"
			>
				{fetchHint}
			</div>
		{/if}

		<!-- Loaded Playlists List -->
		{#if playlists.length > 0}
			<div class="mt-3 space-y-2.5">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<button
						type="button"
						onclick={toggleAll}
						class="text-xs font-semibold text-primary hover:underline"
					>
						{allSelected ? 'deselect all' : `select all (${playlists.length})`}
					</button>

					<div class="flex items-center gap-1.5">
						<span class="text-[11px] text-rd-muted">domain:</span>
						{#each SUBDOMAIN_OPTIONS as opt (opt.value)}
							<button
								type="button"
								onclick={() => (defaultSubdomain = opt.value)}
								class="rd-squircle rounded-lg px-2 py-1 text-[11px] font-semibold transition {defaultSubdomain ===
								opt.value
									? 'rd-tab-active'
									: 'rd-tab-inactive'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>
				</div>

				<div class="max-h-64 space-y-2 overflow-y-auto pr-1">
					{#each playlists as pl (pl.id)}
						{@const isSelected = selectedIds.has(pl.id)}
						<div
							class="rd-squircle rd-shadow-inset rounded-2xl border p-3 transition {isSelected
								? 'border-primary/50 bg-background/40'
								: 'border-border bg-background/15 opacity-75'}"
						>
							<div class="flex items-center gap-3">
								<input
									type="checkbox"
									checked={isSelected}
									onchange={() => togglePlaylist(pl.id)}
									aria-label="select {pl.name}"
									class="h-4 w-4 shrink-0 cursor-pointer accent-primary"
								/>

								<div class="rd-squircle h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-rd-chip">
									{#if pl.image}
										<img
											src={pl.image}
											alt={pl.name}
											class="h-full w-full object-cover"
											loading="lazy"
										/>
									{:else}
										<div class="flex h-full w-full items-center justify-center text-rd-muted">
											<iconify-icon icon="lucide:list-music" width="18"></iconify-icon>
										</div>
									{/if}
								</div>

								<div class="min-w-0 flex-1">
									<p class="truncate text-xs font-bold text-foreground">{pl.name}</p>
									<p class="truncate text-[11px] text-rd-muted">
										{#if pl.trackCount !== null}
											{pl.trackCount} tracks • {pl.owner}
										{:else}
											{pl.owner}
										{/if}
									</p>
								</div>
							</div>

							{#if isSelected}
								<div class="mt-2.5 flex items-center gap-2 pl-7">
									<span class="shrink-0 text-[11px] text-rd-muted">
										{defaultSubdomain === 'sptfy.in'
											? 'sptfy.in/'
											: `${defaultSubdomain}.sptfy.in/`}
									</span>
									<input
										type="text"
										value={customSlugs.get(pl.id) || ''}
										oninput={(e) => updateCustomSlug(pl.id, e.currentTarget.value)}
										placeholder="random slug (or type custom)"
										maxlength="80"
										class="inverseShadow h-7 flex-1 rounded-lg border border-border bg-background/30 px-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-primary"
									/>
								</div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{/if}

		<Dialog.Footer class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
			<button
				type="button"
				onclick={() => (open = false)}
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset h-10 rounded-xl border border-secondary/20 bg-secondary/20 px-4 text-xs font-semibold text-secondary-foreground transition"
			>
				close
			</button>
			<button
				type="button"
				onclick={shortenSelected}
				disabled={disabled || submitting || selectedCount === 0}
				class="rd-squircle rd-shadow-submit inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-bold text-rd-on-accent transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
			>
				<iconify-icon
					icon={submitting ? 'lucide:loader-2' : 'lucide:zap'}
					width="14"
					class={submitting ? 'animate-spin' : ''}
				></iconify-icon>
				<span>
					{submitting
						? 'creating links...'
						: `shorten ${selectedCount} playlist${selectedCount === 1 ? '' : 's'}`}
				</span>
			</button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
