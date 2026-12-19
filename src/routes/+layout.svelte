<script>
	import '../app.css';
	import { canonicalUrl } from '$lib/seo';
	import { Toaster } from '$lib/components/ui/sonner';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import { Button } from '$lib/components/ui/button';
	import { Home, CircleUserRound, HandHeart, Info, History, Trophy, Cat } from 'lucide-svelte';
	import { Avatar, AvatarImage, AvatarFallback } from '$lib/components/ui/avatar';
	import { SvelteMap } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import logo from '$lib/images/logo.svg';
	import MaintenanceToast from '$lib/components/maintenance-toast.svelte';
	import { navigating } from '$app/state';
	import { onMount } from 'svelte';
	import { enableTabNavigation } from '$lib/public-tabs';

	/**
	 * @typedef {Object} Props
	 * @property {import('./$types').LayoutData} data
	 * @property {import('svelte').Snippet} [children]
	 */

	/** @type {Props} */
	let { data, children } = $props();
	let user = $derived(data?.user || null);

	onMount(enableTabNavigation);
	const isCollapsed = true;
	let currentPath = $derived(data.pathname);
	let canonical = $derived(canonicalUrl(currentPath));
	let isActive = $derived.by(() => (routeLabel) => {
		if (routeLabel === '/@/about/general' && currentPath.startsWith('/@/about/')) {
			return true;
		}
		if (routeLabel === '/@/dash/links' && currentPath.startsWith('/@/dash/')) {
			return true;
		}
		if (
			routeLabel === '/@/login' &&
			(currentPath === '/@/login' ||
				currentPath === '/@/register' ||
				currentPath === '/@/forgot-password')
		) {
			return true;
		}
		return routeLabel === currentPath;
	});
	let isMobileOnlyActive = $derived.by(() => (routeLabel) => {
		if (routeLabel === '/@/recent' && currentPath === '/@/top') {
			return true;
		}
		return false;
	});
	let routes = $derived([
		{
			title: 'home',
			icon: Home,
			variant: 'ghost',
			label: '/',
			visible: true,
			section: 'actions'
		},
		{
			title: 'recent',
			icon: History,
			variant: 'ghost',
			label: '/@/recent',
			visible: true,
			section: 'actions'
		},
		{
			title: 'top',
			icon: Trophy,
			variant: 'ghost',
			label: '/@/top',
			visible: true,
			mobileVisible: false,
			section: 'actions'
		},
		{
			title: 'updates',
			icon: Cat,
			variant: 'ghost',
			label: '/@/updates',
			visible: true,
			mobileVisible: false,
			section: 'actions'
		},
		user
			? {
					title: 'profile',
					icon: CircleUserRound,
					variant: 'ghost',
					label: '/@/dash/links',
					visible: true,
					section: 'info'
				}
			: {
					title: 'login',
					icon: CircleUserRound,
					variant: 'ghost',
					label: '/@/login',
					visible: true,
					section: 'info'
				},
		{
			title: 'donate',
			icon: HandHeart,
			variant: 'ghost',
			label: 'https://ko-fi.com/freqtion',
			visible: true,
			section: 'info'
		},
		{
			title: 'about',
			icon: Info,
			variant: 'ghost',
			label: '/@/about/general',
			visible: true,
			section: 'info'
		}
	]);

	// Avatar (mirrors the dashboard header pattern, with a session-scoped cache)
	const pocketBaseURL = import.meta.env.VITE_POCKETBASE_URL;
	const spotifyAvatarCache = new SvelteMap();
	let avatarUrl = $state('');
	let avatarLoading = $state(false);
	let avatarRequestId = 0;

	async function loadSpotifyAvatar(currentUser) {
		if (!currentUser?.spotify_id) {
			avatarLoading = false;
			return;
		}
		const cached = spotifyAvatarCache.get(currentUser.id);
		if (cached !== undefined) {
			avatarUrl = cached;
			avatarLoading = false;
			return;
		}
		const reqId = ++avatarRequestId;
		avatarLoading = true;
		try {
			const response = await fetch(
				`/api/avatar/${encodeURIComponent(currentUser.spotify_id)}?seed=${encodeURIComponent(currentUser.id)}`
			);
			if (!response.ok) {
				throw new Error(`Avatar API error: ${response.status}`);
			}
			const data = await response.json();
			avatarUrl = data.avatarUrl || `https://api.dicebear.com/9.x/glass/svg?seed=${currentUser.id}`;
			spotifyAvatarCache.set(currentUser.id, avatarUrl);
		} catch (e) {
			console.warn('[Layout] Failed to fetch avatar:', e);
			avatarUrl = `https://api.dicebear.com/9.x/glass/svg?seed=${currentUser.id}`;
			spotifyAvatarCache.set(currentUser.id, avatarUrl);
		} finally {
			if (reqId === avatarRequestId) {
				avatarLoading = false;
			}
		}
	}

	$effect(() => {
		if (user?.id) {
			loadSpotifyAvatar(user);
		} else {
			avatarRequestId++;
			avatarUrl = '';
			avatarLoading = false;
		}
	});
