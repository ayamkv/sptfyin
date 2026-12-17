<script>
	import { onMount } from 'svelte';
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
	import { Switch } from '$lib/components/ui/switch';
	import { Label } from '$lib/components/ui/label';
	import QrDrawer from '$lib/components/home/qr-drawer.svelte';
	import SpotifyPlaylistImportDialog from '$lib/components/dash/spotify-playlist-import-dialog.svelte';

	import { strings } from '$lib/localization/languages/en.json';
	import { findUrl, isSpotifyShortLink, sanitizeCustomSlug } from '$lib/utils';
	import { generateRandomURL } from '$lib/pocketbase';
	import { isMaintenanceActive } from '$lib/maintenance';
	import { isReservedRootSlug } from '$lib/reserved-slugs';
	import { generateQrDataUrl } from '$lib/qr';
	import { formatShortUrlParts, getSpotifyTypeMeta } from '$lib/spotify';

	const { data } = $props();

	const isDesktop = new MediaQuery('(min-width: 768px)');
	let screenWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 768);
	let isDesktopFallback = $derived(screenWidth >= 768);
	let shouldUseDesktop = $derived(isDesktop?.current ?? isDesktopFallback);

	let items = $state(data.initial.items || []);
	let currentPage = $state(data.initial.page || 1);
	let totalPages = $state(data.initial.totalPages || 1);
	let totalItems = $state(data.initial.totalItems || 0);
	let loadingMore = $state(false);
	let hasMore = $derived(currentPage < totalPages);

	// Search & Sort state
	let searchQuery = $state('');
	let sortBy = $state('newest'); // 'newest' | 'oldest' | 'slug-asc' | 'slug-desc' | 'clicks-desc'
	const SORT_OPTIONS = [
		{ value: 'newest', label: 'newest' },
		{ value: 'oldest', label: 'oldest' },
		{ value: 'slug-asc', label: 'slug a–z' },
		{ value: 'slug-desc', label: 'slug z–a' },
		{ value: 'clicks-desc', label: 'most clicks' }
	];

	// Infinite scroll sentinel
	let infiniteScrollSentinel = $state(null);

	let from = $state('');
	let slug = $state('');
	let selected = $state({ value: 'sptfy.in', label: 'sptfy.in' });
	let turnstileToken = $state('');
	let reset = $state();
	let createDialogOpen = $state(false);
	let playlistImportOpen = $state(false);
	let loading = $state(false);
	let maintenanceNow = $state(Date.now());
	let maintenanceActive = $derived(isMaintenanceActive(maintenanceNow));
	const user = data.user;

	// Edit mode and pre-generation
	let editMode = $state(false);
	let preGeneratedUrlId = $state('');

	// Bulk selection state (SvelteSet)
	const selectedItems = new SvelteSet();
	let bulkDeleteLoading = $state(false);
	let bulkDeleteConfirmOpen = $state(false);
	let isAllSelected = $derived(items.length > 0 && selectedItems.size === items.length);
	let hasSelection = $derived(selectedItems.size > 0);

	// Edit dialog/drawer state
	let editOpen = $state(false);
	let editingItem = $state(null);
	let editForm = $state({
		from: '',
		id_url: '',
		subdomain: { value: 'sptfy.in', label: 'sptfy.in' }
	});

	// Browser detection for paste functionality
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
	const PREVIEW_CACHE_KEY = 'sptfyin_preview_cache';
	const PREVIEW_CACHE_TTL = 24 * 60 * 60 * 1000;

	// Error handling
	let isError = $state(false);
	let alertDialogTitle = $state('');
	let alertDialogDescription = $state('');
	let alertDialogDetails = $state('');
	let errorIcon = $state('fluent-emoji:crying-cat');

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

	// Filtered & sorted list
	let displayedItems = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const filtered = q
			? items.filter((item) => {
					const short = formatShortUrlParts(item);
					const preview = linkPreviews.get(item.id);
					return (
						short.display.toLowerCase().includes(q) ||
						String(item.from || '')
							.toLowerCase()
							.includes(q) ||
						String(preview?.title || '')
							.toLowerCase()
							.includes(q) ||
						String(preview?.subtitle || '')
							.toLowerCase()
							.includes(q)
					);
				})
			: [...items];

		filtered.sort((a, b) => {
			if (sortBy === 'oldest') {
				return new Date(a.created || 0).getTime() - new Date(b.created || 0).getTime();
			}
			if (sortBy === 'slug-asc') {
				return String(a.id_url || '').localeCompare(String(b.id_url || ''));
			}
			if (sortBy === 'slug-desc') {
				return String(b.id_url || '').localeCompare(String(a.id_url || ''));
			}
			if (sortBy === 'clicks-desc') {
				return Number(b.utm_view || 0) - Number(a.utm_view || 0);
			}
			// default: newest
			return new Date(b.created || 0).getTime() - new Date(a.created || 0).getTime();
		});

		return filtered;
	});

	let sanitizedSlug = $derived(sanitizeCustomSlug(slug));
	let sanitizedEditSlug = $derived(sanitizeCustomSlug(editForm.id_url));

	let urlExpandTimeout;
	let urlPreviewTimeout;
	let editUrlExpandTimeout;
	let editUrlPreviewTimeout;

	function showErrorDialog(title, description, icon = 'fluent-emoji:crying-cat', details = '') {
		alertDialogTitle = title;
		alertDialogDescription = description;
		alertDialogDetails = details;
		errorIcon = icon;
		isError = true;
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
			await fetchLinkPreviews();
		})();

		const maintenanceInterval = setInterval(() => {
			maintenanceNow = Date.now();
		}, 1000);

		return () => {
			window.removeEventListener('resize', handleResize);
			clearInterval(maintenanceInterval);
			clearTimeout(urlExpandTimeout);
			clearTimeout(urlPreviewTimeout);
			clearTimeout(editUrlExpandTimeout);
			clearTimeout(editUrlPreviewTimeout);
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

	async function fetchLinkPreviews() {
		const uncachedItems = [];
		for (const item of items) {
			if (!item.from) continue;
			const isSpotifyUrl =
				item.from.includes('open.spotify.com') || item.from.includes('spotify.link');
			if (!isSpotifyUrl) continue;

			const cached = getCachedPreview(item.id, item.from);
			if (cached) {
				linkPreviews.set(item.id, cached);
			} else {
				uncachedItems.push(item);
			}
		}

		if (uncachedItems.length === 0) return;

		const batchSize = 3;
		for (let i = 0; i < uncachedItems.length; i += batchSize) {
			const batch = uncachedItems.slice(i, i + batchSize);
			await Promise.allSettled(batch.map((item) => fetchUrlPreview(item.from, false, item.id)));
			if (i + batchSize < uncachedItems.length) {
				await new Promise((resolve) => setTimeout(resolve, 200));
			}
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
		if (!url || (!url.includes('open.spotify.com') && !url.includes('spotify.link'))) {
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
			const microlinkUrl = `https://api.microlink.io/?url=${encodeURIComponent(url)}${linkId ? '&palette' : ''}`;
			const response = await fetch(microlinkUrl);
			if (!response.ok) throw new Error(`Microlink API error: ${response.status}`);

			const payload = await response.json();
			if (payload.status === 'success' && payload.data) {
				const preview = formatSpotifyPreview(payload.data, url);
				if (linkId) {
					setCachedPreview(linkId, preview, url);
				}
				setState(false, preview);
				return preview;
			}
			setState(false, null);
			return null;
		} catch (error) {
			console.error('[Dashboard] Failed to fetch URL preview:', error);
			setState(false, null);
			return null;
		}
	}

	function formatSpotifyPreview(payload, url) {
		const meta = getSpotifyTypeMeta(url);
		const contentType = meta.type;

		const preview = {
			type: contentType,
			image: payload.image?.url,
			url: payload.url,
			title: '',
			subtitle: '',
			publisher: payload.publisher || 'Spotify',
			accentColor: payload.image?.color || payload.image?.alternative_color || '#1DB954',
			backgroundColor: payload.image?.background_color || '#121212'
		};

		switch (contentType) {
			case 'artist':
			case 'user':
				preview.title = payload.title || 'Unknown Artist';
				preview.subtitle = payload.description || 'Artist';
				break;
			case 'playlist':
				preview.title = payload.title || 'Unknown Playlist';
				preview.subtitle = payload.description || 'Playlist';
				break;
			case 'show':
				preview.title = payload.author || payload.description || payload.title || 'Unknown Podcast';
				preview.subtitle = 'Podcast';
				break;
			case 'track':
			case 'album':
			case 'episode':
				preview.title = payload.title || 'Unknown Title';
				preview.subtitle = payload.author || 'Unknown Artist';
				break;
			default:
				preview.title = payload.title || 'Spotify Content';
				preview.subtitle = payload.description || payload.author || '';
		}

		return preview;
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

	async function handlePaste() {
		try {
			const permission = await navigator.permissions.query({ name: 'clipboard-read' });
			if (permission.state === 'granted' || permission.state === 'prompt') {
				const text = await navigator.clipboard.readText();
				let extractedUrl = findUrl(text);
				if (extractedUrl) {
					if (isSpotifyShortLink(extractedUrl)) {
						from = extractedUrl;
						const expandedUrl = await expandSpotifyUrl(extractedUrl, false);
						if (!expandedUrl) return;
						extractedUrl = expandedUrl;
					}
					from = extractedUrl;
					await fetchUrlPreview(extractedUrl, false);
					toast.success('URL pasted!', { description: 'Spotify URL extracted from clipboard' });
				} else {
					showErrorDialog(
						strings.ErrorClipboardNoSpotifyURLTitle,
						strings.ErrorClipboardNoSpotifyURLDesc,
						strings.ErrorClipboardNoSpotifyURLIcon
					);
				}
			} else {
				showErrorDialog(strings.ErrorClipboardPermTitle, strings.ErrorClipboardPermissionDesc);
			}
		} catch (e) {
			const errText = String(e).toLowerCase();
			if (errText.includes('function') && isFirefox) {
				toast.error('Firefox does not support clipboard access — paste manually.');
			} else if (errText.includes('dismissed') || isIOS) {
				toast.error('iOS Safari does not support clipboard access — paste manually.');
			} else {
				toast.error('Could not read clipboard.');
			}
		}
	}

	async function handleInputPaste() {
		try {
			const text = await navigator.clipboard.readText();
			let extractedUrl = findUrl(text);
			if (extractedUrl) {
				if (isSpotifyShortLink(extractedUrl)) {
					from = extractedUrl;
					const expandedUrl = await expandSpotifyUrl(extractedUrl, false);
					if (!expandedUrl) return;
					extractedUrl = expandedUrl;
				}
				from = extractedUrl;
				await fetchUrlPreview(extractedUrl, false);
			}
		} catch (error) {
			console.warn('Input paste fallback:', error);
		}
	}

	async function handleEditPaste() {
		try {
			const permission = await navigator.permissions.query({ name: 'clipboard-read' });
			if (permission.state === 'granted' || permission.state === 'prompt') {
				const text = await navigator.clipboard.readText();
				let extractedUrl = findUrl(text);
				if (extractedUrl) {
					if (isSpotifyShortLink(extractedUrl)) {
						editForm.from = extractedUrl;
						const expandedUrl = await expandSpotifyUrl(extractedUrl, true);
						if (!expandedUrl) return;
						extractedUrl = expandedUrl;
					}
					editForm.from = extractedUrl;
					await fetchUrlPreview(extractedUrl, true);
					toast.success('URL pasted!', { description: 'Spotify URL extracted from clipboard' });
				} else {
					showErrorDialog(
						strings.ErrorClipboardNoSpotifyURLTitle,
						strings.ErrorClipboardNoSpotifyURLDesc,
						strings.ErrorClipboardNoSpotifyURLIcon
					);
				}
			} else {
				showErrorDialog(strings.ErrorClipboardPermTitle, strings.ErrorClipboardPermissionDesc);
			}
		} catch (e) {
			const errText = String(e).toLowerCase();
			if (errText.includes('function') && isFirefox) {
				toast.error('Firefox does not support clipboard access — paste manually.');
			} else if (isIOS) {
				toast.error('iOS Safari does not support clipboard access — paste manually.');
			} else {
				toast.error('Could not read clipboard.');
			}
		}
	}

	function handleSlugInput(event) {
		slug = sanitizeCustomSlug(event.currentTarget.value);
	}

	function handleEditSlugInput(event) {
		editForm.id_url = sanitizeCustomSlug(event.currentTarget.value);
	}

	async function handleUrlInput() {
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
					}, 500);
				}
			}
		} else {
			urlPreview = null;
			previewLoading = false;
		}
	}

	async function handleEditUrlInput() {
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
					}, 500);
				}
			}
		} else {
			editUrlPreview = null;
			editPreviewLoading = false;
		}
	}

	async function createLink() {
		const extractedUrl = findUrl(from);
		if (extractedUrl) from = extractedUrl;

		if (!from.trim()) {
			showErrorDialog(
				strings.ErrorCreatedRecordNoInputTitle,
				strings.ErrorCreatedRecordNoInputDesc,
				'fluent-emoji:face-with-monocle'
			);
			return;
		}

		const finalSlug = sanitizedSlug.trim() || preGeneratedUrlId;

		if (sanitizedSlug && isReservedRootSlug(sanitizedSlug)) {
			showErrorDialog(
				strings.ErrorCustomShortIdRouteTitle,
				strings.ErrorCustomShortIdRouteDesc,
				strings.ErrorCustomShortIdRouteIcon
			);
			return;
		}

		loading = true;
		try {
			const res = await fetch('/api/links', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					from: from.trim(),
					slug: finalSlug,
					subdomain: selected.value,
					turnstileToken,
					users: user?.id
				})
			});

			if (!res.ok) {
				const errorText = await res.text();
				createDialogOpen = false;

				if (res.status === 409) {
					showErrorDialog(
						strings.ErrorCustomShortIdExistsTitle,
						strings.ErrorCustomShortIdExistsDesc,
						strings.ErrorCustomShortIdExistsIcon
					);
				} else if (res.status === 400) {
					let errorDetails = errorText;
					try {
						errorDetails = JSON.stringify(JSON.parse(errorText), null, 2);
					} catch {
						// Keep plain text details
					}
					showErrorDialog(
						strings.ErrorTurnstileValidationTitle,
						strings.ErrorTurnstileValidationDesc,
						strings.ErrorTurnstileValidationIcon,
						errorDetails
					);
					try {
						reset?.();
					} catch (resetErr) {
						console.warn('[Dashboard] Turnstile reset skipped:', resetErr);
					}
				} else {
					throw new Error(errorText);
				}
				return;
			}

			const rec = await res.json();
			items = [rec, ...items];
			totalItems += 1;

			if (rec.from && rec.from.includes('open.spotify.com')) {
				fetchUrlPreview(rec.from, false, rec.id);
			}

			from = '';
			slug = '';
			selected = { value: 'sptfy.in', label: 'sptfy.in' };
			urlPreview = null;
			previewLoading = false;
			createDialogOpen = false;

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
			createDialogOpen = false;
			showErrorDialog(strings.ErrorCreateRecordTitle, strings.ErrorCreateRecordDesc);
		} finally {
			loading = false;
		}
	}

	async function copyLink(item) {
		const { href } = formatShortUrlParts(item);
		try {
			await navigator.clipboard.writeText(href);
			toast.success('Copied to clipboard', { description: formatShortUrlParts(item).display });
		} catch (e) {
			console.error('Copy failed', e);
			toast.error('Failed to copy');
		}
	}

	function openLink(item) {
		window.open(formatShortUrlParts(item).href, '_blank', 'noopener,noreferrer');
	}

	async function refreshLinks() {
		try {
			const res = await fetch('/api/links?perPage=50&page=1');
			if (res.ok) {
				const payload = await res.json();
				items = payload.items || [];
				currentPage = payload.page || 1;
				totalPages = payload.totalPages || 1;
				totalItems = payload.totalItems || 0;

				clearAllPreviewCache();
				linkPreviews.clear();
				previewsLoading.clear();
				await fetchLinkPreviews();
				toast.success('Links refreshed');
			} else {
				toast.error('Failed to refresh links');
			}
		} catch (error) {
			console.error('[Dashboard] Failed to refresh links:', error);
			toast.error('Failed to refresh links');
		}
	}

	async function loadMore() {
		if (!hasMore || loadingMore) return;

		loadingMore = true;
		try {
			const nextPage = currentPage + 1;
			const res = await fetch(`/api/links?perPage=50&page=${nextPage}`);
			if (res.ok) {
				const payload = await res.json();
				const newItems = payload.items || [];
				items = [...items, ...newItems];
				currentPage = payload.page;
				totalPages = payload.totalPages;
				totalItems = payload.totalItems;

				for (const item of newItems) {
					if (item.from && item.from.includes('open.spotify.com')) {
						fetchUrlPreview(item.from, false, item.id);
					}
				}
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

	function toggleEditMode(checked) {
		if (!checked) clearSelection();
	}

	function toggleViewMode() {
		viewMode = viewMode === 'card' ? 'list' : 'card';
		localStorage.setItem(VIEW_MODE_KEY, viewMode);
	}

	function startEditing(item) {
		editingItem = item;
		editForm = {
			from: item.from,
			id_url: item.id_url,
			subdomain: domainList.find((d) => d.value === item.subdomain) || {
				value: 'sptfy.in',
				label: 'sptfy.in'
			}
		};
		if (item.from) fetchUrlPreview(item.from, true);
		editOpen = true;
	}

	function cancelEdit() {
		editingItem = null;
		editOpen = false;
		editForm = {
			from: '',
			id_url: '',
			subdomain: { value: 'sptfy.in', label: 'sptfy.in' }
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

			items = items.filter((item) => item.id !== itemToDelete.id);
			totalItems = Math.max(0, totalItems - 1);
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

			items = items.filter((item) => !result.deleted.includes(item.id));
			totalItems = Math.max(0, totalItems - result.deleted.length);
			for (const id of result.deleted) {
				linkPreviews.delete(id);
				clearCachedPreview(id);
			}
			clearSelection();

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

		try {
			const finalEditSlug = sanitizedEditSlug.trim();
			if (finalEditSlug && isReservedRootSlug(finalEditSlug)) {
				toast.error('Cannot use reserved route names');
				return;
			}

			const res = await fetch(`/api/links/${editingItem.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					from: editForm.from,
					id_url: finalEditSlug,
					subdomain: editForm.subdomain.value
				})
			});

			if (!res.ok) {
				const errorText = await res.text();
				if (res.status === 409) throw new Error('Slug already taken');
				if (res.status === 403) throw new Error('Not authorized to edit this link');
				throw new Error(`Update failed: ${errorText}`);
			}

			const updatedRecord = await res.json();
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

			toast.success('Link updated!', { description: `Updated ${editForm.id_url}` });
			cancelEdit();
		} catch (error) {
			console.error('Failed to save edit:', error);
			toast.error(`Failed to update link: ${error.message}`);
		}
	}

	function handlePlaylistsCreated(createdLinks) {
		if (!Array.isArray(createdLinks) || createdLinks.length === 0) return;
		items = [...createdLinks, ...items];
		totalItems += createdLinks.length;
		for (const item of createdLinks) {
			if (item.from && item.id) {
				fetchUrlPreview(item.from, false, item.id);
			}
		}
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

<!-- Error Dialog -->
<AlertDialog.Root bind:open={isError}>
	<AlertDialog.Content class="z-[60]">
		<AlertDialog.Header>
			<div
				class="align-center m-auto flex min-h-[100px] w-[100px] flex-col justify-center text-center"
			>
				<iconify-icon icon={errorIcon} class="m-auto block text-center" width="96" alt="emoji"
				></iconify-icon>
			</div>
			<AlertDialog.Title class="text-center">{alertDialogTitle}</AlertDialog.Title>
			<AlertDialog.Description class="whitespace-pre-line text-center">
				{alertDialogDescription}
				{#if alertDialogDetails}
					<details class="mt-3 text-left">
						<summary class="cursor-pointer text-xs font-semibold">Technical Details</summary>
						<pre
							class="mt-2 max-h-40 overflow-auto rounded-lg bg-muted p-2 text-[11px]">{alertDialogDetails}</pre>
					</details>
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Action class="min-w-full font-semibold" onclick={() => (isError = false)}>
				okay, got it
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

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
										<iconify-icon icon="mdi:music" width="22"></iconify-icon>
									</div>
								{/if}
							</div>
							<div class="min-w-0 flex-1">
								<div class="truncate text-sm font-semibold">{urlPreview.title}</div>
								<div class="truncate text-xs text-rd-muted">{urlPreview.subtitle}</div>
								<div class="text-[11px] capitalize text-primary">{urlPreview.type}</div>
							</div>
							<iconify-icon icon="mdi:check-circle" width="16" class="shrink-0 text-success"
							></iconify-icon>
						</div>
					</div>
				{/if}
			</div>

			<div class="grid gap-2">
				<label for="slug" class="text-xs font-semibold text-rd-ink-soft"
					>custom slug (optional)</label
				>
				<Input
					id="slug"
					type="text"
					placeholder={`custom-slug (optional, or ${preGeneratedUrlId})`}
					bind:value={slug}
					oninput={handleSlugInput}
					minlength="4"
					maxlength="80"
					class="rounded-2xl"
				/>
			</div>

			<div class="grid gap-2">
				<label for="domain" class="text-xs font-semibold text-rd-ink-soft">subdomain</label>
				<Select.Root portal={null} bind:value={selected}>
					<Select.Trigger class="rounded-2xl">
						{selected?.label || 'Select domain'}
					</Select.Trigger>
					<Select.Content>
						<Select.Group>
							<Select.Label>Available domains</Select.Label>
							{#each domainList as domain (domain.value)}
								<Select.Item value={domain} label={domain.label}>
									{domain.label}
								</Select.Item>
							{/each}
						</Select.Group>
					</Select.Content>
				</Select.Root>
			</div>

			<div class="max-h-[64px] max-w-[300px]">
				<Turnstile
					class="relative inline-block h-[64px] w-[300px]"
					siteKey={import.meta.env.VITE_CF_SITE_KEY}
					theme="dark"
					retry="auto"
					bind:token={turnstileToken}
					bind:reset
					on:callback={(event) => {
						turnstileToken = event.detail.token;
					}}
					on:error={(event) => {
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
				disabled={loading || maintenanceActive}
				class="rd-squircle rd-shadow-submit rounded-xl bg-primary font-bold text-rd-on-accent"
			>
				{maintenanceActive ? 'maintenance...' : loading ? 'creating...' : 'create link'}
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
						{totalItems || items.length} links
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
			<div
				class="rd-squircle rd-shadow-inset flex h-9 items-center gap-2 rounded-xl border border-border bg-background/25 px-3"
			>
				<Switch id="edit-mode" bind:checked={editMode} onCheckedChange={toggleEditMode} />
				<Label for="edit-mode" class="cursor-pointer text-xs font-semibold text-rd-ink-soft">
					edit
				</Label>
			</div>

			<button
				type="button"
				onclick={toggleViewMode}
				title={viewMode === 'card' ? 'Switch to list view' : 'Switch to card view'}
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 w-9 items-center justify-center rounded-xl border border-secondary/20 bg-secondary/20 text-secondary-foreground transition"
			>
				<iconify-icon icon={viewMode === 'card' ? 'lucide:list' : 'lucide:grid-2x2'} width="16"
				></iconify-icon>
			</button>

			<button
				type="button"
				onclick={refreshLinks}
				title="Refresh links"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 w-9 items-center justify-center rounded-xl border border-secondary/20 bg-secondary/20 text-secondary-foreground transition"
			>
				<iconify-icon icon="lucide:refresh-cw" width="15"></iconify-icon>
			</button>

			<button
				type="button"
				onclick={() => (playlistImportOpen = true)}
				disabled={maintenanceActive}
				title="Import Spotify playlists"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-9 items-center gap-1.5 rounded-xl border border-secondary/20 bg-secondary/20 px-3 text-xs font-semibold text-secondary-foreground transition disabled:opacity-50"
			>
				<iconify-icon icon="lucide:list-music" width="15"></iconify-icon>
				<span class="hidden sm:inline">import playlists</span>
			</button>

			<button
				type="button"
				onclick={() => (createDialogOpen = true)}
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
			<div class="flex flex-wrap items-center gap-2">
				<div
					class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-background/20 px-3 sm:w-64"
				>
					<iconify-icon icon="lucide:search" width="14" class="text-rd-muted"></iconify-icon>
					<input
						type="search"
						bind:value={searchQuery}
						placeholder="search slug, title, or url..."
						aria-label="search your links"
						class="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/55"
					/>
				</div>

				<div class="flex flex-wrap items-center gap-1.5">
					{#each SORT_OPTIONS as opt (opt.value)}
						<button
							type="button"
							onclick={() => (sortBy = opt.value)}
							class="rd-squircle h-8 rounded-xl px-2.5 text-[11px] font-semibold transition {sortBy ===
							opt.value
								? 'rd-tab-active'
								: 'rd-tab-inactive'}"
						>
							{opt.label}
						</button>
					{/each}
				</div>
			</div>

			{#if editMode && items.length > 0}
				<div class="flex items-center gap-2.5">
					<label class="flex cursor-pointer items-center gap-2 text-xs text-rd-ink-soft">
						<input
							type="checkbox"
							checked={isAllSelected}
							onchange={toggleSelectAll}
							class="h-4 w-4 cursor-pointer rounded border-2 border-muted-foreground bg-background accent-primary"
						/>
						<span>select all</span>
					</label>
					{#if hasSelection}
						<Button
							variant="destructive"
							size="sm"
							onclick={confirmBulkDelete}
							class="h-8 gap-1 rounded-xl text-xs"
							disabled={selectedItems.size > 5}
						>
							<Trash2 class="h-3.5 w-3.5" />
							<span>delete ({selectedItems.size})</span>
						</Button>
						{#if selectedItems.size > 5}
							<span class="text-xs text-error">max 5</span>
						{/if}
					{/if}
				</div>
			{/if}
		</div>

		{#if items.length === 0}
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
						onclick={() => (createDialogOpen = true)}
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
					onclick={() => (searchQuery = '')}
					class="rd-squircle rd-shadow-raised hover:rd-shadow-inset mt-3 rounded-xl border border-secondary/20 bg-secondary/20 px-3 py-1.5 text-xs font-semibold text-secondary-foreground"
				>
					clear search
				</button>
			</div>
		{:else}
			{#if viewMode === 'card'}
				<!-- Card View -->
				<div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
					{#each displayedItems as item (item.id)}
						{@const short = formatShortUrlParts(item)}
						{@const preview = linkPreviews.get(item.id)}
						{@const meta = getSpotifyTypeMeta(item.from)}
						{@const qrUrl = generateQrDataUrl(short.href)}
						<article
							class="rd-squircle rd-shadow-inset relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-border bg-background/30 p-4 transition hover:border-primary/40 {editMode &&
							selectedItems.has(item.id)
								? 'ring-2 ring-primary'
								: ''}"
						>
							{#if editMode}
								<div class="absolute left-3 top-3 z-20">
									<input
										type="checkbox"
										checked={selectedItems.has(item.id)}
										onchange={() => toggleSelectItem(item.id)}
										aria-label="select {short.display}"
										class="h-4 w-4 cursor-pointer rounded border-2 border-muted-foreground bg-background accent-primary"
									/>
								</div>
							{/if}

							{#if preview?.accentColor}
								<div
									class="pointer-events-none absolute bottom-0 right-0 top-0 w-1 opacity-70 blur-md"
									style={`background-color: ${preview.accentColor};`}
								></div>
							{/if}

							<!-- Preview Row -->
							<div class="mb-3 flex items-center gap-3 {editMode ? 'pl-6' : ''}">
								<div class="rd-squircle h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-rd-chip">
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
									<p class="truncate text-sm font-bold text-foreground">
										{preview?.title || short.slug}
									</p>
									<p class="truncate text-xs text-rd-muted">
										{preview?.subtitle || item.from}
									</p>
									<span
										class="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-primary"
									>
										<iconify-icon icon={meta.icon} width="10"></iconify-icon>
										{preview?.type || meta.label}
									</span>
								</div>
							</div>

							<!-- Short URL + Actions -->
							<div class="mb-3 flex items-center justify-between gap-2">
								<a
									href={`/${encodeURIComponent(short.slug)}`}
									target="_blank"
									rel="noopener noreferrer"
									class="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-foreground no-underline hover:text-primary hover:outline-none"
									title={short.display}
								>
									<span class="text-rd-muted">{short.host}/</span><span class="text-primary"
										>{short.slug}</span
									>
								</a>

								<div class="flex shrink-0 items-center gap-1">
									{#if editMode}
										<Button
											variant="ghost"
											size="sm"
											onclick={() => startEditing(item)}
											class="h-7 w-7 rounded-lg p-0"
											title="Edit link"
										>
											<Edit class="h-3.5 w-3.5" />
										</Button>
									{/if}
									<Button
										variant="ghost"
										size="sm"
										onclick={() => copyLink(item)}
										class="h-7 w-7 rounded-lg p-0"
										title="Copy link"
									>
										<Copy class="h-3.5 w-3.5" />
									</Button>
									<QrDrawer
										{qrUrl}
										shortIdDisplay={short.slug}
										iconWidth="15"
										triggerClass="h-7 w-7 rounded-lg p-0"
									/>
									<Button
										variant="ghost"
										size="sm"
										onclick={() => openLink(item)}
										class="h-7 w-7 rounded-lg p-0"
										title="Open link"
									>
										<ExternalLink class="h-3.5 w-3.5" />
									</Button>
								</div>
							</div>

							<!-- Meta Footer (aligned date icon + clickable stats link) -->
							<div
								class="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs text-rd-muted"
							>
								<span class="inline-flex items-center gap-1.5 leading-none">
									<iconify-icon icon="lucide:calendar" width="12" class="block shrink-0"
									></iconify-icon>
									<span>{new Date(item.created).toLocaleDateString()}</span>
								</span>

								<a
									href={`/${encodeURIComponent(short.slug)}/s`}
									class="rd-squircle inline-flex items-center gap-1.5 rounded-lg bg-rd-chip px-2 py-1 text-xs font-semibold leading-none text-rd-ink-soft no-underline transition hover:bg-primary/15 hover:text-primary hover:outline-none"
									title="View link analytics"
								>
									<iconify-icon icon="lucide:bar-chart-2" width="12" class="block shrink-0"
									></iconify-icon>
									<span>{item.utm_view || 0}</span>
								</a>
							</div>
						</article>
					{/each}
				</div>
			{:else}
				<!-- List View -->
				<div class="space-y-2">
					{#each displayedItems as item (item.id)}
						{@const short = formatShortUrlParts(item)}
						{@const preview = linkPreviews.get(item.id)}
						{@const meta = getSpotifyTypeMeta(item.from)}
						{@const qrUrl = generateQrDataUrl(short.href)}
						<div
							class="rd-squircle rd-shadow-inset flex items-center gap-2.5 rounded-2xl border border-border bg-background/30 p-2.5 transition hover:border-primary/40 sm:gap-3 sm:p-3 {editMode &&
							selectedItems.has(item.id)
								? 'ring-2 ring-primary'
								: ''}"
						>
							{#if editMode}
								<input
									type="checkbox"
									checked={selectedItems.has(item.id)}
									onchange={() => toggleSelectItem(item.id)}
									aria-label="select {short.display}"
									class="h-4 w-4 shrink-0 cursor-pointer rounded border-2 border-muted-foreground bg-background accent-primary"
								/>
							{/if}

							<div
								class="rd-squircle h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-rd-chip sm:h-11 sm:w-11"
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
								<div class="flex items-center gap-2">
									<span
										class="min-w-0 flex-1 truncate text-sm font-semibold leading-tight"
										title={preview?.title || item.from}
									>
										{preview?.title || item.from}
									</span>

									<span
										class="hidden shrink-0 rounded-full bg-rd-chip px-2 py-0.5 text-[10px] font-semibold capitalize text-primary sm:inline"
									>
										{preview?.type || meta.label}
									</span>

									<div class="flex shrink-0 items-center gap-0.5">
										{#if editMode}
											<Button
												variant="ghost"
												size="sm"
												onclick={() => startEditing(item)}
												class="h-7 w-7 p-0"
												title="Edit link"
											>
												<Edit class="h-3.5 w-3.5" />
											</Button>
										{/if}
										<Button
											variant="ghost"
											size="sm"
											onclick={() => openLink(item)}
											class="h-7 w-7 p-0"
											title="Open link"
										>
											<ExternalLink class="h-3.5 w-3.5" />
										</Button>
									</div>
								</div>

								<div class="flex items-center gap-1.5 text-rd-muted sm:gap-2">
									<iconify-icon
										icon="lucide:corner-down-right"
										width="12"
										class="block shrink-0 opacity-50"
									></iconify-icon>

									<span class="truncate font-mono text-xs font-medium text-primary sm:text-xs">
										{short.display}
									</span>

									<Button
										variant="ghost"
										size="sm"
										onclick={() => copyLink(item)}
										class="h-6 w-6 shrink-0 p-0"
										title="Copy link"
									>
										<Copy class="h-3 w-3" />
									</Button>

									<QrDrawer
										{qrUrl}
										shortIdDisplay={short.slug}
										iconWidth="13"
										triggerClass="h-6 w-6 shrink-0 p-0"
									/>

									<div class="flex-1"></div>

									<div class="hidden items-center gap-3 text-xs sm:flex">
										<a
											href={`/${encodeURIComponent(short.slug)}/s`}
											class="inline-flex items-center gap-1 font-semibold leading-none text-rd-ink-soft no-underline hover:text-primary hover:outline-none"
											title="View link analytics"
										>
											<iconify-icon icon="lucide:bar-chart-2" width="12" class="block shrink-0"
											></iconify-icon>
											<span>{item.utm_view || 0}</span>
										</a>
										<span
											class="hidden items-center gap-1 leading-none md:inline-flex"
											title="Created"
										>
											<iconify-icon icon="lucide:calendar" width="12" class="block shrink-0"
											></iconify-icon>
											<span>{new Date(item.created).toLocaleDateString()}</span>
										</span>
									</div>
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
					<div class="grid gap-2">
						<label for="edit-url" class="text-xs font-semibold text-rd-ink-soft"
							>destination URL</label
						>
						<div class="flex gap-1.5">
							<Input
								id="edit-url"
								type="url"
								bind:value={editForm.from}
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
												<iconify-icon icon="mdi:music" width="22"></iconify-icon>
											</div>
										{/if}
									</div>
									<div class="min-w-0 flex-1">
										<div class="truncate text-sm font-semibold">{editUrlPreview.title}</div>
										<div class="truncate text-xs text-rd-muted">{editUrlPreview.subtitle}</div>
										<div class="text-[11px] capitalize text-primary">{editUrlPreview.type}</div>
									</div>
									<iconify-icon icon="mdi:check-circle" width="16" class="shrink-0 text-success"
									></iconify-icon>
								</div>
							</div>
						{/if}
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

					<div class="grid gap-2">
						<label for="edit-subdomain" class="text-xs font-semibold text-rd-ink-soft"
							>subdomain</label
						>
						<Select.Root bind:value={editForm.subdomain}>
							<Select.Trigger class="rounded-2xl">
								{editForm.subdomain?.label || 'Select domain'}
							</Select.Trigger>
							<Select.Content>
								{#each domainList as domain (domain.value)}
									<Select.Item value={domain} label={domain.label}>
										{domain.label}
									</Select.Item>
								{/each}
							</Select.Content>
						</Select.Root>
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
							class="rd-squircle rd-shadow-submit rounded-xl bg-primary font-bold text-rd-on-accent"
						>
							save changes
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
					<div class="grid gap-2">
						<label for="drawer-edit-url" class="text-xs font-semibold text-rd-ink-soft"
							>destination URL</label
						>
						<div class="flex gap-1.5">
							<Input
								id="drawer-edit-url"
								type="url"
								bind:value={editForm.from}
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
							>subdomain</label
						>
						<Select.Root bind:value={editForm.subdomain}>
							<Select.Trigger class="rounded-2xl">
								{editForm.subdomain?.label || 'Select domain'}
							</Select.Trigger>
							<Select.Content>
								{#each domainList as domain (domain.value)}
									<Select.Item value={domain} label={domain.label}>
										{domain.label}
									</Select.Item>
								{/each}
							</Select.Content>
						</Select.Root>
					</div>
				</div>
				<Drawer.Footer class="flex flex-col gap-2 pt-2">
					<Button
						onclick={saveEdit}
						class="rd-squircle rd-shadow-submit w-full rounded-xl bg-primary font-bold text-rd-on-accent"
					>
						save changes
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
