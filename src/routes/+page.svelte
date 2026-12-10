<script>
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';

	import { generateRandomURL, getRecentRecords, isSlugAvailable } from '$lib/pocketbase';
	import { clearHomeDataCache, getHomeData } from '$lib/homeDataCache';
	import { findUrl, isSpotifyShortLink, sanitizeCustomSlug } from '$lib/utils';
	import { isMaintenanceActive } from '$lib/maintenance';
	import { isReservedRootSlug } from '$lib/reserved-slugs';
	import {
		APP_VERSION,
		latestRelease,
		isReleaseFresh,
		releaseHref,
		releaseSeenStorageKey
	} from '$lib/updates/releases';
	import { strings } from '$lib/localization/languages/en.json';

	import DesktopHomeRedesign from '$lib/components/home/desktop-redesign.svelte';
	import MobileHomeRedesign from '$lib/components/home/mobile-redesign.svelte';
	import HomeErrorDialog from '$lib/components/home/home-error-dialog.svelte';

	let visible = $state(false);
	let customizeExpanded = $state(false);
	let customShortId = $state('');
	let turnstileResponse = $state();
	let turnstileStatus = $state('pending'); // 'pending' | 'verifying' | 'verified' | 'error' | 'expired'
	let footerHeight = $state(0);
	let cornerSize = $derived(footerHeight / 2);
	let isIOS = false;
	let isFirefox = false;
	let records = $state([]);
	let ownedLinks = $state([]);
	let topRecords = $state([]);
	let activeTab = $state('recent');
	let loading = $state(false);
	let recentLoading = $state(true);
	let topLoading = $state(false);
	let ownedLinksLoading = $state(false);
	let deletingOwnedLinkId = $state('');
	let pendingDeleteLink = $state(null);
	let deleteTurnstileVisible = $state(false);
	let deleteTurnstileReset = $state();
	let deleteTurnstileStatus = $state('pending');
	let turnstileKey = import.meta.env.VITE_CF_SITE_KEY;
	let reset = $state();
	let preGeneratedUrlId = $state();
	let lastCreatedShortId = $state();
	let maintenanceNow = $state(Date.now());
	let maintenanceActive = $derived(isMaintenanceActive(maintenanceNow));
	let isDesktopViewport = $state(false);
	let viewportReady = $state(false);
	let latestUpdate = latestRelease;
	let releaseNow = $state(new Date());
	let latestUpdateSeen = $state(false);
	let latestUpdateHref = $derived(latestUpdate ? releaseHref(latestUpdate) : '/@/updates');
	let showLatestUpdate = $derived(
		latestUpdate && isReleaseFresh(latestUpdate, releaseNow) && !latestUpdateSeen
	);

	// Domain selection must be defined before QR derivations
	let selected = $state('sptfy.in');
	const domainList = [
		{ value: 'sptfy.in', label: 'sptfy.in' },
		{ value: 'artist', label: 'artist.sptfy.in', disabled: false },
		{ value: 'profile', label: 'profile.sptfy.in', disabled: false },
		{ value: 'playlist', label: 'playlist.sptfy.in', disabled: false },
		{ value: 'track', label: 'track.sptfy.in', disabled: false },
		{ value: 'COMING SOON', label: '--- COMING SOON ---', disabled: true },
		{ value: 'album', label: 'album.sptfy.in', disabled: true }
	];
	let selectedLabel = $derived(domainList.find((d) => d.value === selected)?.label ?? 'sptfy.in');

	// Make shortIdDisplay reactive to show either custom slug or generated URL
	let shortIdDisplay = $derived(
		customShortId && customShortId.length > 0
			? customShortId
			: lastCreatedShortId || preGeneratedUrlId || '****'
	);

	let sanitizedCustomShortId = $derived(sanitizeCustomSlug(customShortId));

	function updateCustomShortId(value) {
		const sanitized = sanitizeCustomSlug(value);
		customShortId = sanitized;
		checkSlugAvailability(sanitized);
	}

	let qrDomain = $derived(selected === 'sptfy.in' ? 'sptfy.in' : `${selected}.sptfy.in`);
	let qrUrl = $derived(
		`https://api.qrserver.com/v1/create-qr-code?size=350x350&margin=20&data=https://${qrDomain}/${shortIdDisplay}`
	);
	let previewShortURL = $derived(`https://${qrDomain}/${shortIdDisplay}`);
	let inputText = $state(null);
	let isError = $state(false);
	let alertDialogTitle = $state('');
	let alertDialogDescription = $state('');
	let errorIconDefault = 'fluent-emoji:crying-cat';
	let errorIcon = $state(errorIconDefault);
	let errorCode = $state();
	let fullShortURL = $state();
	let errorMessage = $state();
	let isExpandingUrl = $state(false);

	let isInputTextEmpty = $derived(
		inputText === null || inputText === '' || inputText === undefined
	);

	let totalLinkCreated = $state();
	let totalClicks = $state();

	function showErrorDialog({
		title,
		description,
		icon = errorIconDefault,
		message = null,
		code = null
	}) {
		errorMessage = message;
		errorCode = code;
		errorIcon = icon;
		alertDialogTitle = title;
		alertDialogDescription = description;
		isError = true;
	}

	async function loadHomeData() {
		recentLoading = true;
		topLoading = true;
		try {
			const [cachedData, recentResponse] = await Promise.all([getHomeData(), getRecentRecords()]);
			topRecords = cachedData.top || [];
			totalLinkCreated = cachedData.totalLinkCreated;
			totalClicks = cachedData.totalClicks;
			records = recentResponse.items;
		} catch (err) {
			console.error(err);
			errorMessage = 'An error occurred while fetching data.';
		} finally {
			recentLoading = false;
			topLoading = false;
		}
	}

	async function loadOwnedLinks() {
		ownedLinksLoading = true;
		try {
			const response = await fetch('/api/links?perPage=3&page=1');
			if (!response.ok) {
				ownedLinks = [];
				return;
			}

			const data = await response.json();
			ownedLinks = data.items || [];
		} catch (err) {
			console.error('[Home] Failed to load owned links:', err);
			ownedLinks = [];
		} finally {
			ownedLinksLoading = false;
		}
	}

	onMount(async () => {
		preGeneratedUrlId = await generateRandomURL();
		await Promise.all([loadHomeData(), loadOwnedLinks()]);
	});

	onMount(() => {
		const mediaQuery = window.matchMedia('(min-width: 768px)');
		const updateViewport = () => {
			isDesktopViewport = mediaQuery.matches;
		};

		updateViewport();
		viewportReady = true;
		visible = true;
		mediaQuery.addEventListener('change', updateViewport);

		return () => mediaQuery.removeEventListener('change', updateViewport);
	});

	onMount(() => {
		releaseNow = new Date();

		if (latestUpdate) {
			latestUpdateSeen = localStorage.getItem(releaseSeenStorageKey(latestUpdate)) === '1';
		}

		const ua = navigator.userAgent.toLowerCase();
		isIOS = ua.includes('iphone os') || (ua.includes('mac os') && navigator.maxTouchPoints > 0);
		isFirefox = ua.includes('firefox/');
	});

	function handleLatestUpdateClick() {
		if (!browser || !latestUpdate) return;

		localStorage.setItem(releaseSeenStorageKey(latestUpdate), '1');
		latestUpdateSeen = true;
	}

	onMount(() => {
		const interval = setInterval(() => {
			maintenanceNow = Date.now();
		}, 1000);

		return () => clearInterval(interval);
	});

	/**
	 * Expand a shortened Spotify URL (spotify.link) to the full open.spotify.com URL
	 * @param {string} url - The URL to expand
	 * @returns {Promise<string|null>} - The expanded URL or null if expansion failed
	 */
	async function expandSpotifyUrl(url) {
		if (!isSpotifyShortLink(url)) {
			return url;
		}

		isExpandingUrl = true;

		try {
			const response = await fetch('/api/expand-url', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ url })
			});

			if (!response.ok) {
				const err = await response.json();
				console.error('[Main] URL expansion failed:', err);
				toast.error('Failed to expand link', {
					description: err.message || 'Could not resolve the Spotify link'
				});
				return null;
			}

			const data = await response.json();

			if (data.wasExpanded) {
				toast.success('Link expanded!', {
					description: 'Spotify short link resolved successfully'
				});
			}

			return data.expanded;
		} catch (err) {
			console.error('[Main] URL expansion error:', err);
			toast.error('Failed to expand link', {
				description: 'Network error while resolving the link'
			});
			return null;
		} finally {
			isExpandingUrl = false;
		}
	}

	async function handlePaste() {
		try {
			const permission = await navigator.permissions.query({ name: 'clipboard-read' });

			if (permission.state === 'granted' || permission.state === 'prompt') {
				const text = await navigator.clipboard.readText();
				let extractedUrl = findUrl(text);

				if (extractedUrl && isSpotifyShortLink(extractedUrl)) {
					inputText = extractedUrl;

					const expandedUrl = await expandSpotifyUrl(extractedUrl);
					if (expandedUrl) {
						inputText = expandedUrl;
					} else {
						inputText = null;
					}
					return;
				}

				setTimeout(() => {
					inputText = extractedUrl;

					if (inputText === null) {
						setTimeout(() => {
							showErrorDialog({
								title: strings.ErrorClipboardNoSpotifyURLTitle,
								description: strings.ErrorClipboardNoSpotifyURLDesc,
								icon: strings.ErrorClipboardNoSpotifyURLIcon
							});
						}, 1);
					}
				}, 4);
			} else {
				showErrorDialog({
					title: strings.ErrorClipboardPermTitle,
					description: strings.ErrorClipboardPermissionDesc
				});
			}
		} catch (e) {
			let errText = String(e).toLowerCase();

			if (errText.includes('denied')) isError = true;
			console.error('Failed to read clipboard: ', errText);
			if (errText.includes('function') && isFirefox)
				alert('Firefox does not support clipboard access');
			if (errText.includes('dismissed') || isIOS)
				alert(
					'Sorry! iOS Safari does not support clipboard access, so you have to paste manually 😔'
				);
		}
	}

	async function handleInputOnPaste() {
		try {
			const text = await navigator.clipboard.readText();
			let extractedUrl = findUrl(text);

			if (extractedUrl && isSpotifyShortLink(extractedUrl)) {
				inputText = extractedUrl;

				const expandedUrl = await expandSpotifyUrl(extractedUrl);
				if (expandedUrl) {
					inputText = expandedUrl;
				} else {
					inputText = null;
					showErrorDialog({
						title: strings.ErrorClipboardNoSpotifyURLTitle,
						description: 'Could not resolve the Spotify short link',
						icon: strings.ErrorClipboardNoSpotifyURLIcon
					});
				}
				return;
			}

			inputText = extractedUrl;
			setTimeout(() => {
				if (inputText === null) {
					setTimeout(() => {
						showErrorDialog({
							title: strings.ErrorClipboardNoSpotifyURLTitle,
							description: strings.ErrorClipboardNoSpotifyURLDesc,
							icon: strings.ErrorClipboardNoSpotifyURLIcon
						});
					}, 1);
				}
			}, 4);
		} catch (err) {
			console.error(err);
		}
	}

	let promiseResolve;

	// Realtime slug availability state and helpers
	let slugAvailable = $state(null);
	let slugChecking = $state(false);
	let slugCheckError = $state('');
	let lastSlugCheckId = 0;
	let slugCheckTimeout;

	let isCustomSlugProvided = $derived(
		!!sanitizedCustomShortId && sanitizedCustomShortId.length > 0
	);
	let reservedSlug = $derived(isCustomSlugProvided && isReservedRootSlug(sanitizedCustomShortId));

	let slugInputClass = $derived(
		!isCustomSlugProvided
			? ''
			: sanitizedCustomShortId.length < 4 || reservedSlug || slugAvailable === false
				? 'border-red-500 focus-visible:ring-red-500'
				: slugChecking
					? 'border-yellow-400 focus-visible:ring-yellow-400'
					: slugAvailable === true
						? 'border-emerald-400 focus-visible:ring-emerald-400'
						: ''
	);

	let customSlugInvalidOrChecking = $derived(
		isCustomSlugProvided &&
			(sanitizedCustomShortId.length < 4 ||
				reservedSlug ||
				slugChecking ||
				slugAvailable === false ||
				!!slugCheckError)
	);
	let buttonDisabled = $derived(loading || customSlugInvalidOrChecking || maintenanceActive);

	function clearSlugCheckTimeout() {
		if (slugCheckTimeout) {
			clearTimeout(slugCheckTimeout);
			slugCheckTimeout = null;
		}
	}

	function resetSlugCheckState() {
		clearSlugCheckTimeout();
		lastSlugCheckId += 1;
		slugCheckError = '';
		slugAvailable = null;
		slugChecking = false;
	}

	function checkSlugAvailability(slug) {
		clearSlugCheckTimeout();
		const runId = ++lastSlugCheckId;

		slugCheckError = '';

		if (!slug || slug.length < 4) {
			slugAvailable = null;
			slugChecking = false;
			return;
		}

		if (isReservedRootSlug(slug)) {
			slugAvailable = false;
			slugChecking = false;
			return;
		}

		slugChecking = true;
		slugCheckTimeout = setTimeout(async () => {
			try {
				const available = await isSlugAvailable(slug);
				if (runId !== lastSlugCheckId) return;
				slugAvailable = available;
			} catch (err) {
				if (runId !== lastSlugCheckId) return;
				console.error('slug check failed', err);
				slugCheckError = 'check_failed';
				slugAvailable = null;
			} finally {
				if (runId === lastSlugCheckId) {
					slugChecking = false;
				}
			}
		}, 350);
	}

	const handleSubmit = async () => {
		const promise = new Promise(function (resolvePromise) {
			promiseResolve = resolvePromise;
		});
		loading = true;

		const finalCustomShortId = sanitizedCustomShortId;

		if (isReservedRootSlug(finalCustomShortId)) {
			showErrorDialog({
				title: strings.ErrorCustomShortIdRouteTitle,
				description: strings.ErrorCustomShortIdRouteDesc,
				icon: strings.ErrorCustomShortIdRouteIcon
			});
			loading = false;
			return;
		}

		if (!turnstileResponse) {
			showErrorDialog({
				title: strings.ErrorTurnstilePendingTitle,
				description: strings.ErrorTurnstilePendingDesc,
				icon: strings.ErrorTurnstilePendingIcon
			});
			loading = false;
			return;
		}

		let url_id = finalCustomShortId;

		if (!finalCustomShortId) {
			url_id = preGeneratedUrlId;
			preGeneratedUrlId = await generateRandomURL();
		}
		inputText = findUrl(inputText);
		let dataForm = {
			from: inputText,
			id_url: url_id,
			subdomain: selected,
			enable: true
		};
		try {
			const originalInputText = inputText;
			const response = await fetch('/api/links', {
				method: 'POST',
				headers: {
					'content-type': 'application/json'
				},
				body: JSON.stringify({
					...dataForm,
					turnstileToken: turnstileResponse
				})
			});

			if (!response.ok) {
				const responseData = await response.json().catch(() => null);
				const requestError = new Error('Create failed');
				requestError.response = {
					status: response.status,
					data: responseData
				};
				throw requestError;
			}

			inputText = '';
			customShortId = '';
			resetSlugCheckState();
			lastCreatedShortId = url_id;
			await loadOwnedLinks();

			const newRecord = {
				id_url: url_id,
				from: originalInputText,
				created: new Date().toISOString(),
				subdomain: selected
			};
			records = [newRecord, ...records].slice(0, 2);
			totalLinkCreated = (totalLinkCreated || 0) + 1;
			clearHomeDataCache();

			toast.promise(promise, {
				class: 'my-toast',
				description: 'The link has been shortened!',
				loading: 'Loading...',
				success: () => 'Success 🥳 ',
				error: () => 'Error... :( Try again!'
			});
			reset?.();
			turnstileResponse = undefined;
			turnstileStatus = 'pending';
			visible = true;
			promiseResolve();
			loading = false;
			fullShortURL = `https://${selected === 'sptfy.in' ? 'sptfy.in' : `${selected}.sptfy.in`}/${url_id}`;
		} catch (err) {
			loading = false;
			const nextMessage = err.response?.data ?? null;
			const nextCode = err.response?.status ?? null;
			let nextTitle = strings.ErrorCreateRecordTitle;
			let nextDescription = strings.ErrorCreateRecordDesc;
			let nextIcon = errorIconDefault;

			if (err.response?.status === 400) {
				const errorData = err.response?.data;
				if (errorData?.verification || errorData?.code === 'validation_invalid_value') {
					nextIcon = strings.ErrorTurnstileValidationIcon;
					nextTitle = strings.ErrorTurnstileValidationTitle;
					nextDescription = strings.ErrorTurnstileValidationDesc;
					reset?.();
					turnstileResponse = undefined;
					turnstileStatus = 'pending';
					visible = true;
				} else if (errorData?.id_url?.code === 'validation_not_unique') {
					nextIcon = strings.ErrorCustomShortIdExistsIcon;
					nextTitle = strings.ErrorCustomShortIdExistsTitle;
					nextDescription = strings.ErrorCustomShortIdExistsDesc;
				} else if (isInputTextEmpty) {
					nextTitle = strings.ErrorCreatedRecordNoInputTitle;
					nextDescription = strings.ErrorCreatedRecordNoInputDesc;
				}
			} else if (err.response?.status === 429) {
				nextIcon = strings.ErrorRateLimitIcon;
				nextTitle = strings.ErrorRateLimitTitle;
				nextDescription = strings.ErrorRateLimitDesc;
			}

			showErrorDialog({
				title: nextTitle,
				description: nextDescription,
				icon: nextIcon,
				message: nextMessage,
				code: nextCode
			});
		}
	};

	async function handlePreviewCopy() {
		try {
			await navigator.clipboard.writeText(fullShortURL || previewShortURL);
			toast.success('copied!', {
				description: 'short link copied to your clipboard'
			});
		} catch (err) {
			console.error('Failed to copy preview URL:', err);
			toast.error('could not copy link');
		}
	}

	function resetDeleteTurnstile() {
		deleteTurnstileReset?.();
		deleteTurnstileStatus = 'pending';
		deleteTurnstileVisible = false;
	}

	function requestDeleteOwnedLink(link) {
		pendingDeleteLink = link;
		deleteTurnstileStatus = 'pending';
		deleteTurnstileVisible = true;
		deleteTurnstileReset?.();
	}

	async function deleteOwnedLink(link, turnstileToken) {
		deletingOwnedLinkId = link.id;
		try {
			const response = await fetch(`/api/links/${link.id}`, {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ turnstileToken })
			});

			if (!response.ok) {
				throw new Error(`Delete failed with status ${response.status}`);
			}

			ownedLinks = ownedLinks.filter((item) => item.id !== link.id);
			toast.success('link deleted');
		} catch (err) {
			console.error('[Home] Failed to delete owned link:', err);
			toast.error('could not delete link');
		} finally {
			deletingOwnedLinkId = '';
			pendingDeleteLink = null;
			resetDeleteTurnstile();
		}
	}

	function handleDeleteTurnstileCallback(event) {
		deleteTurnstileStatus = 'verified';
		const token = event.detail.token;
		if (pendingDeleteLink) {
			deleteOwnedLink(pendingDeleteLink, token);
		}
	}
