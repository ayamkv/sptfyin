<script>
	import { resolve } from '$app/paths';
	import { ClipboardPaste, Copy, Link, Pointer, Sparkles } from 'lucide-svelte';

	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import HomeSubmitButton from '$lib/components/home/home-submit-button.svelte';
	import HomeTurnstile from '$lib/components/home/home-turnstile.svelte';
	import HomeCustomizeControls from '$lib/components/home/home-customize-controls.svelte';
	import HomeLinkTabs from '$lib/components/home/home-link-tabs.svelte';
	import QrDrawer from '$lib/components/home/qr-drawer.svelte';
	import BannerDonoShader from '$lib/components/home/banner-dono-shader.svelte';
	import { formatNumber } from '$lib/utils';

	let {
		totalLinkCreated,
		totalClicks,
		statsLoading = false,
		onFirstInput = () => {},
		qrDomain,
		shortIdDisplay,
		qrUrl,
		inputText = $bindable(),
		customShortId = $bindable(),
		selected = $bindable(),
		reset = $bindable(),
		turnstileResponse = $bindable(),
		turnstileStatus = $bindable(),
		customizeExpanded = $bindable(false),
		isExpandingUrl,
		handleInputOnPaste,
		handlePaste,
		updateCustomShortId,
		handlePreviewCopy,
		handleSubmit,
		domainList,
		selectedLabel,
		slugInputClass,
		isCustomSlugProvided,
		sanitizedCustomShortId,
		reservedSlug,
		slugChecking,
		slugCheckError,
		slugAvailable,
		strings,
		visible = $bindable(),
		turnstileActive = false,
		turnstileKey,
		loading,
		buttonDisabled,
		maintenanceActive,
		records = [],
		topRecords = [],
		ownedLinks = [],
		activeTab = $bindable('recent'),
		recentLoading = false,
		topLoading = false,
		ownedLinksLoading = false,
		requestDeleteOwnedLink,
		deletingOwnedLinkId = '',
		pendingDeleteLink = null,
		deleteTurnstileVisible = false,
		deleteTurnstileReset = $bindable(),
		deleteTurnstileStatus = $bindable('pending'),
		handleDeleteTurnstileCallback,
		resetDeleteTurnstile,
		appVersion = '0.1.0',
		latestUpdate = null,
		latestUpdateHref = '/@/updates',
		showLatestUpdate = false,
		handleLatestUpdateClick = () => {}
	} = $props();

	let linkCount = $derived(
		typeof totalLinkCreated === 'number' ? formatNumber(totalLinkCreated) : '—'
	);
	let clickCount = $derived(typeof totalClicks === 'number' ? formatNumber(totalClicks) : '—');
	let versionText = $derived(`v${String(appVersion).replace(/^v/, '')}`);

	function onFormSubmit(event) {
		event.preventDefault();
		handleSubmit(event);
	}
</script>

