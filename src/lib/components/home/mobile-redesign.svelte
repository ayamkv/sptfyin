<script>
	import { fade } from 'svelte/transition';
	import { resolve } from '$app/paths';

	import { Button } from '$lib/components/ui/button';
	import BannerDonoShader from '$lib/components/home/banner-dono-shader.svelte';
	import HomeSubmitButton from '$lib/components/home/home-submit-button.svelte';
	import HomeTurnstile from '$lib/components/home/home-turnstile.svelte';
	import HomeCustomizeControls from '$lib/components/home/home-customize-controls.svelte';
	import HomeLinkTabs from '$lib/components/home/home-link-tabs.svelte';
	import QrDrawer from '$lib/components/home/qr-drawer.svelte';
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

	let statPills = $derived([
		{
			icon: 'lucide:link',
			text: linkCount,
			cssClass: 'mobile-home-pill-links',
			left: 'left-[4.25rem]',
			top: 'top-[3.0625rem]',
			w: 'w-[3.5625rem]',
			h: 'h-[0.9375rem]',
			rotation: 'rotate-[6deg]',
			iconW: '10',
			textSize: 'text-[0.5625rem]'
		},
		{
			icon: null,
			text: versionText,
			cssClass: 'mobile-home-pill-version',
			left: 'left-[8.9375rem]',
			top: 'top-[3.1875rem]',
			w: 'w-[1.9375rem]',
			h: 'h-[1.125rem]',
			rotation: 'rotate-[-8deg]',
			iconW: null,
			textSize: 'text-[0.75rem]'
		},
		{
			icon: 'lucide:pointer',
			text: clickCount,
			cssClass: 'mobile-home-pill-clicks',
			left: 'left-[12.0625rem]',
			top: 'top-[3rem]',
			w: 'w-[3.4375rem]',
			h: 'h-5',
			rotation: 'rotate-[-4deg]',
			iconW: '14',
			textSize: 'text-[0.75rem]'
		}
	]);

	const footerLinks = [
		{ href: 'https://status.sptfy.in', external: true, label1: 'server', label2: 'status' },
		{ href: '/@/about/terms', external: false, label1: 'terms', label2: null },
		{ href: '/@/about/privacy', external: false, label1: 'privacy', label2: null },
		{ href: '/@/about/socials', external: false, label1: 'contact', label2: null }
	];

	function onFormSubmit(event) {
		event.preventDefault();
		handleSubmit(event);
	}
</script>

<div
	class="mobile-home-root relative mx-auto h-dvh w-full overflow-hidden bg-card text-foreground md:hidden"