</script>

<svelte:head>
	<meta name="twitter:card" content="summary_large_image" />
	<meta
		name="twitter:image"
		content="https://raw.githubusercontent.com/ayamkv/sptfyin/refs/heads/main/src/lib/images/og/og.png"
	/>
	<meta name="twitter:creator" content="@sptfyin" />
	<meta
		name="twitter:description"
		content="make your Spotify URLs looks clean with sptfy.in, without ads, paywalls or other nonsense. just paste the link and you're done!😸"
	/>
	<meta name="twitter:title" content="sptfyin - free spotify link shortener" />
	<meta name="twitter:image:alt" content="sptfyin - free spotify link shortener" />

	<!-- svelte-meta-tags is not yet Svelte 5-ready; inline basic SEO instead -->
	<title>sptfy.in - free spotify link shortener</title>
	<meta
		name="description"
		content="make your Spotify URLs looks clean with sptfy.in, without ads, paywalls or other nonsense. just paste the link and you're done!😸"
	/>
	<link rel="canonical" href="https://www.sptfy.in/" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://www.sptfy.in/" />
	<meta property="og:title" content="free spotify link shortener" />
	<meta
		property="og:description"
		content="make your Spotify URLs looks clean with sptfy.in, without ads, paywalls or other nonsense. just paste the link and you're done!😸"
	/>
	<meta
		property="og:image"
		content="https://raw.githubusercontent.com/ayamkv/sptfyin/refs/heads/main/src/lib/images/og/og.png"
	/>
