<script>
	import { Turnstile } from 'svelte-turnstile';

	let {
		siteKey,
		reset = $bindable(),
		turnstileResponse = $bindable(),
		turnstileStatus = $bindable('pending'),
		visible = $bindable(false)
	} = $props();

	let attempt = $state(0);
	const messages = {
		slow: 'Verification is taking longer than usual. Check your connection or retry.',
		error: 'Verification failed. Check your connection and try again.',
		expired: 'Verification expired. Verify again to shorten your link.'
	};

	function invalidate(status) {
		turnstileResponse = undefined;
		turnstileStatus = status;
	}

	function retryVerification() {
		invalidate('pending');
		attempt += 1;
	}

	$effect(() => {
		if (turnstileStatus !== 'pending') return;
		const timeout = setTimeout(() => invalidate('slow'), 15000);
		return () => clearTimeout(timeout);
	});

	$effect(() => {
		if (turnstileStatus !== 'verified') return;
		const timeout = setTimeout(() => (visible = false), 950);
		return () => clearTimeout(timeout);
	});
</script>

<div class="flex w-full flex-col items-center">
	{#if turnstileStatus !== 'expired' && turnstileStatus !== 'error'}
		{#key attempt}
			<Turnstile
				{siteKey}
				theme="dark"
				appearance="interaction-only"
				retry="never"
				refreshExpired="manual"
				bind:reset
				on:callback={(event) => {
					turnstileResponse = event.detail.token;
					turnstileStatus = 'verified';
				}}
				on:error={() => invalidate('error')}
				on:unsupported={() => invalidate('error')}
				on:expired={() => invalidate('expired')}
				on:timeout={() => invalidate('error')}
			/>
		{/key}
	{/if}
	{#if messages[turnstileStatus]}
		<p role="status" class="max-w-xs px-2 text-center text-xs text-foreground">
			{messages[turnstileStatus]}
		</p>
		<button
			type="button"
			class="min-h-10 px-3 text-sm font-medium text-primary underline"
			onclick={retryVerification}>Retry verification</button
		>
	{/if}
</div>