>
	<div
		class="mobile-home-shell rd-squircle border-3 absolute left-3.5 top-[0.6875rem] mb-2 h-[calc(100dvh-7rem)] max-h-[100dvh] w-[calc(100%-1.8125rem)] max-w-[calc(100dvw-1.8125rem)] overflow-y-auto rounded-2xl border-border bg-background/50"
	>
		<div
			class="mobile-home-content absolute left-1/2 top-8 grid min-h-[calc(100%-2rem)] min-w-[20rem] max-w-[24rem] -translate-x-1/2 grid-rows-[auto_auto_1fr] gap-y-3"
		>
			{#if turnstileActive && visible}
				<div
					class="mobile-home-turnstile absolute left-1/2 top-0 z-30 w-[18.75rem] -translate-x-1/2 translate-y-[7rem]"
					in:fade|global={{ duration: 180 }}
				>
					<HomeTurnstile
						siteKey={turnstileKey}
						bind:reset
						bind:turnstileResponse
						bind:turnstileStatus
						bind:visible
					/>
				</div>
			{/if}
			<header
				class="mobile-home-header relative mt-4 {showLatestUpdate
					? 'h-[8.125rem]'
					: 'h-[5.25rem]'} w-[20rem]"
			>
				<h1
					class="mobile-home-logo ss03 absolute left-[4.75rem] top-0 flex h-12 w-[10.9375rem] items-center justify-center font-jak-display text-5xl font-black leading-none text-primary"
				>
					sptfy.in
				</h1>

				{#each statPills as pill (pill.cssClass)}
					<div
						class="{pill.cssClass} rd-squircle rd-shadow-lift absolute rounded-full {pill.left} {pill.top} flex {pill.h} {pill.w} {pill.rotation} items-center justify-center gap-px bg-rd-yellow px-2 py-0.5 {pill.textSize} font-semibold leading-none text-rd-on-accent"
					>
						{#if pill.icon}
							<iconify-icon icon={pill.icon} width={pill.iconW}></iconify-icon>
						{/if}
						{#if pill.icon && statsLoading}
							<span class="inline-block h-2 w-6 animate-pulse rounded bg-rd-on-accent/25"></span>
						{:else}
							<span>{pill.text}</span>
						{/if}
					</div>
				{/each}

				{#if showLatestUpdate && latestUpdate}
					<a
						href={resolve(latestUpdateHref)}
						onclick={handleLatestUpdateClick}
						class="mobile-home-changelog rd-squircle rd-shadow-inset absolute left-px top-[6.3125rem] flex h-[1.8125rem] w-[19.75rem] items-center gap-1 overflow-hidden rounded-2xl bg-card px-3 text-[0.5625rem] leading-none text-rd-ink-soft/80 no-underline"
					>
						<iconify-icon icon="lucide:sparkles" width="14" class="shrink-0 text-primary"
						></iconify-icon>
						<span class="font-bold not-italic text-primary">updates:</span>
						<span class="truncate italic underline">{latestUpdate.chip}</span>
					</a>
				{/if}
			</header>

			<section
				class="mobile-home-url-preview rd-squircle rd-shadow-inset relative h-[4.1875rem] w-full rounded-2xl border border-border bg-card px-3.5 py-[0.8125rem]"
			>
				<div
					class="mobile-home-url-preview-header absolute left-3.5 top-[0.9375rem] flex h-[0.9375rem] items-center gap-1 text-[0.625rem] font-normal leading-none text-primary"
				>
					<span>url preview</span>
				</div>
				<p
					class="mobile-home-url-preview-url absolute left-3.5 top-[2.25rem] h-[1rem] w-[11.875rem] overflow-hidden whitespace-nowrap text-base italic leading-none text-rd-ink-soft/80"
				>
					<span class="font-normal">{qrDomain}/</span><span
						class="font-light underline decoration-primary/50">{shortIdDisplay}</span
					>
				</p>
				<div
					class="mobile-home-url-preview-actions absolute left-[13.3125rem] top-[0.875rem] flex h-10 w-[5.6875rem] gap-1.5"
				>
					<QrDrawer
						{qrUrl}
						{shortIdDisplay}
						triggerClass="rd-shadow-nav size-10 rounded-2xl border border-secondary/20 bg-secondary/20 p-0 text-foreground"
						iconWidth="24"
					/>
					<Button
						type="button"
						variant="ghost"
						class="rd-shadow-nav size-10 rounded-2xl border border-secondary/20 bg-secondary/20 p-0 text-foreground"
						onclick={handlePreviewCopy}
						aria-label="copy short URL"
					>
						<iconify-icon icon="lucide:copy" width="24"></iconify-icon>
					</Button>
				</div>
			</section>
			<div class="section-2 min-h-0">
				<section
					class="mobile-home-main-box rd-squircle rd-shadow-panel max-h-[12.9375rem] w-full overflow-y-auto rounded-2xl border border-border bg-card px-3.5 py-3"
				>
					<form onsubmit={onFormSubmit} class="mobile-home-main-box-form grid gap-2 pt-2">
						<div
							class="mobile-home-main-box-input-row has-[input:focus]:rd-shadow-focus flex items-center rounded-2xl"
						>
							<div class="flex-1">
								<input
									onpaste={handleInputOnPaste}
									onfocus={onFirstInput}
									oninput={onFirstInput}
									id="url-mobile"
									type="url"
									placeholder={isExpandingUrl
										? 'Expanding link...'
										: 'https://open.spotify.com/xxxx....'}
									bind:value={inputText}
									class="inverseShadow h-10 w-full rounded-l-2xl border border-border bg-background/20 px-3 text-[0.625rem] text-foreground outline-none placeholder:text-muted-foreground/55"
									required
									disabled={isExpandingUrl}
								/>
							</div>
							<div class="">
								<button
									type="button"
									onclick={() => handlePaste()}
									disabled={isExpandingUrl}
									aria-label="paste URL"
									class="rd-shadow-raised hover:inverseShadow flex h-10 w-14 items-center justify-center rounded-r-2xl border border-secondary/20 bg-transparent p-0 text-foreground transition-colors hover:bg-background/50 active:bg-primary active:text-card"
								>
									<iconify-icon icon="lucide:clipboard-paste" width="20" class="text-inherit"
									></iconify-icon>
								</button>
							</div>
						</div>

						<HomeCustomizeControls
							variant="mobile"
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

						<HomeSubmitButton
							{loading}
							{maintenanceActive}
							{turnstileStatus}
							disabled={buttonDisabled}
							class="submit-button align-center rd-shadow-submit m-auto flex w-full flex-row items-center justify-center gap-2 rounded-xl text-center
								{loading ? 'rd-shadow-submit bg-secondary text-foreground' : ''}
								transition-all"
						/>
					</form>
					<div class="mobile-home-main-box-continue my-2">
						<p class="text-[0.5625rem] leading-tight text-rd-muted">
							by continuing, you agree to
							<a href={resolve('/@/about/privacy')} class="underline">privacy policy</a> and
							<a href={resolve('/@/about/terms')} class="underline">terms</a>.
						</p>
					</div>
				</section>

				<div
					class="mobile-home-footer-bar rd-squircle rd-shadow-inset relative z-[-1] -mt-[0.5rem] ml-auto flex h-[2.875rem] w-[12.4375rem] items-center justify-center gap-4 rounded-b-2xl bg-card px-4 pt-2 leading-none"
				>
					{#each footerLinks as link (link.label1)}
						{#if link.external}
							<button
								type="button"
								onclick={() => globalThis.open(link.href, '_blank', 'noopener,noreferrer')}
								class="text-center text-[0.5rem] leading-none text-rd-muted underline underline-offset-1"
								>{link.label1}{#if link.label2}<br />{link.label2}{/if}</button
							>
						{:else}
							<a
								href={resolve(link.href)}
								class="text-center text-[0.5rem] leading-none text-rd-muted underline underline-offset-1"
								>{link.label1}{#if link.label2}<br />{link.label2}{/if}</a
							>
						{/if}
					{/each}
				</div>

				<div class="mobile-home-links-wrapper -mt-3">
					<div
						class="mobile-home-links-tab rd-shadow-inset relative z-[-1] grid h-[3.375rem] w-[5.1875rem] grid-rows-[auto_auto_1fr] rounded-t-2xl bg-card"
					>
						<p class="mt-2 text-center text-[0.625rem] leading-[0.8125rem] text-rd-muted">links</p>
					</div>
					<HomeLinkTabs
						variant="mobile"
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

				<section class="mobile-home-dono mt-3 pb-5">
					<a
						href="https://ko-fi.com/freqtion"
						target="_blank"
						rel="noreferrer"
						class="rd-squircle group relative block h-[6.75rem] w-full overflow-hidden rounded-[9px] bg-card text-secondary-foreground no-underline shadow-[inset_0px_5px_4px_0px_rgba(21,19,27,0.46)] outline-none focus:no-underline focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
						aria-label="Support sptfy.in on Ko-fi"
					>
						<BannerDonoShader />
						<div
							class="pointer-events-none absolute right-0 top-0 h-full w-2/3 rounded-[9px]"
							style="background-image: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(27, 25, 31, 0.96) 78%);"
						></div>
						<div
							class="pointer-events-none absolute right-0 top-0 h-full w-2/3 rounded-[9px] opacity-90 mix-blend-color-dodge"
							style="background-image: radial-gradient(92% 145% at 84% -9%, rgba(95, 237, 156, 0.98) 0%, rgba(78, 184, 125, 0.74) 17%, rgba(61, 131, 94, 0.5) 33%, rgba(44, 78, 62, 0.24) 49%, rgba(27, 25, 31, 0) 70%);"
						></div>
						<div
							class="pointer-events-none absolute inset-0 rounded-[9px] shadow-[inset_0px_5px_4px_0px_rgba(21,19,27,0.46)]"
						></div>

						<div
							class="pointer-events-none absolute right-5 top-[1.1875rem] w-[8.25rem] text-right text-secondary-foreground no-underline"
						>
							<p class="mb-[4px] text-[0.6875rem] font-light leading-none tracking-[-0.04em]">
								°⋆.࿔*:･&nbsp;&nbsp; ദ്ദി ^-⩊-^≼
							</p>
							<h2 class="text-[1.0625rem] font-normal leading-none tracking-[-0.08em]">
								<span class="block">sptfy.in is entirely</span>
								<span class="block">user funded</span>
							</h2>
							<p class="mt-[6px] text-[0.75rem] font-medium italic leading-none text-rd-yellow">
								consider supporting?
							</p>
						</div>
					</a>
				</section>
			</div>
		</div>
	</div>
</div>