</svelte:head>

{#if browser}
	<script
		src="https://uptime.betterstack.com/widgets/announcement.js"
		data-id="207251"
		async="async"
		type="text/javascript"
	></script>
{/if}

<div data-vaul-drawer-wrapper>
	<HomeErrorDialog
		bind:open={isError}
		title={alertDialogTitle}
		description={alertDialogDescription}
		icon={errorIcon}
		{errorMessage}
		{errorCode}
	/>

	<MobileHomeRedesign
		{totalLinkCreated}
		{totalClicks}
		{qrDomain}
		{shortIdDisplay}
		{qrUrl}
		bind:inputText
		bind:customShortId
		bind:selected
		bind:reset
		bind:turnstileResponse
		bind:turnstileStatus
		bind:customizeExpanded
		{isExpandingUrl}
		{handleInputOnPaste}
		{handlePaste}
		{updateCustomShortId}
		{handlePreviewCopy}
		{handleSubmit}
		{domainList}
		{selectedLabel}
		{slugInputClass}
		{isCustomSlugProvided}
		{sanitizedCustomShortId}
		{reservedSlug}
		{slugChecking}
		{slugCheckError}
		{slugAvailable}
		{strings}
		bind:visible
		turnstileActive={viewportReady && !isDesktopViewport}
		{turnstileKey}
		{loading}
		{buttonDisabled}
		{maintenanceActive}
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
		bind:deleteTurnstileReset
		bind:deleteTurnstileStatus
		{handleDeleteTurnstileCallback}
		{resetDeleteTurnstile}
		appVersion={APP_VERSION}
		{latestUpdate}
		{latestUpdateHref}
		{showLatestUpdate}
		{handleLatestUpdateClick}
	/>

	<div
		class="transform-y-2 relative hidden h-[96vh] flex-col items-center justify-center overflow-auto rounded-2xl border-b-4 bg-background/50 pb-0 md:mt-0 md:flex md:rounded-xl md:border-2 md:border-b-0 md:border-r-0 md:pb-0 lg:min-h-[96vh] lg:overflow-hidden"
	>
		<DesktopHomeRedesign
			{totalLinkCreated}
			{totalClicks}
			{qrDomain}
			{shortIdDisplay}
			{qrUrl}
			bind:inputText
			bind:customShortId
			bind:selected
			bind:reset
			bind:turnstileResponse
			bind:turnstileStatus
			bind:customizeExpanded
			{isExpandingUrl}
			{handleInputOnPaste}
			{handlePaste}
			{updateCustomShortId}
			{handlePreviewCopy}
			{handleSubmit}
			{domainList}
			{selectedLabel}
			{slugInputClass}
			{isCustomSlugProvided}
			{sanitizedCustomShortId}
			{reservedSlug}
			{slugChecking}
			{slugCheckError}
			{slugAvailable}
			{strings}
			bind:visible
			turnstileActive={viewportReady && isDesktopViewport}
			{turnstileKey}
			{loading}
			{buttonDisabled}
			{maintenanceActive}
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
			bind:deleteTurnstileReset
			bind:deleteTurnstileStatus
			{handleDeleteTurnstileCallback}
			{resetDeleteTurnstile}
			appVersion={APP_VERSION}
			{latestUpdate}
			{latestUpdateHref}
			{showLatestUpdate}
			{handleLatestUpdateClick}
		/>

		<!-- Popped out footer - emerges from the border -->
		<footer
			class="pointer-events-none absolute bottom-0 right-0 z-40 hidden w-full justify-end md:flex"
		>
			<div
				bind:clientHeight={footerHeight}
				class="pointer-events-auto relative -mb-1 rounded-tl-lg bg-card/95 px-5 pb-4 pt-2"
			>
				<!-- Bottom-left corner SVG -->
				<svg
					class="pointer-events-none absolute bottom-0 left-0"
					style="fill: hsl(var(--card) / 0.95); transform: translateX(-100%);"
					width={cornerSize}
					height={cornerSize}
					viewBox="0 0 39 39"
				>
					<path d="M39 39H0V38.9932C21.5849 38.7288 39 21.3744 39 0V39Z" />
				</svg>

				<!-- Top-right corner SVG -->
				<svg
					class="pointer-events-none absolute right-0 top-0"
					style="fill: hsl(var(--card) / 0.95); transform: translateY(-100%);"
					width={cornerSize}
					height={cornerSize}
					viewBox="0 0 39 39"
				>
					<path d="M39 39H0V38.9932C21.5849 38.7288 39 21.3744 39 0V39Z" />
				</svg>

				<p class="flex flex-row items-center gap-3 text-xs text-foreground/50">
					<a href={resolve('/@/about/terms')} class="transition-colors hover:text-foreground"
						>terms</a
					>
					<span class="text-foreground/20">|</span>
					<a href={resolve('/@/about/privacy')} class="transition-colors hover:text-foreground"
						>privacy</a
					>
					<span class="text-foreground/20">|</span>
					<a href={resolve('/@/about/socials')} class="transition-colors hover:text-foreground"
						>socials / contact</a
					>
					<span class="text-foreground/20">|</span>
					<a
						href="https://status.sptfy.in"
						target="_blank"
						class="transition-colors hover:text-foreground">server status</a
					>
				</p>
			</div>
		</footer>
	</div>
</div>

<style>
	:global(.betteruptime-announcement) {
		border-radius: 0.7em !important;
		background: rgba(20 17 34 / 0.43) !important;
		color: #ffffff !important;
		font-size: 14px !important;
		line-height: 1.5 !important;
		padding: 14px 16px !important;
		top: 0 !important;
		margin-top: 2em !important;
		text-align: left !important;
		padding: 1.5em !important;
		left: 10% !important;
		right: 2% !important;
		backdrop-filter: blur(10px) !important;
		outline: 1px solid rgba(255, 255, 255, 0.178) !important;
		width: 80% !important;
		max-width: 80% !important;
		z-index: 999999 !important;
		font-family: inherit !important;
	}

	:global(.betteruptime-announcement__message) {
		text-align: left !important;
		padding-left: 4px !important;
		padding-right: 45px !important;
	}

	:global(.betteruptime-announcement a) {
		color: rgba(255 255 255 / 0.43) !important;
		outline: 1px solid rgba(255, 255, 255, 0.178) !important;
		backdrop-filter: blur(10px) !important;
		text-decoration: underline !important;
	}

	:global(.betteruptime-announcement a:hover) {
		color: black !important;
		background: rgb(255, 255, 255) !important;
		outline: 1px solid rgba(255, 255, 255, 0.178) !important;
		backdrop-filter: blur(10px) !important;
		text-decoration: underline !important;
	}

	:global(.betteruptime-announcement__close) {
		position: absolute;
		top: 0;
		right: 0;
		margin-top: 1em;
		margin-right: 1em;
		padding: 0.5em !important;
		z-index: 10;
	}
</style>
