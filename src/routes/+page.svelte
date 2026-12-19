<script>
	import { homeJsonLd } from '$lib/seo';
	import { onMount } from 'svelte';
	import {
		fetchHomeLinks,
		invalidatePublicTabs,
		loadStats,
		STATS_INTERVAL
	} from '$lib/public-tabs';
	import { browser } from '$app/environment';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import 'iconify-icon';

	import { generateRandomURL, isSlugAvailable } from '$lib/pocketbase';
	import { findUrl, isSpotifyShortLink, sanitizeCustomSlug } from '$lib/utils';
	import { generateQrDataUrl } from '$lib/qr';
	import { getNextMaintenanceTransitionMs, isMaintenanceActive } from '$lib/maintenance';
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

	const { data } = $props();
	const initialLists = () => data;
	let listsChanged = false;

	let visible = $state(false);
	let customizeExpanded = $state(false);
	let customShortId = $state('');
	let turnstileResponse = $state();
	let turnstileStatus = $state('pending');

	// Turnstile tokens expire after five minutes, even after the widget is hidden.
	$effect(() => {
		if (!turnstileResponse) return;
		const timeout = setTimeout(() => {
			turnstileResponse = undefined;
			turnstileStatus = 'expired';
			visible = true;
		}, 300000);
		return () => clearTimeout(timeout);
	});
	let footerHeight = $state(0);
	let cornerSize = $derived(footerHeight / 2);
	let records = $state(initialLists().recent ?? []);
	let ownedLinks = $state([]);
	let topRecords = $state(initialLists().top ?? []);
	let activeTab = $state('recent');
	let loading = $state(false);
	let listsLoading = $state(Boolean(initialLists().pending || initialLists().hasError));
	let statsLoading = $state(true);
	let ownedLinksLoading = $state(false);
	let deletingOwnedLinkId = $state('');
	let pendingDeleteLink = $state(null);
	let deleteTurnstileVisible = $state(false);
	let deleteTurnstileReset = $state();
	let deleteTurnstileStatus = $state('pending');
	let turnstileKey = import.meta.env.VITE_CF_SITE_KEY;
	let reset = $state();
	let preGeneratedUrlId = $state();
	let preGeneratedSlugPromise = null;
	let lastCreated = $state();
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
			: (lastCreated?.subdomain === selected && lastCreated.id_url) || preGeneratedUrlId || '****'
	);

	let sanitizedCustomShortId = $derived(sanitizeCustomSlug(customShortId));

	function updateCustomShortId(value) {
		const sanitized = sanitizeCustomSlug(value);
		customShortId = sanitized;
		checkSlugAvailability(sanitized);
	}

	let qrDomain = $derived(selected === 'sptfy.in' ? 'sptfy.in' : `${selected}.sptfy.in`);
	let previewShortURL = $derived(`https://${qrDomain}/${shortIdDisplay}`);
	let canShare = $derived(
		lastCreated?.subdomain === selected && lastCreated.id_url === shortIdDisplay
	);
	let qrUrl = $derived(canShare ? generateQrDataUrl(previewShortURL) : undefined);
	let inputText = $state(null);
	let isError = $state(false);
	let alertDialogTitle = $state('');
	let alertDialogDescription = $state('');
	let errorIconDefault = 'fluent-emoji:crying-cat';
	let errorIcon = $state(errorIconDefault);
	let errorCode = $state();

	let errorMessage = $state();
	let isExpandingUrl = $state(false);

	let isInputTextEmpty = $derived(
		inputText === null || inputText === '' || inputText === undefined
	);

	let totalLinkCreated = $state(null);
	let totalClicks = $state(null);

	function ensurePreGeneratedSlug() {
		if (preGeneratedUrlId) return Promise.resolve(preGeneratedUrlId);
		if (!preGeneratedSlugPromise) {
			preGeneratedSlugPromise = generateRandomURL()
				.then((id) => {
					preGeneratedUrlId = id;
					return id;
				})
				.finally(() => {
					preGeneratedSlugPromise = null;
				});
		}
		return preGeneratedSlugPromise;
	}

	function handleFirstInput() {
		if (!preGeneratedUrlId && !preGeneratedSlugPromise) {
			void ensurePreGeneratedSlug().catch((err) => {
				console.error('[Home] Failed to pre-generate slug:', err);
			});
		}
	}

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

	async function refreshStats() {
		try {
			const stats = await loadStats();
			totalLinkCreated = stats.totalLinkCreated;
			totalClicks = stats.totalClicks;
		} catch (err) {
			console.warn('[Home] Could not refresh global counters', err);
		} finally {
			statsLoading = false;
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

			const payload = await response.json();
			ownedLinks = payload.items || [];
		} catch (err) {
			console.error('[Home] Failed to load owned links:', err);
			ownedLinks = [];
		} finally {
			ownedLinksLoading = false;
		}
	}

	onMount(() => {
		void loadOwnedLinks();
		void refreshStats();
		const pending = data.pending ?? (data.hasError ? fetchHomeLinks(fetch) : null);
		pending?.then((result) => {
			if (!listsChanged) {
				records = result.recent;
				topRecords = result.top;
			}
			listsLoading = false;
		});
		const timer = setInterval(() => {
			if (!document.hidden) void refreshStats();
		}, STATS_INTERVAL);
		return () => clearInterval(timer);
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
	});

	function handleLatestUpdateClick() {
		if (!browser || !latestUpdate) return;

		localStorage.setItem(releaseSeenStorageKey(latestUpdate), '1');
		latestUpdateSeen = true;
	}

	onMount(() => {
		const MAX_TIMEOUT_MS = 2_147_483_647;
		let timeoutId;

		const scheduleNextTransition = () => {
			const delay = getNextMaintenanceTransitionMs(Date.now());
			if (delay === null) return;

			timeoutId = setTimeout(
				() => {
					maintenanceNow = Date.now();
					scheduleNextTransition();
				},
				Math.min(delay + 50, MAX_TIMEOUT_MS)
			);
		};

		scheduleNextTransition();

		return () => {
			if (timeoutId) clearTimeout(timeoutId);
		};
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

	async function applyPastedText(rawText) {
		if (isExpandingUrl) return;
		handleFirstInput();

		const extractedUrl = findUrl(rawText);
		if (!extractedUrl) {
			inputText = '';
			showErrorDialog({
				title: strings.ErrorClipboardNoSpotifyURLTitle,
				description: strings.ErrorClipboardNoSpotifyURLDesc,
				icon: strings.ErrorClipboardNoSpotifyURLIcon
			});
			return;
		}

		if (isSpotifyShortLink(extractedUrl)) {
			inputText = extractedUrl;
			const expandedUrl = await expandSpotifyUrl(extractedUrl);
			if (expandedUrl) {
				inputText = expandedUrl;
			} else {
				inputText = '';
				showErrorDialog({
					title: strings.ErrorClipboardNoSpotifyURLTitle,
					description: 'Could not resolve the Spotify short link',
					icon: strings.ErrorClipboardNoSpotifyURLIcon
				});
			}
			return;
		}

		inputText = extractedUrl;
	}

	async function handlePaste() {
		if (isExpandingUrl) return;

		if (!navigator.clipboard?.readText) {
			toast.info('Paste manually into the URL box', {
				description: 'Long-press or use Ctrl+V / Cmd+V in the input field to paste your link.'
			});
			return;
		}

		try {
			const text = await navigator.clipboard.readText();
			await applyPastedText(text);
		} catch (e) {
			const name = e?.name || '';
			const errText = String(e || '').toLowerCase();
			console.error('Failed to read clipboard:', e);

			if (
				name === 'NotAllowedError' ||
				errText.includes('denied') ||
				errText.includes('permission')
			) {
				showErrorDialog({
					title: strings.ErrorClipboardPermTitle,
					description: strings.ErrorClipboardPermissionDesc
				});
				return;
			}

			toast.info('Paste manually into the URL box', {
				description: 'Long-press or use Ctrl+V / Cmd+V in the input field to paste your link.'
			});
		}
	}

	function handleInputOnPaste(event) {
		const pastedText = event?.clipboardData?.getData('text');
		if (!pastedText) return;

		event.preventDefault();
		void applyPastedText(pastedText);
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

		const cleanedInputUrl = findUrl(inputText);
		if (!cleanedInputUrl) {
			showErrorDialog({
				title: strings.ErrorCreatedRecordNoInputTitle,
				description: strings.ErrorCreatedRecordNoInputDesc
			});
			loading = false;
			return;
		}

		let url_id = finalCustomShortId;

		if (!finalCustomShortId) {
			try {
				url_id = preGeneratedUrlId || (await ensurePreGeneratedSlug());
				preGeneratedUrlId = undefined;
			} catch (err) {
				console.error('[Home] Failed to generate random slug:', err);
				showErrorDialog({
					title: strings.ErrorCreateRecordTitle,
					description: strings.ErrorCreateRecordDesc
				});
				loading = false;
				return;
			}
		}
		inputText = cleanedInputUrl;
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
			lastCreated = dataForm;
			listsChanged = true;
			invalidatePublicTabs();
			await loadOwnedLinks();

			const newRecord = {
				id_url: url_id,
				from: originalInputText,
				created: new Date().toISOString(),
				subdomain: dataForm.subdomain
			};
			records = [newRecord, ...records].slice(0, 4);
			if (totalLinkCreated !== null) totalLinkCreated += 1;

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
		if (!canShare) return;
		try {
			await navigator.clipboard.writeText(previewShortURL);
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

			listsChanged = true;
			invalidatePublicTabs();
			ownedLinks = ownedLinks.filter((item) => item.id !== link.id);
			records = records.filter((item) => item.id_url !== link.id_url);
			topRecords = topRecords.filter((item) => item.id_url !== link.id_url);
			if (lastCreated?.id_url === link.id_url) lastCreated = undefined;
			if (preGeneratedUrlId === link.id_url) preGeneratedUrlId = undefined;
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
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- Static JSON-LD with escaped angle brackets. -->
	{@html homeJsonLd}
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:image" content="https://sptfy.in/og.png" />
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
	<meta property="og:site_name" content="sptfy.in" />
	<meta property="og:image:alt" content="sptfy.in - free spotify link shortener" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://sptfy.in/" />
	<meta property="og:title" content="sptfy.in - free spotify link shortener" />
	<meta
		property="og:description"
		content="make your Spotify URLs looks clean with sptfy.in, without ads, paywalls or other nonsense. just paste the link and you're done!😸"
	/>
	<meta property="og:image" content="https://sptfy.in/og.png" />
</svelte:head>

{#if browser}
	<script
		src="https://uptime.betterstack.com/widgets/announcement.js"
		data-id="207251"
		async="async"
		type="text/javascript"
	></script>
{/if}

<div data-vaul-drawer-wrapper class="flex min-h-full w-full flex-1 flex-col">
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
		{statsLoading}
		onFirstInput={handleFirstInput}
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
		recentLoading={listsLoading}
		topLoading={listsLoading}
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
		class="relative hidden min-h-full w-full flex-1 flex-col items-center justify-center md:flex"
	>
		<DesktopHomeRedesign
			{totalLinkCreated}
			{totalClicks}
			{statsLoading}
			onFirstInput={handleFirstInput}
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
			recentLoading={listsLoading}
			topLoading={listsLoading}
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
		<footer class="pointer-events-none mt-auto hidden w-full justify-end md:flex">
			<div
				bind:clientHeight={footerHeight}
				class="pointer-events-auto relative rounded-tl-lg bg-card/95 px-5 pb-3 pt-2"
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
