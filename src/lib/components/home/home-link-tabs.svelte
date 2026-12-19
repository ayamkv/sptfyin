<script>
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { MousePointerClick } from 'lucide-svelte';
	import { Turnstile } from 'svelte-turnstile';
	import { localizeDate, formatNumber } from '$lib/utils';

	let {
		variant = 'desktop',
		records = [],
		topRecords = [],
		ownedLinks = [],
		activeTab = $bindable('recent'),
		recentLoading = false,
		topLoading = false,
		ownedLinksLoading = false,
		requestDeleteOwnedLink = () => {},
		deletingOwnedLinkId = '',
		pendingDeleteLink = null,
		deleteTurnstileVisible = false,
		deleteTurnstileActive = true,
		deleteTurnstileReset = $bindable(),
		deleteTurnstileStatus = $bindable('pending'),
		turnstileKey = '',
		handleDeleteTurnstileCallback = () => {},
		resetDeleteTurnstile = () => {}
	} = $props();

	let isMobile = $derived(variant === 'mobile');
	let itemLimit = $derived(isMobile ? 2 : 4);

	async function selectTab(id, button) {
		activeTab = id;
		if (isMobile) {
			await tick();
			button.closest('section')?.scrollIntoView({ block: 'nearest' });
		}
	}

	const tabs = [
		{ id: 'mylinks', label: 'my links', edgeClass: 'rounded-l-2xl', borderSide: 'border-r-0' },
		{ id: 'recent', label: 'recents', edgeClass: '', borderSide: 'border-l-0 border-r-0' },
		{ id: 'top', label: 'top links', edgeClass: 'rounded-r-2xl', borderSide: 'border-l-0' }
	];

	let tabContent = $derived({
		loading:
			activeTab === 'recent'
				? recentLoading
				: activeTab === 'mylinks'
					? ownedLinksLoading
					: topLoading,
		empty:
			activeTab === 'recent'
				? records.length === 0
				: activeTab === 'mylinks'
					? ownedLinks.length === 0
					: topRecords.length === 0,
		items:
			activeTab === 'recent'
				? records.slice(0, itemLimit)
				: activeTab === 'mylinks'
					? ownedLinks
					: topRecords.slice(0, itemLimit),
		emptyMsg:
			activeTab === 'recent'
				? 'no links yet'
				: activeTab === 'mylinks'
					? 'no links saved on this device'
					: 'no top links yet',
		loadingMsg:
			activeTab === 'recent'
				? 'loading...'
				: activeTab === 'mylinks'
					? 'checking links saved on this device...'
					: 'loading...',
		getId: activeTab === 'mylinks' ? (item) => item.id : (item) => item.id_url,
		viewAllHref:
			activeTab === 'recent' ? '/@/recent' : activeTab === 'mylinks' ? '/@/dash/links' : '/@/top'
	});
</script>