</script>

<svelte:head>
	{#if canonical}<link rel="canonical" href={canonical} />{/if}
</svelte:head>

<Toaster duration={4000} position="top-center" />
<MaintenanceToast />

<Tooltip.Provider>
	<div class="fixed inset-0 flex flex-col bg-card md:flex-row">
		{#if navigating.to}
			<div
				role="status"
				class="nav-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 bg-primary"
			>
				<span class="sr-only">Loading page</span>
			</div>
		{/if}
		<div
			data-collapsed={isCollapsed}
			class="group z-50 order-last flex w-full shrink-0 flex-col bg-card px-3.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 data-[collapsed=true]:py-0 data-[collapsed=true]:pb-[max(0.5rem,env(safe-area-inset-bottom))] data-[collapsed=true]:pt-1 md:order-first md:h-full md:w-24 md:px-0 md:pb-0 md:pt-0 md:data-[collapsed=true]:py-0"
		>
			<!-- Logo (desktop only) -->
			<a
				class="sptfyin-logo mx-auto my-4 hidden size-16 items-center justify-center md:flex"
				href={resolve('/')}
			>
				<img src={logo} alt="Sptfyin Logo" class="h-full w-full" />
			</a>

			<!-- Navigation -->
			<nav
				class="mx-auto grid w-full max-w-[24rem] grid-cols-5 items-center gap-1.5 pb-1 pt-0.5 md:mx-0 md:h-auto md:max-w-none md:grid-cols-none md:justify-items-center md:gap-2 md:px-2 md:py-0
						group-[[data-collapsed=true]]:md:justify-center"
			>
				{#each routes.filter((route) => route.visible) as route (route.label)}
					{@const active = isActive(route.label)}
					{@const mobileFallbackActive = isMobileOnlyActive(route.label)}
					{@const isExternal = !route.label.startsWith('/')}
					<Tooltip.Root openDelay={0}>
						<Tooltip.Trigger>
							{#snippet child({ props })}
								<Button
									{...props}
									href={isExternal ? route.label : resolve(route.label)}
									data-sveltekit-preload-code={route.section === 'actions' ? 'viewport' : undefined}
									target={isExternal ? '_blank' : undefined}
									rel={isExternal ? 'noopener noreferrer' : undefined}
									variant={route.variant}
									size="icon"
									class="h-[68px] w-full flex-col items-center justify-center gap-1 rounded-2xl px-0 text-foreground no-underline hover:bg-transparent md:h-20 md:w-20 md:gap-1 md:rounded-md
									{route.mobileVisible === false ? 'hidden md:flex' : 'flex'}
									{active
										? 'inverseShadow md:hover:highlight bg-background/60 md:text-foreground md:hover:bg-primary/90 md:hover:text-background'
										: mobileFallbackActive
											? 'inverseShadow bg-background/60 md:bg-transparent md:shadow-none'
											: route.variant === 'default'
												? 'md:highlightCard bg-transparent md:dark:bg-muted md:dark:text-muted-foreground md:dark:hover:bg-secondary/40'
												: 'bg-transparent'}"
								>
									{#if route.title === 'profile' && user}
										<Avatar class="h-8 w-8">
											{#if avatarLoading}
												<div class="h-full w-full animate-pulse rounded-full bg-muted"></div>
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
									{:else}
										<route.icon class="size-7 md:size-8" aria-hidden="true" />
									{/if}
									<span
										class="inline-block text-[10px] leading-tight no-underline md:text-xs md:leading-4 {active ||
										mobileFallbackActive
											? 'text-foreground'
											: 'text-foreground/75'}">{route.title}</span
									>
								</Button>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content side="right" class="hidden items-center gap-4 md:flex">
							{route.title}
							{#if route.label}
								<span class="ml-auto text-muted-foreground">
									{route.label}
								</span>
							{/if}
						</Tooltip.Content>
					</Tooltip.Root>
				{/each}
			</nav>
		</div>
		<main
			aria-busy={Boolean(navigating.to)}
			class="flex min-h-0 min-w-0 flex-1 flex-col bg-card px-3 pb-1.5 pt-3 selection:bg-primary selection:text-background md:py-4 md:pl-0 md:pr-4"
		>
			<div
				class="app-shell-frame rd-squircle relative min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden rounded-2xl border-2 border-border bg-background/50"
			>
				<div class="flex min-h-full w-full flex-col">
					{@render children?.()}
				</div>
			</div>
		</main>
	</div>
</Tooltip.Provider>

<style>
	.nav-progress {
		transform-origin: left;
		animation: loading 1.3s ease-out both;
	}
	@keyframes loading {
		from {
			transform: scaleX(0.03);
		}
		to {
			transform: scaleX(0.94);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.nav-progress {
			animation: none;
		}
	}
</style>