<div class="hidden min-h-[calc(100vh-10rem)] w-full text-foreground md:block">
	<div
		class="mx-auto flex min-h-[calc(100dvh-10rem)] w-full max-w-5xl flex-col px-6 pb-20 pt-2 lg:px-8"
	>
		<header class="relative mx-auto mb-5 h-20 w-[27rem] max-w-full">
			<h1
				class="ss03 absolute left-1/2 top-0 -translate-x-1/2 font-jak-display text-6xl font-black leading-none text-primary lg:text-7xl"
			>
				sptfy.in
			</h1>
			<div
				class="rd-squircle rd-shadow-lift absolute left-12 top-16 flex h-6 min-w-20 rotate-[6deg] items-center justify-center gap-1 rounded-full bg-rd-yellow px-2.5 text-xs font-semibold text-rd-on-accent"
			>
				<Link class="size-3.5 shrink-0" aria-hidden="true" />
				{#if statsLoading}
					<span class="inline-block h-2.5 w-8 animate-pulse rounded bg-rd-on-accent/25"></span>
				{:else}
					<span>{linkCount}</span>
				{/if}
			</div>
			<div
				class="rd-squircle rd-shadow-lift absolute right-12 top-16 flex h-6 min-w-20 rotate-[-4deg] items-center justify-center gap-1 rounded-full bg-rd-yellow px-2.5 text-xs font-semibold text-rd-on-accent"
			>
				<Pointer class="size-3.5 shrink-0" aria-hidden="true" />
				{#if statsLoading}
					<span class="inline-block h-2.5 w-8 animate-pulse rounded bg-rd-on-accent/25"></span>
				{:else}
					<span>{clickCount}</span>
				{/if}
			</div>
		</header>

		{#if showLatestUpdate && latestUpdate}
			<a
				href={resolve(latestUpdateHref)}
				onclick={handleLatestUpdateClick}
				class="rd-squircle rd-shadow-inset mx-auto mb-4 mt-3 flex max-w-md items-center justify-center gap-1.5 rounded-2xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground no-underline hover:text-primary"
			>
				<Sparkles class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
				<span class="text-rd-muted">updates:</span>
				<span class="truncate">{latestUpdate.chip}</span>
			</a>
		{:else}
			<a
				href={resolve('/@/updates')}
				class="rd-squircle rd-shadow-inset mx-auto mb-4 mt-3 flex w-fit items-center rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-rd-muted no-underline hover:text-primary"
			>
				{versionText}
			</a>
		{/if}

		<section
			class="rd-squircle rd-shadow-inset mb-4 mt-3 grid min-h-[4.75rem] grid-cols-[1fr_auto] items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4"
		>
			<div class="min-w-0">
				<p class="mb-1.5 text-xs font-normal leading-none text-primary">url preview</p>
				<p class="truncate text-2xl italic leading-tight text-rd-ink-soft/80 lg:text-xl">
					<span class="font-normal">{qrDomain}/</span><span
						class="font-light underline decoration-primary/50 decoration-2 underline-offset-4"
						>{shortIdDisplay}</span
					>
				</p>
			</div>
			<div class="flex gap-2">
				<QrDrawer
					{qrUrl}
					{shortIdDisplay}
					triggerClass="rd-shadow-nav size-10 rounded-2xl border border-secondary/20 bg-secondary/20 p-0 text-foreground hover:bg-background/50"
					iconWidth="22"
					imageClass="w-[200px] rounded-b-lg shadow-lg lg:w-[350px]"
					skeletonClass="absolute left-0 top-0 h-[200px] w-[200px] lg:h-[350px] lg:w-[350px]"
					footerClass="flex w-full flex-col items-center justify-center gap-2 align-middle lg:flex-row"
					downloadButtonClass="button-download-qr align-center mb-1 mt-1 flex w-[200px] flex-row items-center justify-center text-center transition-all lg:w-[360px]"
					closeButtonClass="my-1 w-[200px] transition-all lg:w-[360px]"
				/>
				<Button
					type="button"
					variant="ghost"
					class="rd-shadow-nav size-10 rounded-2xl border border-secondary/20 bg-secondary/20 p-0 text-foreground hover:bg-background/50"
					onclick={handlePreviewCopy}
					disabled={!qrUrl}
					aria-label="copy short URL"
				>
					<Copy class="size-5" aria-hidden="true" />
				</Button>
			</div>
		</section>

		<div
			class="relative grid min-h-0 grid-cols-[minmax(0,0.9fr)_minmax(22rem,1.1fr)] items-stretch gap-4"
		>
			<section
				class="rd-squircle rd-shadow-panel relative overflow-hidden rounded-2xl border border-border bg-card px-4 pb-8 pt-4"
			>
				<form onsubmit={onFormSubmit} class="grid gap-3">
					<Label for="url-desktop-redesign" class="pl-1 text-xs font-normal text-foreground"
						>paste your long ass URL here</Label
					>
					<div class="has-[input:focus]:rd-shadow-focus flex items-center rounded-2xl">
						<input
							onpaste={handleInputOnPaste}
							onfocus={onFirstInput}
							oninput={onFirstInput}
							id="url-desktop-redesign"
							type="url"
							placeholder={isExpandingUrl
								? 'Expanding link...'
								: 'https://open.spotify.com/xxxx....'}
							bind:value={inputText}
							class="inverseShadow h-10 w-full rounded-l-2xl border border-border bg-background/20 px-3 text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
							required
							disabled={isExpandingUrl}
						/>
						<button
							type="button"
							onclick={() => handlePaste()}
							disabled={isExpandingUrl}
							aria-label="paste URL"
							class="rd-shadow-raised flex h-10 w-14 items-center justify-center rounded-r-2xl border border-secondary/20 bg-transparent p-0 text-foreground transition-colors hover:bg-background/50 active:bg-primary active:text-card"
						>
							<ClipboardPaste class="size-5 text-inherit" aria-hidden="true" />
						</button>
					</div>

					<HomeCustomizeControls
						variant="desktop"
						bind:customizeExpanded
						bind:selected
						bind:customShortId
						{domainList}
						{selectedLabel}
						{shortIdDisplay}
						{slugInputClass}
						{isCustomSlugProvided}
						{sanitizedCustomShortId}
						{reservedSlug}
						{slugChecking}
						{slugCheckError}
						{slugAvailable}
						{strings}
						{updateCustomShortId}
					/>

					{#if turnstileActive && visible}
						<div class="flex justify-center overflow-hidden">
							<HomeTurnstile
								siteKey={turnstileKey}
								bind:reset
								bind:turnstileResponse
								bind:turnstileStatus
								bind:visible
							/>
						</div>
					{/if}

					<HomeSubmitButton
						{loading}
						{maintenanceActive}
						{turnstileStatus}
						disabled={buttonDisabled}
						class="submit-button align-center rd-shadow-submit m-auto flex w-full flex-row items-center justify-center gap-2 rounded-xl text-center transition-all {loading
							? 'bg-secondary text-foreground'
							: ''}"
					/>
				</form>
				<p class="mt-4 text-xs leading-tight text-rd-muted">
					by continuing, you agree to
					<a href={resolve('/@/about/privacy')} class="underline">privacy policy</a> and
					<a href={resolve('/@/about/terms')} class="underline">terms</a>.
				</p>
			</section>

			<HomeLinkTabs
				variant="desktop"
				{records}
				{topRecords}
				{ownedLinks}
				bind:activeTab
				{recentLoading}
				{topLoading}
				{ownedLinksLoading}
				{requestDeleteOwnedLink}
				{deletingOwnedLinkId}
				{pendingDeleteLink}
				{deleteTurnstileVisible}
				deleteTurnstileActive={turnstileActive}
				bind:deleteTurnstileReset
				bind:deleteTurnstileStatus
				{turnstileKey}
				{handleDeleteTurnstileCallback}
				{resetDeleteTurnstile}
			/>
		</div>
		<section class="banner-dono mt-12">
			<a
				href="https://ko-fi.com/freqtion"
				target="_blank"
				rel="noreferrer"
				class="rd-squircle group relative mx-auto block h-32 w-[38rem] overflow-hidden rounded-[9px] bg-card text-secondary-foreground no-underline shadow-[inset_0px_5px_4px_0px_rgba(21,19,27,0.46)] outline-none transition-transform duration-200 hover:no-underline focus:no-underline focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
				aria-label="Support sptfy.in on Ko-fi"
			>
				<BannerDonoShader />
				<div
					class="pointer-events-none absolute right-0 top-0 h-full w-1/2 rounded-[9px]"
					style="background-image: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(27, 25, 31, 1) 75%);"
				></div>
				<div
					class="pointer-events-none absolute right-0 top-0 h-full w-1/2 rounded-[9px] opacity-90 mix-blend-color-dodge"
					style="background-image: radial-gradient(92% 145% at 84% -9%, rgba(95, 237, 156, 0.98) 0%, rgba(78, 184, 125, 0.74) 17%, rgba(61, 131, 94, 0.5) 33%, rgba(44, 78, 62, 0.24) 49%, rgba(27, 25, 31, 0) 70%);"
				></div>
				<div
					class="pointer-events-none absolute right-0 top-0 h-full w-1/2 rounded-[9px] opacity-95 mix-blend-color-dodge"
					style="background-image: radial-gradient(90% 140% at 84% -9%, rgba(24, 241, 227, 0.92) 0%, rgba(25, 187, 178, 0.68) 17%, rgba(25, 133, 129, 0.45) 33%, rgba(26, 79, 80, 0.22) 49%, rgba(27, 25, 31, 0) 70%);"
				></div>
				<div
					class="pointer-events-none absolute bottom-0 left-0 h-full w-2/3 rounded-[9px] opacity-70 mix-blend-color-dodge"
					style="background-image: radial-gradient(80% 85% at 0% 100%, rgba(89, 255, 155, 0.24) 0%, rgba(61, 131, 94, 0.14) 34%, rgba(27, 25, 31, 0) 72%);"
				></div>
				<div
					class="pointer-events-none absolute inset-0 rounded-[9px] shadow-[inset_0px_5px_4px_0px_rgba(21,19,27,0.46)]"
				></div>

				<div
					class="pointer-events-none absolute right-8 top-[27px] w-[8.95rem] text-right text-secondary-foreground no-underline"
				>
					<p class="mb-[4px] text-[13px] font-light leading-[1.115] tracking-[-0.54px]">
						°⋆.࿔*:･&nbsp;&nbsp;&nbsp;&nbsp; ദ്ദി ^-⩊-^≼
					</p>
					<h2 class="whitespace-nowrap text-[20px] font-normal leading-[1] tracking-[-1.6px]">
						<span class="block">sptfy.in&nbsp;&nbsp;is&nbsp;&nbsp;entirely</span>
						<span class="block">user funded</span>
					</h2>
					<p class="mt-[6px] text-[13px] font-medium italic leading-[0.885] text-rd-yellow">
						consider supporting?
					</p>
				</div>
			</a>
		</section>
	</div>
</div>