{#snippet linkItem(item)}
	<a
		href={resolve(`/${item.id_url}`)}
		class={isMobile
			? 'block min-w-0 truncate py-3 text-xs font-normal text-foreground'
			: 'min-w-0 truncate font-normal text-foreground'}
		target="_blank"
	>
		<span class="text-rd-muted"
			>{item.subdomain === 'sptfy.in' ? 'sptfy.in' : `${item.subdomain}.sptfy.in`}/</span
		><span>{item.id_url}</span>
	</a>
{/snippet}

<section
	class={isMobile
		? 'mobile-home-links-box rd-squircle rd-shadow-panel relative z-10 -mt-[1.6875rem] w-full rounded-2xl bg-card'
		: 'rd-squircle rd-shadow-panel overflow-hidden rounded-2xl bg-card pb-4'}
>
	<div
		class={isMobile
			? 'flex items-center justify-between px-3 pt-3'
			: 'flex items-center justify-between gap-4 px-4 pt-4'}
	>
		<div class="flex w-fit items-center">
			{#each tabs as tab (tab.id)}
				<button
					type="button"
					onclick={(event) => selectTab(tab.id, event.currentTarget)}
					class={[
						'w-fit cursor-pointer border border-secondary/20 font-light leading-none transition-colors',
						isMobile ? 'h-9 px-2 text-[0.625rem]' : 'h-9 px-4 text-xs',
						tab.edgeClass,
						tab.borderSide,
						activeTab === tab.id ? 'rd-tab-active' : 'rd-tab-inactive'
					]}
				>
					{tab.label}
				</button>
			{/each}
		</div>
		<a
			href={resolve(tabContent.viewAllHref)}
			class={isMobile
				? 'offset-0 rd-shadow-raised hover:rd-shadow-inset flex h-9 w-fit items-center rounded-2xl border border-secondary/20 bg-secondary/20 px-3 text-[0.625rem] font-light leading-none text-secondary-foreground no-underline hover:bg-secondary/80'
				: 'offset-0 rd-shadow-raised flex h-9 w-fit items-center rounded-2xl border border-secondary/20 bg-secondary/20 px-5 text-xs font-light leading-none text-secondary-foreground no-underline hover:bg-secondary/80'}
		>
			view all
		</a>
	</div>

	<div
		class={isMobile ? 'my-2 space-y-1 px-3 pb-3 font-normal' : 'space-y-2 px-4 py-3 font-normal'}
	>
		{#if activeTab === 'mylinks' && deleteTurnstileActive && deleteTurnstileVisible && pendingDeleteLink}
			<div
				class={isMobile
					? 'mb-2 rounded-lg border border-border bg-background/25 p-2 text-[0.625rem] leading-tight text-rd-muted'
					: 'mb-3 rounded-xl border border-border bg-background/25 p-3 text-xs leading-tight text-rd-muted'}
			>
				<p class={isMobile ? 'mb-1' : 'mb-2'}>verify to delete {pendingDeleteLink.id_url}</p>
				<Turnstile
					siteKey={turnstileKey}
					theme="dark"
					appearance="interaction-only"
					retry="auto"
					bind:reset={deleteTurnstileReset}
					on:callback={handleDeleteTurnstileCallback}
					on:error={() => {
						deleteTurnstileStatus = 'error';
					}}
					on:expired={() => {
						deleteTurnstileStatus = 'expired';
					}}
					on:timeout={() => {
						deleteTurnstileStatus = 'error';
					}}
				/>
				<div
					class={isMobile
						? 'mt-1 flex items-center justify-between gap-2'
						: 'mt-2 flex items-center justify-between gap-2'}
				>
					<span
						>{deleteTurnstileStatus === 'verified'
							? 'deleting...'
							: 'waiting for verification...'}</span
					>
					<button type="button" class="underline" onclick={resetDeleteTurnstile}>cancel</button>
				</div>
			</div>
		{/if}

		{#if tabContent.loading}
			<p class={isMobile ? 'text-[0.6875rem] text-rd-muted' : 'text-sm text-rd-muted'}>
				{tabContent.loadingMsg}
			</p>
		{:else if tabContent.empty}
			<p class={isMobile ? 'text-[0.6875rem] text-rd-muted' : 'text-sm text-rd-muted'}>
				{tabContent.emptyMsg}
			</p>
		{:else}
			<div class={isMobile ? 'space-y-1' : 'space-y-1.5'}>
				{#each tabContent.items as item (tabContent.getId(item))}
					<div
						class={isMobile
							? 'mobile-home-link-row flex items-center justify-between gap-3 rounded-md border-b border-muted/90 px-2 text-[0.6875rem] leading-none'
							: 'flex items-center justify-between gap-4 rounded-lg border-b border-muted/80 px-3 py-2 text-sm leading-none'}
					>
						<div class="min-w-0 flex-1 truncate">{@render linkItem(item)}</div>
						{#if activeTab === 'mylinks'}
							<button
								type="button"
								class={isMobile
									? 'min-h-10 shrink-0 px-1 text-xs text-error underline'
									: 'shrink-0 text-xs text-error underline'}
								onclick={() => requestDeleteOwnedLink(item)}
								disabled={deletingOwnedLinkId === item.id}
							>
								{deletingOwnedLinkId === item.id
									? 'deleting...'
									: pendingDeleteLink?.id === item.id
										? 'verify...'
										: 'delete'}
							</button>
						{:else if activeTab === 'top'}
							<span class="flex shrink-0 items-center gap-1 text-primary">
								<MousePointerClick class={isMobile ? 'size-2.5' : 'size-3'} aria-hidden="true" />
								{formatNumber(item.utm_view)}
							</span>
						{:else}
							<span class="shrink-0 text-rd-muted">{localizeDate(item.created)}</span>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>
</section>
