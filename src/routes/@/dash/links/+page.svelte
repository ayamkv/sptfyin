<script>
	import { invalidatePublicTabs } from '$lib/public-tabs';
	import { onMount, untrack } from 'svelte';
	import { MediaQuery, SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { toast } from 'svelte-sonner';
	import { Turnstile } from 'svelte-turnstile';
	import { Plus, ExternalLink, Copy, Edit, Trash2, LogOut } from 'lucide-svelte';
	import 'iconify-icon';

	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Select from '$lib/components/ui/select';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as AlertDialog from '$lib/components/ui/alert-dialog';
	import * as Drawer from '$lib/components/ui/drawer';
	import { Avatar, AvatarImage, AvatarFallback } from '$lib/components/ui/avatar';
	import QrDrawer from '$lib/components/home/qr-drawer.svelte';
	import SpotifyPlaylistImportDialog from '$lib/components/dash/spotify-playlist-import-dialog.svelte';

	import { strings } from '$lib/localization/languages/en.json';
	import { findUrl, isSpotifyShortLink, sanitizeCustomSlug } from '$lib/utils';
	import { generateRandomURL, isSlugAvailable } from '$lib/pocketbase';
	import { getNextMaintenanceTransitionMs, isMaintenanceActive } from '$lib/maintenance';
	import { isReservedRootSlug } from '$lib/reserved-slugs';
	import { generateQrDataUrl } from '$lib/qr';
	import { formatShortUrlParts, getSpotifyTypeMeta } from '$lib/spotify';

	const { data } = $props();

	const isDesktop = new MediaQuery('(min-width: 768px)');
	let screenWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 768);
	let isDesktopFallback = $derived(screenWidth >= 768);
	let shouldUseDesktop = $derived(isDesktop?.current ?? isDesktopFallback);

	let user = $derived(data.user);
	const initialLinks = untrack(() => data.initial);
	let items = $state(initialLinks?.items || []);
	let currentPage = $state(initialLinks?.page || 1);
	let totalPages = $state(initialLinks?.totalPages || 1);
	let totalItems = $state(initialLinks?.totalItems || 0);
	let loadingMore = $state(false);
	let searchingServer = $state(false);
	let hasMore = $derived(currentPage < totalPages);

	// Search & Sort state (server-backed via /api/links)
	let searchQuery = $state('');
	let sortBy = $state('newest'); // 'newest' | 'clicks' | 'slug'
	const SORT_OPTIONS = [
		{ value: 'newest', label: 'newest' },
		{ value: 'clicks', label: 'most clicks' },
		{ value: 'slug', label: 'slug a–z' }
	];

	// Infinite scroll sentinel
	let infiniteScrollSentinel = $state(null);

	// Create form state (Bits UI v1 string value for subdomain)
	let from = $state('');
	let slug = $state('');
	let selected = $state('sptfy.in');
	let turnstileToken = $state('');
	let reset = $state();
	let createDialogOpen = $state(false);
	let createFormError = $state('');
	let playlistImportOpen = $state(false);
	let loading = $state(false);
	let maintenanceNow = $state(Date.now());
	let maintenanceActive = $derived(isMaintenanceActive(maintenanceNow));

	// Live slug availability check for Create dialog
	let slugChecking = $state(false);
	let slugAvailable = $state(null);
	let slugCheckError = $state('');
	let lastSlugCheckId = 0;
	let slugCheckTimeout;

	// Selection mode (purely for bulk delete) and pre-generated slug
	let selectionMode = $state(false);
	let preGeneratedUrlId = $state('');

	// Bulk selection state (SvelteSet)
	const selectedItems = new SvelteSet();
	let bulkDeleteLoading = $state(false);
	let bulkDeleteConfirmOpen = $state(false);
	let isAllSelected = $derived(items.length > 0 && selectedItems.size === items.length);
	let hasSelection = $derived(selectedItems.size > 0);

	// Edit dialog/drawer state (Bits UI v1 string value for subdomain)
	let editOpen = $state(false);
	let editingItem = $state(null);
	let editFormError = $state('');
	let editSaving = $state(false);
	let editForm = $state({
		from: '',
		id_url: '',
		subdomain: 'sptfy.in'
	});

	// Browser detection for clipboard button fallbacks
	let isIOS = false;
	let isFirefox = false;

	// Avatar state
	let avatarUrl = $state('');
	let avatarLoading = $state(true);

	// URL Preview state
	let urlPreview = $state(null);
	let previewLoading = $state(false);
	let editUrlPreview = $state(null);
	let editPreviewLoading = $state(false);

	// URL expansion state (for spotify.link URLs)
	let isExpandingUrl = $state(false);
	let isExpandingEditUrl = $state(false);

	// Link list previews state (SvelteMap / SvelteSet)
	const linkPreviews = new SvelteMap();
	const previewsLoading = new SvelteSet();

	// View mode state (card or list)
	let viewMode = $state('card');
	const VIEW_MODE_KEY = 'sptfyin_view_mode';

	// Preview cache helpers (localStorage)
	const PREVIEW_CACHE_KEY = 'sptfyin_oembed_cache_v1';
	const PREVIEW_CACHE_TTL = 24 * 60 * 60 * 1000;

	// Delete confirmation state
	let deleteConfirmOpen = $state(false);
	let deleteLoading = $state(false);
	let itemToDelete = $state(null);

	const pocketBaseURL = import.meta.env.VITE_POCKETBASE_URL;

	const domainList = [
		{ value: 'sptfy.in', label: 'sptfy.in' },
		{ value: 'artist', label: 'artist.sptfy.in' },
		{ value: 'profile', label: 'profile.sptfy.in' },
		{ value: 'playlist', label: 'playlist.sptfy.in' },
		{ value: 'track', label: 'track.sptfy.in' }
	];

	let selectedLabel = $derived(domainList.find((d) => d.value === selected)?.label || 'sptfy.in');
	let editSubdomainLabel = $derived(
		domainList.find((d) => d.value === editForm.subdomain)?.label || 'sptfy.in'
	);

	let sanitizedSlug = $derived(sanitizeCustomSlug(slug));
	let sanitizedEditSlug = $derived(sanitizeCustomSlug(editForm.id_url));
	let isCustomSlugProvided = $derived(Boolean(sanitizedSlug && sanitizedSlug.length > 0));
	let reservedSlug = $derived(isCustomSlugProvided && isReservedRootSlug(sanitizedSlug));
	let createSlugInvalid = $derived(
		isCustomSlugProvided &&
			(sanitizedSlug.length < 4 || reservedSlug || slugChecking || slugAvailable === false)
	);
	let createSubmitDisabled = $derived(
		loading ||
			maintenanceActive ||
			isExpandingUrl ||
			!from.trim() ||
			!turnstileToken ||
			createSlugInvalid
	);

	// Client-side instant matching for loaded oEmbed titles on top of server-backed search/sort
	let displayedItems = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q || searchingServer) return items;
		// Server already matched id_url/from/subdomain; keep everything server returned
		return items;
	});

	let urlExpandTimeout;
	let urlPreviewTimeout;
	let editUrlExpandTimeout;
	let editUrlPreviewTimeout;
	let serverSearchTimeout;
	let lastQuerySeq = 0;

	function formatCardDate(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
	}

	function getPreviewCache() {
		try {
			const cached = localStorage.getItem(PREVIEW_CACHE_KEY);
			return cached ? JSON.parse(cached) : {};
		} catch (e) {
			console.warn('[Cache] Failed to read cache:', e);
			return {};
		}
	}

	function getCachedPreview(linkId, currentUrl) {
		try {
			const cache = getPreviewCache();
			const entry = cache[linkId];
			if (!entry) return null;
			if (entry.url !== currentUrl) return null;
			if (Date.now() - entry.timestamp > PREVIEW_CACHE_TTL) return null;
			return entry.preview;
		} catch (e) {
			console.warn('[Cache] Failed to get cached preview:', e);
			return null;
		}
	}

	function setCachedPreview(linkId, preview, url) {
		try {
			const cache = getPreviewCache();
			cache[linkId] = { preview, url, timestamp: Date.now() };
			localStorage.setItem(PREVIEW_CACHE_KEY, JSON.stringify(cache));
		} catch (e) {
			if (e.name === 'QuotaExceededError') {
				clearAllPreviewCache();
			} else {
				console.warn('[Cache] Failed to cache preview:', e);
			}
		}
	}

	function clearCachedPreview(linkId) {
		try {
			const cache = getPreviewCache();
			delete cache[linkId];
			localStorage.setItem(PREVIEW_CACHE_KEY, JSON.stringify(cache));
		} catch (e) {
			console.warn('[Cache] Failed to clear cached preview:', e);
		}
	}

	function clearAllPreviewCache() {
		try {
			localStorage.removeItem(PREVIEW_CACHE_KEY);
		} catch (e) {
			console.warn('[Cache] Failed to clear all cache:', e);
		}
	}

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

	function checkCreateSlugAvailability(candidate) {
		clearSlugCheckTimeout();
		const runId = ++lastSlugCheckId;
		slugCheckError = '';

		if (!candidate || candidate.length < 4) {
			slugAvailable = null;
			slugChecking = false;
			return;
		}

		if (isReservedRootSlug(candidate)) {
			slugAvailable = false;
			slugChecking = false;
			return;
		}

		slugChecking = true;
		slugCheckTimeout = setTimeout(async () => {
			try {
				const available = await isSlugAvailable(candidate);
				if (runId !== lastSlugCheckId) return;
				slugAvailable = available;
			} catch (err) {
				if (runId !== lastSlugCheckId) return;
				console.error('[Dashboard] slug availability check failed:', err);
				slugCheckError = 'check_failed';
				slugAvailable = null;
			} finally {
				if (runId === lastSlugCheckId) {
					slugChecking = false;
				}
			}
		}, 350);
	}

	onMount(() => {
		const ua = navigator.userAgent.toLowerCase();
		isIOS = ua.includes('iphone os') || (ua.includes('mac os') && navigator.maxTouchPoints > 0);
		isFirefox = ua.includes('firefox/');

		screenWidth = window.innerWidth;
		const handleResize = () => {
			screenWidth = window.innerWidth;
		};
		window.addEventListener('resize', handleResize);

		const savedViewMode = localStorage.getItem(VIEW_MODE_KEY);
		if (savedViewMode === 'list' || savedViewMode === 'card') {
			viewMode = savedViewMode;
		}

		(async () => {
			try {
				preGeneratedUrlId = await generateRandomURL();
			} catch (err) {
				console.warn('[Dashboard] Pre-generate slug failed:', err);
			}
			await fetchSpotifyAvatar();
			await fetchLinkPreviews(items);
		})();

		const MAX_TIMEOUT_MS = 2_147_483_647;
		let maintenanceTimeoutId;
		const scheduleNextTransition = () => {
			const delay = getNextMaintenanceTransitionMs(Date.now());
			if (delay === null) return;
			maintenanceTimeoutId = setTimeout(
				() => {
					maintenanceNow = Date.now();
					scheduleNextTransition();
				},
				Math.min(delay + 50, MAX_TIMEOUT_MS)
			);
		};
		scheduleNextTransition();

		return () => {
			window.removeEventListener('resize', handleResize);
			if (maintenanceTimeoutId) clearTimeout(maintenanceTimeoutId);
			clearSlugCheckTimeout();
			clearTimeout(urlExpandTimeout);
			clearTimeout(urlPreviewTimeout);
			clearTimeout(editUrlExpandTimeout);
			clearTimeout(editUrlPreviewTimeout);
			clearTimeout(serverSearchTimeout);
		};
	});

	// IntersectionObserver infinite scroll
	$effect(() => {
		if (!infiniteScrollSentinel || !hasMore || typeof IntersectionObserver === 'undefined') return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					loadMore();
				}
			},
			{ rootMargin: '240px' }
		);

		observer.observe(infiniteScrollSentinel);
		return () => observer.disconnect();
	});

	function buildLinksQueryUrl(page = 1) {
		const q = searchQuery.trim();
		const qPart = q ? `&q=${encodeURIComponent(q)}` : '';
		return `/api/links?perPage=50&page=${encodeURIComponent(String(page))}&sort=${encodeURIComponent(sortBy)}${qPart}`;
	}

	async function queryLinksFromServer(page = 1, { showToast = false } = {}) {
		const seq = ++lastQuerySeq;
		searchingServer = true;
		try {
			const res = await fetch(buildLinksQueryUrl(page));
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const payload = await res.json();
			if (seq !== lastQuerySeq) return;

			items = payload.items || [];
			currentPage = payload.page || 1;
			totalPages = payload.totalPages || 1;
			totalItems = payload.totalItems || 0;
			selectedItems.clear();

			await fetchLinkPreviews(items);
			if (showToast) toast.success('Links refreshed');
		} catch (error) {
			if (seq !== lastQuerySeq) return;
			console.error('[Dashboard] Server query failed:', error);
			toast.error('Failed to load links');
		} finally {
			if (seq === lastQuerySeq) {
				searchingServer = false;
			}
		}
	}

	function handleSearchInput() {
		clearTimeout(serverSearchTimeout);
		serverSearchTimeout = setTimeout(() => {
			queryLinksFromServer(1);
		}, 280);
	}

	function handleSortChange(nextSort) {
		if (sortBy === nextSort) return;
		sortBy = nextSort;
		clearTimeout(serverSearchTimeout);
		queryLinksFromServer(1);
	}

	async function fetchLinkPreviews(targetItems = items) {
		const uncachedItems = [];
		for (const item of targetItems) {
			if (!item.from) continue;
			if (!item.from.includes('open.spotify.com') && !item.from.includes('spotify.com')) continue;

			const cached = getCachedPreview(item.id, item.from);
			if (cached) {
				linkPreviews.set(item.id, cached);
			} else if (!linkPreviews.has(item.id)) {
				uncachedItems.push(item);
			}
		}

		if (uncachedItems.length === 0) return;

		const batchSize = 5;
		for (let i = 0; i < uncachedItems.length; i += batchSize) {
			const batch = uncachedItems.slice(i, i + batchSize);
			await Promise.allSettled(batch.map((item) => fetchUrlPreview(item.from, false, item.id)));
		}
	}

	async function fetchSpotifyAvatar() {
		if (!user?.spotify_id) {
			avatarLoading = false;
			return;
		}

		try {
			const response = await fetch(
				`/api/avatar/${encodeURIComponent(user.spotify_id)}?seed=${encodeURIComponent(user.id)}`
			);
			if (!response.ok) throw new Error(`Avatar API error: ${response.status}`);
			const payload = await response.json();
			avatarUrl = payload.avatarUrl || `https://api.dicebear.com/9.x/glass/svg?seed=${user.id}`;
		} catch (error) {
			console.error('[Dashboard] Failed to fetch avatar:', error);
			avatarUrl = `https://api.dicebear.com/9.x/glass/svg?seed=${user.id}`;
		} finally {
			avatarLoading = false;
		}
	}

	async function fetchUrlPreview(url, isEdit = false, linkId = null) {
		if (!url || (!url.includes('open.spotify.com') && !url.includes('spotify.com'))) {
			return null;
		}

		let setState;
		if (linkId) {
			setState = (isLoadingState, preview) => {
				if (isLoadingState) {
					previewsLoading.add(linkId);
				} else {
					previewsLoading.delete(linkId);
					if (preview) {
						linkPreviews.set(linkId, preview);
					}
				}
			};
		} else if (isEdit) {
			setState = (isLoadingState, preview) => {
				editPreviewLoading = isLoadingState;
				editUrlPreview = preview;
			};
		} else {
			setState = (isLoadingState, preview) => {
				previewLoading = isLoadingState;
				urlPreview = preview;
			};
		}

		setState(true, null);

		try {
			const response = await fetch(`/api/spotify/oembed?url=${encodeURIComponent(url)}`);
			if (!response.ok) throw new Error(`oEmbed API error: ${response.status}`);

			const payload = await response.json();
			if (payload?.found) {
				const meta = getSpotifyTypeMeta(url);
				const preview = {
					type: payload.type || meta.type,
					image: payload.thumbnailUrl,
					url: payload.canonicalUrl || url,
					title: payload.title || meta.label,
					subtitle: `spotify · ${meta.label}`
				};
				if (linkId) {
					setCachedPreview(linkId, preview, url);
				}
				setState(false, preview);
				return preview;
			}
			setState(false, null);
			return null;
		} catch (error) {
			console.error('[Dashboard] Failed to fetch Spotify oEmbed:', error);
			setState(false, null);
			return null;
		}
	}

	async function expandSpotifyUrl(url, isEdit = false) {
		if (!isSpotifyShortLink(url)) return url;

		if (isEdit) {
			isExpandingEditUrl = true;
		} else {
			isExpandingUrl = true;
		}

		try {
			const response = await fetch('/api/expand-url', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ url })
			});

			if (!response.ok) {
				const errPayload = await response.json().catch(() => ({}));
				toast.error('Failed to expand link', {
					description: errPayload.message || 'Could not resolve the Spotify link'
				});
				return null;
			}

			const payload = await response.json();
			if (payload.wasExpanded) {
				toast.success('Link expanded!', {
					description: 'Spotify short link resolved successfully'
				});
			}

			return payload.expanded;
		} catch (error) {
			console.error('[Dashboard] URL expansion error:', error);
			toast.error('Failed to expand link', {
				description: 'Network error while resolving the link'
			});
			return null;
		} finally {
			if (isEdit) {
				isExpandingEditUrl = false;
			} else {
				isExpandingUrl = false;
			}
		}
	}

	async function applyPastedUrl(rawText, isEdit = false) {
		let extractedUrl = findUrl(rawText);
		if (!extractedUrl) {
			if (isEdit) {
				editFormError = strings.ErrorClipboardNoSpotifyURLDesc;
			} else {
				createFormError = strings.ErrorClipboardNoSpotifyURLDesc;
			}
			return false;
		}

		if (isEdit) {
			editFormError = '';
		} else {
			createFormError = '';
		}

		if (isSpotifyShortLink(extractedUrl)) {
			if (isEdit) editForm.from = extractedUrl;
			else from = extractedUrl;
			const expandedUrl = await expandSpotifyUrl(extractedUrl, isEdit);
			if (!expandedUrl) return false;
			extractedUrl = expandedUrl;
		}

		if (isEdit) {
			editForm.from = extractedUrl;
		} else {
			from = extractedUrl;
		}
		await fetchUrlPreview(extractedUrl, isEdit);
		return true;
	}

	async function handlePaste() {
		try {
			const text = await navigator.clipboard.readText();
			const ok = await applyPastedUrl(text, false);
			if (ok) {
				toast.success('URL pasted!', { description: 'Spotify URL extracted from clipboard' });
			}
		} catch (e) {
			const errText = String(e).toLowerCase();
			if (errText.includes('function') && isFirefox) {
				toast.error('Firefox does not support clipboard button — paste directly in the field.');
			} else if (errText.includes('dismissed') || isIOS) {
				toast.error('iOS Safari does not support clipboard button — paste directly in the field.');
			} else {
				toast.error('Could not read clipboard — paste directly in the field.');
			}
		}
	}

	async function handleInputPaste(event) {
		const pastedText = event?.clipboardData?.getData('text');
		if (!pastedText) return;
		event.preventDefault();
		await applyPastedUrl(pastedText, false);
	}

	async function handleEditInputPaste(event) {
		const pastedText = event?.clipboardData?.getData('text');
		if (!pastedText) return;
		event.preventDefault();
		await applyPastedUrl(pastedText, true);
	}

	async function handleEditPaste() {
		try {
			const text = await navigator.clipboard.readText();
			const ok = await applyPastedUrl(text, true);
			if (ok) {
				toast.success('URL pasted!', { description: 'Spotify URL extracted from clipboard' });
			}
		} catch (e) {
			const errText = String(e).toLowerCase();
			if (errText.includes('function') && isFirefox) {
				toast.error('Firefox does not support clipboard button — paste directly in the field.');
			} else if (isIOS) {
				toast.error('iOS Safari does not support clipboard button — paste directly in the field.');
			} else {
				toast.error('Could not read clipboard — paste directly in the field.');
			}
		}
	}

	function handleSlugInput(event) {
		createFormError = '';
		slug = sanitizeCustomSlug(event.currentTarget.value);
		checkCreateSlugAvailability(slug);
	}

	function handleEditSlugInput(event) {
		editFormError = '';
		editForm.id_url = sanitizeCustomSlug(event.currentTarget.value);
	}

	async function handleUrlInput() {
		createFormError = '';
		if (from) {
			const extractedUrl = findUrl(from);
			if (extractedUrl) {
				if (isSpotifyShortLink(extractedUrl)) {
					from = extractedUrl;
					clearTimeout(urlExpandTimeout);
					urlExpandTimeout = setTimeout(async () => {
						const expandedUrl = await expandSpotifyUrl(extractedUrl, false);
						if (expandedUrl) {
							from = expandedUrl;
							fetchUrlPreview(expandedUrl, false);
						}
					}, 500);
				} else {
					from = extractedUrl;
					clearTimeout(urlPreviewTimeout);
					urlPreviewTimeout = setTimeout(() => {
						fetchUrlPreview(extractedUrl, false);
					}, 400);
				}
			}
		} else {
			urlPreview = null;
			previewLoading = false;
		}
	}

	async function handleEditUrlInput() {
		editFormError = '';
		if (editForm.from) {
			const extractedUrl = findUrl(editForm.from);
			if (extractedUrl) {
				if (isSpotifyShortLink(extractedUrl)) {
					editForm.from = extractedUrl;
					clearTimeout(editUrlExpandTimeout);
					editUrlExpandTimeout = setTimeout(async () => {
						const expandedUrl = await expandSpotifyUrl(extractedUrl, true);
						if (expandedUrl) {
							editForm.from = expandedUrl;
							fetchUrlPreview(expandedUrl, true);
						}
					}, 500);
				} else {
					editForm.from = extractedUrl;
					clearTimeout(editUrlPreviewTimeout);
					editUrlPreviewTimeout = setTimeout(() => {
						fetchUrlPreview(extractedUrl, true);
					}, 400);
				}
			}
		} else {
			editUrlPreview = null;
			editPreviewLoading = false;
		}
	}

	function openCreateDialog() {
		createFormError = '';
		turnstileToken = '';
		createDialogOpen = true;
	}

	async function createLink() {
		createFormError = '';
		const extractedUrl = findUrl(from);
		if (extractedUrl) from = extractedUrl;

		if (!from.trim()) {
			createFormError = strings.ErrorCreatedRecordNoInputDesc;
			return;
		}

		if (isCustomSlugProvided && sanitizedSlug.length < 4) {
			createFormError = strings.SlugMinChars;
			return;
		}

		if (sanitizedSlug && isReservedRootSlug(sanitizedSlug)) {
			createFormError = strings.SlugReserved;
			return;
		}

		if (!turnstileToken) {
			createFormError = 'please complete the verification challenge before creating a link.';
			return;
		}

		const finalSlug = sanitizedSlug.trim() || preGeneratedUrlId;

		loading = true;
		try {
			const res = await fetch('/api/links', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					from: from.trim(),
					slug: finalSlug,
					subdomain: selected,
					turnstileToken
				})
			});

			if (!res.ok) {
				const errBody = await res.json().catch(() => null);
				const errMsg = errBody?.message || '';

				if (res.status === 409) {
					slugAvailable = false;
					createFormError = `"${finalSlug}" is already taken — choose a different slug.`;
				} else if (res.status === 400) {
					createFormError =
						errMsg || 'verification or input check failed — please retry the challenge.';
					turnstileToken = '';
					try {
						reset?.();
					} catch (resetErr) {
						console.warn('[Dashboard] Turnstile reset skipped:', resetErr);
					}
				} else {
					createFormError = errMsg || 'failed to create link — please try again.';
				}
				return;
			}

			const rec = await res.json();
			invalidatePublicTabs();
			items = [rec, ...items];
			totalItems += 1;

			if (rec.from && rec.from.includes('open.spotify.com')) {
				fetchUrlPreview(rec.from, false, rec.id);
			}

			from = '';
			slug = '';
			selected = 'sptfy.in';
			urlPreview = null;
			previewLoading = false;
			createFormError = '';
			resetSlugCheckState();
			createDialogOpen = false;
			turnstileToken = '';

			try {
				preGeneratedUrlId = await generateRandomURL();
			} catch (genErr) {
				console.warn('[Dashboard] Pre-generate slug failed:', genErr);
			}

			try {
				reset?.();
			} catch (resetErr) {
				console.warn('[Dashboard] Turnstile reset skipped:', resetErr);
			}

			toast.success('Link Created!', {
				description: `Created ${formatShortUrlParts(rec).display}`
			});
		} catch (err) {
			console.error('Create link error:', err);
			createFormError = 'network error while creating link — please try again.';
		} finally {
			loading = false;
		}
	}

	async function copyLink(item) {
		const { href, display } = formatShortUrlParts(item);
		try {
			await navigator.clipboard.writeText(href);
			toast.success('Copied to clipboard', { description: display });
		} catch (e) {
			console.error('Copy failed', e);
			toast.error('Failed to copy');
		}
	}

	function openLink(item) {
		window.open(formatShortUrlParts(item).href, '_blank', 'noopener,noreferrer');
	}

	async function refreshLinks() {
		clearAllPreviewCache();
		linkPreviews.clear();
		previewsLoading.clear();
		await queryLinksFromServer(1, { showToast: true });
	}

	async function loadMore() {
		if (!hasMore || loadingMore) return;

		loadingMore = true;
		try {
			const nextPage = currentPage + 1;
			const res = await fetch(buildLinksQueryUrl(nextPage));
			if (res.ok) {
				const payload = await res.json();
				const newItems = payload.items || [];
				items = [...items, ...newItems];
				currentPage = payload.page;
				totalPages = payload.totalPages;
				totalItems = payload.totalItems;
				await fetchLinkPreviews(newItems);
			} else {
				toast.error('Failed to load more links');
			}
		} catch (error) {
			console.error('[Dashboard] Failed to load more:', error);
			toast.error('Failed to load more links');
		} finally {
			loadingMore = false;
		}
	}

	function toggleSelectionMode() {
		selectionMode = !selectionMode;
		if (!selectionMode) clearSelection();
	}

	function toggleViewMode() {
		viewMode = viewMode === 'card' ? 'list' : 'card';
		localStorage.setItem(VIEW_MODE_KEY, viewMode);
	}

	function startEditing(item) {
		editingItem = item;
		editFormError = '';
		const matchedDomain = domainList.find((d) => d.value === item.subdomain)?.value || 'sptfy.in';
		editForm = {
			from: item.from,
			id_url: item.id_url,
			subdomain: matchedDomain
		};
		if (item.from) fetchUrlPreview(item.from, true);
		editOpen = true;
	}

	function cancelEdit() {
		editingItem = null;
		editOpen = false;
		editFormError = '';
		editForm = {
			from: '',
			id_url: '',
			subdomain: 'sptfy.in'
		};
		editUrlPreview = null;
		editPreviewLoading = false;
	}

	function confirmDelete(item) {
		itemToDelete = item;
		deleteConfirmOpen = true;
	}

	async function deleteLink() {
		if (!itemToDelete) return;

		deleteLoading = true;
		try {
			const res = await fetch(`/api/links/${itemToDelete.id}`, { method: 'DELETE' });
			if (!res.ok) {
				if (res.status === 403) throw new Error('Not authorized to delete this link');
				if (res.status === 404) throw new Error('Link not found');
				throw new Error('Failed to delete link');
			}

			invalidatePublicTabs();
			items = items.filter((item) => item.id !== itemToDelete.id);
			totalItems = Math.max(0, totalItems - 1);
			selectedItems.delete(itemToDelete.id);
			linkPreviews.delete(itemToDelete.id);
			clearCachedPreview(itemToDelete.id);

			toast.success('Link deleted', { description: `Removed ${itemToDelete.id_url}` });
			deleteConfirmOpen = false;
			editOpen = false;
			itemToDelete = null;
		} catch (error) {
			console.error('[Dashboard] Delete error:', error);
			toast.error(`Failed to delete: ${error.message}`);
		} finally {
			deleteLoading = false;
		}
	}

	function cancelDelete() {
		deleteConfirmOpen = false;
		itemToDelete = null;
	}

	function toggleSelectItem(id) {
		if (selectedItems.has(id)) {
			selectedItems.delete(id);
		} else {
			selectedItems.add(id);
		}
	}

	function toggleSelectAll() {
		if (isAllSelected) {
			selectedItems.clear();
		} else {
			for (const item of items) {
				selectedItems.add(item.id);
			}
		}
	}

	function clearSelection() {
		selectedItems.clear();
	}

	function confirmBulkDelete() {
		if (selectedItems.size === 0) return;
		if (selectedItems.size > 5) {
			toast.error('Cannot delete more than 5 links at once (free tier limit)');
			return;
		}
		bulkDeleteConfirmOpen = true;
	}

	async function bulkDelete() {
		if (selectedItems.size === 0) return;

		bulkDeleteLoading = true;
		try {
			const idsToDelete = Array.from(selectedItems);
			const res = await fetch('/api/links/bulk', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ids: idsToDelete })
			});

			if (!res.ok) throw new Error(await res.text());
			const result = await res.json();

			invalidatePublicTabs();
			items = items.filter((item) => !result.deleted.includes(item.id));
			totalItems = Math.max(0, totalItems - result.deleted.length);
			for (const id of result.deleted) {
				linkPreviews.delete(id);
				clearCachedPreview(id);
			}
			clearSelection();
			selectionMode = false;

			if (result.deleted.length > 0) {
				toast.success(
					`Deleted ${result.deleted.length} link${result.deleted.length > 1 ? 's' : ''}`
				);
			}
			if (result.failed.length > 0) {
				toast.error(
					`Failed to delete ${result.failed.length} link${result.failed.length > 1 ? 's' : ''}`
				);
			}
			bulkDeleteConfirmOpen = false;
		} catch (error) {
			console.error('[Dashboard] Bulk delete error:', error);
			toast.error('Failed to delete links');
		} finally {
			bulkDeleteLoading = false;
		}
	}

	function cancelBulkDelete() {
		bulkDeleteConfirmOpen = false;
	}

	async function saveEdit() {
		if (!editingItem) return;
		editFormError = '';

		const finalEditSlug = sanitizedEditSlug.trim();
		if (finalEditSlug && finalEditSlug.length < 4) {
			editFormError = strings.SlugMinChars;
			return;
		}
		if (finalEditSlug && isReservedRootSlug(finalEditSlug)) {
			editFormError = strings.SlugReserved;
			return;
		}

		editSaving = true;
		try {
			const res = await fetch(`/api/links/${editingItem.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					from: editForm.from,
					id_url: finalEditSlug,
					subdomain: editForm.subdomain
				})
			});

			if (!res.ok) {
				const errBody = await res.json().catch(() => null);
				if (res.status === 409) {
					editFormError = `"${finalEditSlug}" is already taken — choose a different slug.`;
					return;
				}
				if (res.status === 403) {
					editFormError = 'not authorized to edit this link.';
					return;
				}
				editFormError = errBody?.message || 'update failed — please check your inputs.';
				return;
			}

			const updatedRecord = await res.json();
			invalidatePublicTabs();
			const itemIndex = items.findIndex((item) => item.id === editingItem.id);
			if (itemIndex !== -1) {
				items[itemIndex] = updatedRecord;
				items = [...items];
			}

			if (editForm.from !== editingItem.from) {
				clearCachedPreview(editingItem.id);
				linkPreviews.delete(editingItem.id);
				fetchUrlPreview(editForm.from, false, editingItem.id);
			}

			toast.success('Link updated!', {
				description: `Updated ${formatShortUrlParts(updatedRecord).display}`
			});
			cancelEdit();
		} catch (error) {
			console.error('Failed to save edit:', error);
			editFormError = 'network error while saving changes.';
		} finally {
			editSaving = false;
		}
	}

	function handlePlaylistsCreated(createdLinks) {
		if (!Array.isArray(createdLinks) || createdLinks.length === 0) return;
		invalidatePublicTabs();
		items = [...createdLinks, ...items];
		totalItems += createdLinks.length;
		fetchLinkPreviews(createdLinks);
	}
</script>

<svelte:head>
	<title>my links - sptfy.in</title>
	<meta name="description" content="Manage your shortened Spotify links on sptfy.in." />
</svelte:head>

<SpotifyPlaylistImportDialog
	bind:open={playlistImportOpen}
	defaultSpotifyId={user?.spotify_id || ''}
	disabled={maintenanceActive}
	onCreated={handlePlaylistsCreated}
/>

<!-- Delete Confirmation Dialog -->
<AlertDialog.Root bind:open={deleteConfirmOpen}>
	<AlertDialog.Content class="z-[60]">
		<AlertDialog.Header>
			<div
				class="align-center m-auto flex min-h-[80px] w-[80px] flex-col justify-center text-center"
			>
				<iconify-icon icon="fluent-emoji:warning" class="m-auto block text-center" width="80"
				></iconify-icon>
			</div>
			<AlertDialog.Title class="text-center">delete this link?</AlertDialog.Title>
			<AlertDialog.Description class="text-center">
				{#if itemToDelete}
					this will permanently delete <strong>{formatShortUrlParts(itemToDelete).display}</strong>.
					this action cannot be undone.
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer class="flex gap-2 sm:justify-center">
			<AlertDialog.Cancel onclick={cancelDelete}>cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
				onclick={deleteLink}
				disabled={deleteLoading}
			>
				{deleteLoading ? 'deleting...' : 'delete'}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<!-- Bulk Delete Confirmation Dialog -->
<AlertDialog.Root bind:open={bulkDeleteConfirmOpen}>
	<AlertDialog.Content class="z-[60]">
		<AlertDialog.Header>
			<div
				class="align-center m-auto flex min-h-[80px] w-[80px] flex-col justify-center text-center"
			>
				<iconify-icon icon="fluent-emoji:warning" class="m-auto block text-center" width="80"
				></iconify-icon>
			</div>
			<AlertDialog.Title class="text-center">
				delete {selectedItems.size} link{selectedItems.size > 1 ? 's' : ''}?
			</AlertDialog.Title>
			<AlertDialog.Description class="text-center">
				this will permanently delete the selected links. this action cannot be undone.
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer class="flex gap-2 sm:justify-center">
			<AlertDialog.Cancel onclick={cancelBulkDelete}>cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
				onclick={bulkDelete}
				disabled={bulkDeleteLoading}
			>
				{bulkDeleteLoading ? 'deleting...' : `delete ${selectedItems.size}`}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<!-- Create Link Dialog -->
<Dialog.Root bind:open={createDialogOpen}>
	<Dialog.Content
		class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card sm:max-w-md"
	>
		<Dialog.Header>
			<Dialog.Title
				class="ss03 flex items-center gap-2 font-jak-display text-lg font-black text-primary"
			>
				<iconify-icon icon="lucide:plus" width="18"></iconify-icon>
				<span>create new link</span>
			</Dialog.Title>
			<Dialog.Description class="text-xs text-rd-muted">
				shorten your Spotify URL with a custom domain and slug.
			</Dialog.Description>
		</Dialog.Header>
		<div class="grid gap-4 py-3">
			{#if createFormError}
				<div
					role="alert"
					class="rd-squircle flex items-start gap-2 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-xs font-medium text-error"
				>
					<iconify-icon icon="lucide:alert-circle" width="15" class="mt-0.5 shrink-0"
					></iconify-icon>
					<span>{createFormError}</span>
				</div>
			{/if}

			<div class="grid gap-2">
				<label for="url" class="text-xs font-semibold text-rd-ink-soft">spotify URL</label>
				<div class="flex gap-2">
					<Input
						id="url"
						type="url"
						placeholder={isExpandingUrl ? 'expanding link...' : 'https://open.spotify.com/...'}
						bind:value={from}
						onpaste={handleInputPaste}
						oninput={handleUrlInput}
						required
						class="flex-1 rounded-2xl"
						disabled={isExpandingUrl}
					/>
					<Button
						type="button"
						variant="ghost"
						onclick={handlePaste}
						class="rd-squircle rd-shadow-raised hover:rd-shadow-inset rounded-2xl border border-secondary/20 bg-secondary/20 px-3"
						title="Paste from clipboard"
						disabled={isExpandingUrl}
					>
						<iconify-icon icon="lucide:clipboard" width="16"></iconify-icon>
					</Button>
				</div>

				{#if previewLoading}
					<div
						class="rd-squircle rd-shadow-inset rounded-xl border border-border bg-background/20 p-3"
					>
						<div class="flex items-center gap-3">
							<div class="h-12 w-12 animate-pulse rounded-lg bg-muted/40"></div>
							<div class="flex-1 space-y-2">
								<div class="h-4 w-3/4 animate-pulse rounded bg-muted"></div>
								<div class="h-3 w-1/2 animate-pulse rounded bg-muted"></div>
							</div>
						</div>
					</div>
				{:else if urlPreview}
					<div
						class="rd-squircle rd-shadow-inset max-w-[24.5rem] rounded-xl border border-border bg-background/25 p-3"
					>
						<div class="flex items-center gap-3">
							<div class="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-rd-chip">
								{#if urlPreview.image}
									<img
										src={urlPreview.image}
										alt={urlPreview.title}
										class="h-full w-full object-cover"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center text-rd-muted">
										<iconify-icon icon="lucide:music-2" width="20"></iconify-icon>
									</div>
								{/if}
							</div>
							<div class="min-w-0 flex-1">
								<div class="truncate text-sm font-semibold">{urlPreview.title}</div>
								<div class="truncate text-xs text-rd-muted">{urlPreview.subtitle}</div>
							</div>
							<iconify-icon icon="lucide:check" width="16" class="shrink-0 text-primary"
							></iconify-icon>
						</div>
					</div>
				{/if}
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="grid gap-2">
					<label for="domain" class="text-xs font-semibold text-rd-ink-soft">domain</label>
					<Select.Root type="single" name="createDomainSelect" bind:value={selected}>
						<Select.Trigger class="rounded-2xl">
							{selectedLabel}
						</Select.Trigger>
						<Select.Portal>
							<Select.Content>
								<Select.Group>
									<Select.Label>available domains</Select.Label>
									{#each domainList as domain (domain.value)}
										<Select.Item value={domain.value} label={domain.label}>
											{domain.label}
										</Select.Item>
									{/each}
								</Select.Group>
							</Select.Content>
						</Select.Portal>
					</Select.Root>
				</div>

				<div class="grid gap-2">
					<label for="slug" class="text-xs font-semibold text-rd-ink-soft"
						>custom slug (optional)</label
					>
					<Input
						id="slug"
						type="text"
						placeholder={preGeneratedUrlId || 'random slug'}
						bind:value={slug}
						oninput={handleSlugInput}
						minlength="4"
						maxlength="80"
						class="rounded-2xl"
					/>
				</div>
			</div>

			{#if isCustomSlugProvided}
				<p class="-mt-2 text-xs font-medium">
					{#if sanitizedSlug.length < 4}
						<span class="text-error">{strings.SlugMinChars}</span>
					{:else if reservedSlug}
						<span class="text-error">{strings.SlugReserved}</span>
					{:else if slugChecking}
						<span class="text-warning">{strings.SlugChecking}</span>
					{:else if slugCheckError}
						<span class="text-warning">{strings.SlugCheckFailed}</span>
					{:else if slugAvailable === true}
						<span class="text-success">{selectedLabel}/{sanitizedSlug} is available</span>
					{:else if slugAvailable === false}
						<span class="text-error">{strings.SlugTaken}</span>
					{/if}
				</p>
			{/if}

			<div hidden={!!turnstileToken} class="max-h-[64px] max-w-[300px]">
				<Turnstile
					class="relative inline-block h-[64px] w-[300px]"
					siteKey={import.meta.env.VITE_CF_SITE_KEY}
					theme="dark"
					retry="auto"
					bind:reset
					on:callback={(event) => {
						turnstileToken = event.detail.token;
						createFormError = '';
					}}
					on:error={(event) => {
						turnstileToken = '';
						console.error('Turnstile error:', event.detail);
					}}
					on:expired={() => {
						turnstileToken = '';
					}}
				/>
			</div>
		</div>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (createDialogOpen = false)}>cancel</Button>
			<Button
				onclick={createLink}
				disabled={createSubmitDisabled}
				class="rd-squircle rd-shadow-submit rounded-xl bg-primary font-bold text-rd-on-accent"
			>
				{maintenanceActive
					? 'maintenance...'
					: loading
						? 'creating...'
						: !turnstileToken
							? 'verifying...'
							: 'create link'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-5 px-3.5 py-5 sm:px-4 md:py-6">
	<!-- Tactile User Header Panel -->
	<header
		class="rd-squircle rd-shadow-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 lg:flex-row lg:items-center lg:justify-between"
	>
		<div class="flex items-center gap-3.5">
			<Avatar class="rd-squircle rd-shadow-raised h-12 w-12 rounded-2xl border border-border">
				{#if avatarLoading}
					<div class="h-full w-full animate-pulse rounded-2xl bg-muted"></div>
				{:else}
					<AvatarImage
						src={avatarUrl ||
							`${pocketBaseURL}/api/files/_pb_users_auth_/${user.id}/${user.avatar}`}
						alt={user.username}
					/>
					<AvatarFallback>
						{(user.name || user.username || 'U').slice(0, 2).toUpperCase()}
					</AvatarFallback>
				{/if}
			</Avatar>

			<div class="min-w-0">
				<div class="flex flex-wrap items-center gap-2">
					<h1
						class="ss03 font-jak-display text-xl font-black tracking-tight text-primary md:text-2xl"
					>
						link management
					</h1>
					<span
						class="rd-squircle rd-shadow-lift inline-flex -rotate-2 items-center rounded-full bg-rd-yellow px-2.5 py-0.5 text-[11px] font-extrabold text-rd-on-accent"
					>
						{totalItems || items.length}
						{(totalItems || items.length) === 1 ? 'link' : 'links'}
					</span>
				</div>
				<div class="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-rd-muted">
					<span>@{user.username}</span>
					{#if user.username}
						<span>•</span>
						<a
							href={`/u/${encodeURIComponent(user.username)}`}
							class="inline-flex items-center gap-1 font-semibold text-primary no-underline hover:underline"
						>
							<span>public profile</span>
							<iconify-icon icon="lucide:arrow-up-right" width="12"></iconify-icon>
						</a>
					{/if}
				</div>
			</div>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				onclick={toggleSelectionMode}
				aria-pressed={selectionMode}
				title="Select multiple links for bulk delete"
				class="rd-squircle inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition {selectionMode
					? 'rd-tab-active text-primary'
					: 'rd-tab-inactive'}"
			>
				<iconify-icon icon="lucide:list-checks" width="15"></iconify-icon>
				<span>{selectionMode ? 'selecting' : 'select'}</span>
			</button>

			<button
				type="button"
				onclick={toggleViewMode}
				title={viewMode === 'card' ? 'Switch to list view' : 'Switch to card view'}
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3 text-xs font-semibold text-secondary-foreground transition"
			>
				<iconify-icon icon={viewMode === 'card' ? 'lucide:list' : 'lucide:grid-2x2'} width="15"
				></iconify-icon>
				<span class="hidden sm:inline">{viewMode === 'card' ? 'list' : 'grid'}</span>
			</button>

			<button
				type="button"
				onclick={refreshLinks}
				title="Refresh links"
				aria-label="Refresh links"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 w-9 items-center justify-center rounded-xl border border-secondary/20 bg-secondary/20 text-secondary-foreground transition"
			>
				<iconify-icon
					icon="lucide:refresh-cw"
					width="15"
					class={searchingServer ? 'animate-spin' : ''}
				></iconify-icon>
			</button>

			<button
				type="button"
				onclick={() => (playlistImportOpen = true)}
				disabled={maintenanceActive}
				title="Import Spotify playlists"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3 text-xs font-semibold text-secondary-foreground transition disabled:opacity-50"
			>
				<iconify-icon icon="lucide:list-music" width="15"></iconify-icon>
				<span class="hidden sm:inline">import</span>
			</button>

			<button
				type="button"
				onclick={openCreateDialog}
				disabled={maintenanceActive}
				class="rd-squircle rd-shadow-submit inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-rd-on-accent transition hover:brightness-105 disabled:opacity-50"
			>
				<Plus class="h-4 w-4" />
				<span>new link</span>
			</button>

			<form method="POST" action="/@/auth/logout">
				<button
					type="submit"
					title="Log out"
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3 text-xs font-semibold text-secondary-foreground transition"
				>
					<LogOut class="h-3.5 w-3.5" />
					<span class="hidden md:inline">logout</span>
				</button>
			</form>
		</div>
	</header>

	<!-- Links Panel -->
	<section class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card p-5">
		<!-- Search, Sort, and Bulk Actions Toolbar -->
		<div class="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
			<div class="flex flex-1 flex-wrap items-center gap-2">
				<div
					class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-background/20 px-3 sm:w-72"
				>
					<iconify-icon icon="lucide:search" width="14" class="text-rd-muted"></iconify-icon>
					<input
						type="search"
						bind:value={searchQuery}
						oninput={handleSearchInput}
						placeholder="search slug, subdomain, or url..."
						aria-label="search your links"
						class="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
					/>
				</div>

				<div class="flex flex-wrap items-center gap-1.5">
					{#each SORT_OPTIONS as opt (opt.value)}
						<button
							type="button"
							onclick={() => handleSortChange(opt.value)}
							class="rd-squircle h-8 rounded-xl px-3 text-[11px] font-semibold transition {sortBy ===
							opt.value
								? 'rd-tab-active text-primary'
								: 'rd-tab-inactive'}"
						>
							{opt.label}
						</button>
					{/each}
				</div>
			</div>

			{#if selectionMode && items.length > 0}
				<div
					class="rd-squircle rd-shadow-inset flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-background/30 px-3 py-1.5"
				>
					<label class="flex cursor-pointer items-center gap-2 text-xs text-rd-ink-soft">
						<input
							type="checkbox"
							checked={isAllSelected}
							onchange={toggleSelectAll}
							class="h-4 w-4 cursor-pointer rounded border-2 border-muted-foreground bg-background accent-primary"
						/>
						<span>select all ({selectedItems.size})</span>
					</label>
					<div class="flex items-center gap-2">
						{#if hasSelection}
							<Button
								variant="destructive"
								size="sm"
								onclick={confirmBulkDelete}
								class="h-7 gap-1 rounded-lg text-xs"
								disabled={selectedItems.size > 5}
							>
								<Trash2 class="h-3.5 w-3.5" />
								<span>delete ({selectedItems.size})</span>
							</Button>
							{#if selectedItems.size > 5}
								<span class="text-xs text-error">max 5</span>
							{/if}
						{/if}
						<button
							type="button"
							onclick={toggleSelectionMode}
							class="text-xs font-semibold text-rd-muted hover:text-foreground"
						>
							done
						</button>
					</div>
				</div>
			{/if}
		</div>

		{#if items.length === 0 && !searchQuery.trim()}
			<div class="flex flex-col items-center justify-center py-12 text-center">
				<div
					class="rd-squircle rd-shadow-inset mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rd-chip text-rd-muted"
				>
					<iconify-icon icon="lucide:link-2" width="24"></iconify-icon>
				</div>
				<h2 class="ss03 font-jak-display text-lg font-extrabold text-foreground">
					no links created yet
				</h2>
				<p class="mt-1 text-xs text-rd-muted">
					shorten a Spotify track, album, or import your playlists in one click.
				</p>
				<div class="mt-4 flex flex-wrap justify-center gap-2">
					<button
						type="button"
						onclick={openCreateDialog}
						disabled={maintenanceActive}
						class="rd-squircle rd-shadow-submit inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-rd-on-accent"
					>
						<Plus class="h-4 w-4" />
						<span>create your first link</span>
					</button>
					<button
						type="button"
						onclick={() => (playlistImportOpen = true)}
						disabled={maintenanceActive}
						class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-10 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-4 text-xs font-semibold text-secondary-foreground"
					>
						<iconify-icon icon="lucide:list-music" width="15"></iconify-icon>
						<span>import playlists</span>
					</button>
				</div>
			</div>
		{:else if displayedItems.length === 0}
			<div class="py-10 text-center">
				<p class="text-sm font-semibold text-foreground">no links match "{searchQuery}"</p>
				<button
					type="button"
					onclick={() => {
						searchQuery = '';
						queryLinksFromServer(1);
					}}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset mt-3 rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 text-xs font-semibold text-secondary-foreground"
				>
					clear search
				</button>
			</div>
		{:else}
			{#if viewMode === 'card'}
				<!-- Card View (tactile, full-width inset URL bar, direct Edit & Delete) -->
				<div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
					{#each displayedItems as item (item.id)}
						{@const short = formatShortUrlParts(item)}
						{@const preview = linkPreviews.get(item.id)}
						{@const meta = getSpotifyTypeMeta(item.from)}
						{@const qrUrl = generateQrDataUrl(short.href)}
						<article
							class="rd-squircle rd-shadow-panel relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-border bg-background/35 p-4 transition hover:border-secondary/60 {selectionMode &&
							selectedItems.has(item.id)
								? 'ring-2 ring-primary'
								: ''}"
						>
							<!-- Top Preview Row -->
							<div class="flex items-center gap-3">
								{#if selectionMode}
									<input
										type="checkbox"
										checked={selectedItems.has(item.id)}
										onchange={() => toggleSelectItem(item.id)}
										aria-label="select {short.display}"
										class="h-4 w-4 shrink-0 cursor-pointer rounded border-2 border-muted-foreground bg-background accent-primary"
									/>
								{/if}

								<div
									class="rd-squircle rd-shadow-raised h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-rd-chip"
								>
									{#if preview?.image}
										<img
											src={preview.image}
											alt={preview.title || 'Preview'}
											class="h-full w-full object-cover"
											loading="lazy"
										/>
									{:else if previewsLoading.has(item.id)}
										<div class="h-full w-full animate-pulse bg-muted"></div>
									{:else}
										<div class="flex h-full w-full items-center justify-center text-rd-muted">
											<iconify-icon icon={meta.icon} width="20"></iconify-icon>
										</div>
									{/if}
								</div>

								<div class="min-w-0 flex-1">
									<p
										class="truncate text-sm font-bold text-foreground"
										title={preview?.title || short.slug}
									>
										{preview?.title || short.slug}
									</p>
									<p class="truncate text-xs text-rd-muted" title={item.from}>
										{preview?.subtitle || item.from}
									</p>
									<div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-rd-muted">
										<span class="inline-flex items-center gap-1 font-semibold text-primary">
											<span class="inline-block h-1.5 w-1.5 rounded-full bg-primary"></span>
											{preview?.type || meta.label}
										</span>
										{#if item.created}
											<span>·</span>
											<span class="tabular-nums">{formatCardDate(item.created)}</span>
										{/if}
									</div>
								</div>
							</div>

							<!-- Full-width Inset Short URL Bar -->
							<a
								href={`/${encodeURIComponent(short.slug)}`}
								target="_blank"
								rel="noopener noreferrer"
								class="rd-shadow-inset block truncate rounded-xl bg-background/50 px-3 py-2 font-mono text-xs font-semibold text-foreground no-underline transition hover:text-primary hover:outline-none"
								title={short.display}
							>
								<span class="text-rd-muted">{short.host}/</span><span class="text-primary"
									>{short.slug}</span
								>
							</a>

							<!-- Footer: Click Stats + Direct Actions (Edit, Copy, QR, Delete) -->
							<div class="flex items-center justify-between gap-2">
								<a
									href={`/${encodeURIComponent(short.slug)}/s`}
									class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 items-center gap-1.5 rounded-lg bg-rd-chip px-2.5 text-xs font-bold tabular-nums leading-none text-rd-ink-soft no-underline transition hover:text-primary hover:outline-none"
									title="View link analytics"
								>
									<iconify-icon
										icon="lucide:bar-chart-2"
										width="13"
										class="block shrink-0 text-primary"
									></iconify-icon>
									<span>{(item.utm_view || 0).toLocaleString()}</span>
								</a>

								<div class="flex shrink-0 items-center gap-1.5">
									<button
										type="button"
										onclick={() => startEditing(item)}
										class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft transition hover:text-foreground"
										title="Edit link"
										aria-label="Edit {short.display}"
									>
										<Edit class="h-3.5 w-3.5" />
									</button>
									<button
										type="button"
										onclick={() => copyLink(item)}
										class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft transition hover:text-foreground"
										title="Copy link"
										aria-label="Copy {short.display}"
									>
										<Copy class="h-3.5 w-3.5" />
									</button>
									<QrDrawer
										{qrUrl}
										shortIdDisplay={short.slug}
										iconWidth="14"
										triggerClass="rd-squircle rd-shadow-raised hover:rd-shadow-inset h-8 w-8 rounded-lg bg-rd-chip p-0 text-rd-ink-soft hover:text-foreground"
									/>
									<button
										type="button"
										onclick={() => confirmDelete(item)}
										class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft transition hover:text-error"
										title="Delete link"
										aria-label="Delete {short.display}"
									>
										<Trash2 class="h-3.5 w-3.5" />
									</button>
								</div>
							</div>
						</article>
					{/each}
				</div>
			{:else}
				<!-- List View (mobile-friendly: visible click stats + direct Edit/Delete) -->
				<div class="space-y-2">
					{#each displayedItems as item (item.id)}
						{@const short = formatShortUrlParts(item)}
						{@const preview = linkPreviews.get(item.id)}
						{@const meta = getSpotifyTypeMeta(item.from)}
						{@const qrUrl = generateQrDataUrl(short.href)}
						<div
							class="rd-squircle rd-shadow-panel flex items-center gap-2.5 rounded-2xl border border-border bg-background/35 p-2.5 transition hover:border-secondary/60 sm:gap-3 sm:p-3 {selectionMode &&
							selectedItems.has(item.id)
								? 'ring-2 ring-primary'
								: ''}"
						>
							{#if selectionMode}
								<input
									type="checkbox"
									checked={selectedItems.has(item.id)}
									onchange={() => toggleSelectItem(item.id)}
									aria-label="select {short.display}"
									class="h-4 w-4 shrink-0 cursor-pointer rounded border-2 border-muted-foreground bg-background accent-primary"
								/>
							{/if}

							<div
								class="rd-squircle rd-shadow-raised h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-rd-chip sm:h-11 sm:w-11"
							>
								{#if preview?.image}
									<img
										src={preview.image}
										alt={preview.title || 'Preview'}
										class="h-full w-full object-cover"
										loading="lazy"
									/>
								{:else if previewsLoading.has(item.id)}
									<div class="h-full w-full animate-pulse bg-muted"></div>
								{:else}
									<div class="flex h-full w-full items-center justify-center text-rd-muted">
										<iconify-icon icon={meta.icon} width="16"></iconify-icon>
									</div>
								{/if}
							</div>

							<div class="flex min-w-0 flex-1 flex-col justify-center gap-1">
								<div class="flex items-center justify-between gap-2">
									<span
										class="min-w-0 flex-1 truncate text-sm font-semibold leading-tight"
										title={preview?.title || item.from}
									>
										{preview?.title || short.slug}
									</span>

									<div class="flex shrink-0 items-center gap-1">
										<a
											href={`/${encodeURIComponent(short.slug)}/s`}
											class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-7 items-center gap-1 rounded-lg bg-rd-chip px-2 text-[11px] font-bold tabular-nums leading-none text-rd-ink-soft no-underline transition hover:text-primary hover:outline-none"
											title="View link analytics"
										>
											<iconify-icon
												icon="lucide:bar-chart-2"
												width="12"
												class="block shrink-0 text-primary"
											></iconify-icon>
											<span>{(item.utm_view || 0).toLocaleString()}</span>
										</a>

										<button
											type="button"
											onclick={() => startEditing(item)}
											class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-7 w-7 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft transition hover:text-foreground"
											title="Edit link"
											aria-label="Edit {short.display}"
										>
											<Edit class="h-3.5 w-3.5" />
										</button>

										<button
											type="button"
											onclick={() => confirmDelete(item)}
											class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-7 w-7 items-center justify-center rounded-lg bg-rd-chip text-rd-ink-soft transition hover:text-error"
											title="Delete link"
											aria-label="Delete {short.display}"
										>
											<Trash2 class="h-3.5 w-3.5" />
										</button>
									</div>
								</div>

								<div class="flex items-center gap-1.5 text-rd-muted sm:gap-2">
									<a
										href={`/${encodeURIComponent(short.slug)}`}
										target="_blank"
										rel="noopener noreferrer"
										class="min-w-0 truncate font-mono text-xs font-medium text-primary no-underline hover:underline hover:outline-none"
										title={short.display}
									>
										{short.display}
									</a>

									<button
										type="button"
										onclick={() => copyLink(item)}
										class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rd-muted transition hover:bg-rd-chip hover:text-foreground"
										title="Copy link"
										aria-label="Copy {short.display}"
									>
										<Copy class="h-3 w-3" />
									</button>

									<QrDrawer
										{qrUrl}
										shortIdDisplay={short.slug}
										iconWidth="13"
										triggerClass="h-6 w-6 shrink-0 p-0 text-rd-muted hover:text-foreground"
									/>

									<button
										type="button"
										onclick={() => openLink(item)}
										class="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md text-rd-muted transition hover:bg-rd-chip hover:text-foreground sm:inline-flex"
										title="Open link"
										aria-label="Open {short.display}"
									>
										<ExternalLink class="h-3 w-3" />
									</button>

									<div class="flex-1"></div>

									{#if item.created}
										<span class="hidden text-[11px] tabular-nums md:inline">
											{formatCardDate(item.created)}
										</span>
									{/if}
								</div>
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<!-- Infinite Scroll Sentinel + Accessible Fallback -->
			{#if hasMore}
				<div bind:this={infiniteScrollSentinel} class="flex justify-center pt-6">
					<button
						type="button"
						onclick={loadMore}
						disabled={loadingMore}
						class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-2 rounded-xl border border-secondary/20 bg-secondary/20 px-4 text-xs font-semibold text-secondary-foreground transition disabled:opacity-50"
					>
						{#if loadingMore}
							<iconify-icon icon="lucide:loader-2" width="15" class="animate-spin"></iconify-icon>
							<span>loading more links...</span>
						{:else}
							<iconify-icon icon="lucide:chevrons-down" width="15"></iconify-icon>
							<span>load more ({Math.max(0, totalItems - items.length)} remaining)</span>
						{/if}
					</button>
				</div>
			{/if}
		{/if}
	</section>
</div>

<!-- Responsive Edit Dialog/Drawer -->
{#if shouldUseDesktop}
	<Dialog.Root bind:open={editOpen}>
		<Dialog.Content
			class="rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card sm:max-w-[440px]"
		>
			<Dialog.Header>
				<Dialog.Title
					class="ss03 flex items-center gap-2 font-jak-display text-lg font-black text-primary"
				>
					<iconify-icon icon="lucide:edit" width="16"></iconify-icon>
					<span>edit link</span>
				</Dialog.Title>
				<Dialog.Description class="text-xs text-rd-muted">
					update the destination URL, slug, and subdomain for this link.
				</Dialog.Description>
			</Dialog.Header>
			{#if editingItem}
				<div class="grid gap-4 py-3">
					{#if editFormError}
						<div
							role="alert"
							class="rd-squircle flex items-start gap-2 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-xs font-medium text-error"
						>
							<iconify-icon icon="lucide:alert-circle" width="15" class="mt-0.5 shrink-0"
							></iconify-icon>
							<span>{editFormError}</span>
						</div>
					{/if}

					<div class="grid gap-2">
						<label for="edit-url" class="text-xs font-semibold text-rd-ink-soft"
							>destination URL</label
						>
						<div class="flex gap-1.5">
							<Input
								id="edit-url"
								type="url"
								bind:value={editForm.from}
								onpaste={handleEditInputPaste}
								oninput={handleEditUrlInput}
								placeholder={isExpandingEditUrl
									? 'expanding link...'
									: 'https://open.spotify.com/...'}
								required
								class="flex-1 rounded-2xl"
								disabled={isExpandingEditUrl}
							/>
							<Button
								type="button"
								variant="ghost"
								onclick={handleEditPaste}
								class="rd-squircle rd-shadow-raised rounded-2xl border border-secondary/20 bg-secondary/20 px-3"
								title="Paste from clipboard"
								disabled={isExpandingEditUrl}
							>
								<iconify-icon icon="lucide:clipboard" width="16"></iconify-icon>
							</Button>
						</div>

						{#if editPreviewLoading}
							<div
								class="rd-squircle rd-shadow-inset rounded-xl border border-border bg-background/20 p-3"
							>
								<div class="flex items-center gap-3">
									<div class="h-12 w-12 animate-pulse rounded-lg bg-muted"></div>
									<div class="flex-1 space-y-2">
										<div class="h-4 w-3/4 animate-pulse rounded bg-muted"></div>
										<div class="h-3 w-1/2 animate-pulse rounded bg-muted"></div>
									</div>
								</div>
							</div>
						{:else if editUrlPreview}
							<div
								class="rd-squircle rd-shadow-inset rounded-xl border border-border bg-background/25 p-3"
							>
								<div class="flex items-center gap-3">
									<div class="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-rd-chip">
										{#if editUrlPreview.image}
											<img
												src={editUrlPreview.image}
												alt={editUrlPreview.title}
												class="h-full w-full object-cover"
											/>
										{:else}
											<div class="flex h-full w-full items-center justify-center text-rd-muted">
												<iconify-icon icon="lucide:music-2" width="20"></iconify-icon>
											</div>
										{/if}
									</div>
									<div class="min-w-0 flex-1">
										<div class="truncate text-sm font-semibold">{editUrlPreview.title}</div>
										<div class="truncate text-xs text-rd-muted">{editUrlPreview.subtitle}</div>
									</div>
									<iconify-icon icon="lucide:check" width="16" class="shrink-0 text-primary"
									></iconify-icon>
								</div>
							</div>
						{/if}
					</div>

					<div class="grid gap-3 sm:grid-cols-2">
						<div class="grid gap-2">
							<label for="edit-subdomain" class="text-xs font-semibold text-rd-ink-soft"
								>domain</label
							>
							<Select.Root type="single" name="editDomainSelect" bind:value={editForm.subdomain}>
								<Select.Trigger class="rounded-2xl">
									{editSubdomainLabel}
								</Select.Trigger>
								<Select.Portal>
									<Select.Content>
										<Select.Group>
											<Select.Label>available domains</Select.Label>
											{#each domainList as domain (domain.value)}
												<Select.Item value={domain.value} label={domain.label}>
													{domain.label}
												</Select.Item>
											{/each}
										</Select.Group>
									</Select.Content>
								</Select.Portal>
							</Select.Root>
						</div>

						<div class="grid gap-2">
							<label for="edit-slug" class="text-xs font-semibold text-rd-ink-soft">slug</label>
							<Input
								id="edit-slug"
								type="text"
								bind:value={editForm.id_url}
								oninput={handleEditSlugInput}
								placeholder="custom-slug"
								minlength="4"
								maxlength="80"
								class="rounded-2xl"
							/>
						</div>
					</div>
				</div>
				<Dialog.Footer class="flex justify-between">
					<Button variant="destructive" onclick={() => confirmDelete(editingItem)} class="gap-1">
						<Trash2 class="h-4 w-4" />
						delete
					</Button>
					<div class="flex gap-2">
						<Button variant="outline" onclick={cancelEdit}>cancel</Button>
						<Button
							onclick={saveEdit}
							disabled={editSaving}
							class="rd-squircle rd-shadow-submit rounded-xl bg-primary font-bold text-rd-on-accent"
						>
							{editSaving ? 'saving...' : 'save changes'}
						</Button>
					</div>
				</Dialog.Footer>
			{/if}
		</Dialog.Content>
	</Dialog.Root>
{:else}
	<Drawer.Root bind:open={editOpen}>
		<Drawer.Content>
			<Drawer.Header class="text-left">
				<Drawer.Title class="ss03 font-jak-display text-lg font-black text-primary"
					>edit link</Drawer.Title
				>
				<Drawer.Description class="text-xs text-rd-muted">
					update the destination URL, slug, and subdomain for this link.
				</Drawer.Description>
			</Drawer.Header>
			{#if editingItem}
				<div class="space-y-4 px-4 pb-4">
					{#if editFormError}
						<div
							role="alert"
							class="rd-squircle flex items-start gap-2 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-xs font-medium text-error"
						>
							<iconify-icon icon="lucide:alert-circle" width="15" class="mt-0.5 shrink-0"
							></iconify-icon>
							<span>{editFormError}</span>
						</div>
					{/if}

					<div class="grid gap-2">
						<label for="drawer-edit-url" class="text-xs font-semibold text-rd-ink-soft"
							>destination URL</label
						>
						<div class="flex gap-1.5">
							<Input
								id="drawer-edit-url"
								type="url"
								bind:value={editForm.from}
								onpaste={handleEditInputPaste}
								oninput={handleEditUrlInput}
								placeholder={isExpandingEditUrl
									? 'expanding link...'
									: 'https://open.spotify.com/...'}
								required
								class="flex-1 rounded-2xl"
								disabled={isExpandingEditUrl}
							/>
							<Button
								type="button"
								variant="ghost"
								onclick={handleEditPaste}
								class="px-3"
								title="Paste from clipboard"
								disabled={isExpandingEditUrl}
							>
								<iconify-icon icon="lucide:clipboard" width="16"></iconify-icon>
							</Button>
						</div>
					</div>
					<div class="grid gap-2">
						<label for="drawer-edit-slug" class="text-xs font-semibold text-rd-ink-soft">slug</label
						>
						<Input
							id="drawer-edit-slug"
							type="text"
							bind:value={editForm.id_url}
							oninput={handleEditSlugInput}
							placeholder="custom-slug"
							minlength="4"
							maxlength="80"
							class="rounded-2xl"
						/>
					</div>
					<div class="grid gap-2">
						<label for="drawer-edit-subdomain" class="text-xs font-semibold text-rd-ink-soft"
							>domain</label
						>
						<Select.Root
							type="single"
							name="drawerEditDomainSelect"
							bind:value={editForm.subdomain}
						>
							<Select.Trigger class="rounded-2xl">
								{editSubdomainLabel}
							</Select.Trigger>
							<Select.Portal>
								<Select.Content>
									<Select.Group>
										<Select.Label>available domains</Select.Label>
										{#each domainList as domain (domain.value)}
											<Select.Item value={domain.value} label={domain.label}>
												{domain.label}
											</Select.Item>
										{/each}
									</Select.Group>
								</Select.Content>
							</Select.Portal>
						</Select.Root>
					</div>
				</div>
				<Drawer.Footer class="flex flex-col gap-2 pt-2">
					<Button
						onclick={saveEdit}
						disabled={editSaving}
						class="rd-squircle rd-shadow-submit w-full rounded-xl bg-primary font-bold text-rd-on-accent"
					>
						{editSaving ? 'saving...' : 'save changes'}
					</Button>
					<div class="flex w-full gap-2">
						<Drawer.Close class="flex-1">
							<Button variant="outline" onclick={cancelEdit} class="w-full">cancel</Button>
						</Drawer.Close>
						<Button
							variant="destructive"
							onclick={() => confirmDelete(editingItem)}
							class="flex-1 gap-1"
						>
							<Trash2 class="h-4 w-4" />
							delete
						</Button>
					</div>
				</Drawer.Footer>
			{/if}
		</Drawer.Content>
	</Drawer.Root>
{/if}
