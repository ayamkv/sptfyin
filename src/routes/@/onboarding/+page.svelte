<script>
	import 'iconify-icon';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';

	let { data } = $props();
	let initial = $derived(data.initial || '');
	let username = $state(untrack(() => initial));
	let errorMsg = $state('');
	let saving = $state(false);

	let previewHandle = $derived((username || initial || 'yourname').trim());

	async function save() {
		errorMsg = '';
		saving = true;
		try {
			const res = await fetch('/api/me', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ username })
			});
			if (!res.ok) {
				const text = await res.text();
				errorMsg = text || 'could not update username — please try another one.';
				return;
			}
			document.cookie = 'pb_onboarding=; Max-Age=0; path=/';
			goto(resolve('/@/dash/links'));
		} catch {
			errorMsg = 'network error — please try again.';
		} finally {
			saving = false;
		}
	}

	async function confirm() {
		await save();
	}
</script>

<svelte:head>
	<title>choose username - sptfy.in</title>
</svelte:head>

<div class="mx-auto flex min-h-full w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
	<section
		class="rd-squircle rd-shadow-panel flex flex-col gap-5 rounded-2xl border border-border bg-card p-6"
	>
		<div>
			<div class="ss03 font-jak-display text-sm font-black tracking-tight text-primary">
				sptfy.in
			</div>
			<h1 class="ss03 mt-1 font-jak-display text-2xl font-black tracking-tight text-foreground">
				choose your username
			</h1>
			<p class="mt-1 text-xs text-rd-muted">
				sets your public profile at
				<span
					class="rd-shadow-inset inline-block rounded-md bg-background/50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary"
				>
					sptfy.in/u/{previewHandle}
				</span>
			</p>
		</div>

		<div class="flex flex-col gap-2">
			<label for="onboarding-username" class="text-xs font-semibold text-rd-ink-soft">
				username
			</label>
			<div
				class="inverseShadow has-[input:focus]:rd-shadow-focus flex h-11 items-center rounded-xl border border-border bg-background/30 px-3"
			>
				<span class="mr-1 text-sm font-semibold text-rd-muted">@</span>
				<input
					id="onboarding-username"
					type="text"
					bind:value={username}
					placeholder="yourname"
					minlength="3"
					maxlength="150"
					class="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-rd-muted"
				/>
			</div>
			{#if initial}
				<p class="text-[11px] text-rd-muted">
					prefilled from your sign-in profile: <span class="font-semibold text-rd-ink-soft"
						>@{initial}</span
					>
				</p>
			{/if}
			{#if errorMsg}
				<p role="alert" class="text-xs font-medium text-error">{errorMsg}</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<button
				type="button"
				onclick={save}
				disabled={saving || !username.trim()}
				class="rd-squircle rd-shadow-submit inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-rd-on-accent transition hover:brightness-105 disabled:opacity-50"
			>
				{saving ? 'saving...' : 'save username'}
			</button>
			<button
				type="button"
				onclick={confirm}
				disabled={saving}
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-10 w-full items-center justify-center rounded-xl bg-rd-chip text-xs font-semibold text-foreground transition disabled:opacity-50"
			>
				keep current username
			</button>
		</div>
	</section>
</div>
