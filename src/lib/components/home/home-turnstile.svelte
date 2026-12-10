<script>
	import { Turnstile } from 'svelte-turnstile';

	let {
		siteKey,
		reset = $bindable(),
		turnstileResponse = $bindable(),
		turnstileStatus = $bindable('pending'),
		visible = $bindable(false)
	} = $props();
</script>

<Turnstile
	{siteKey}
	theme="dark"
	appearance="interaction-only"
	retry="auto"
	bind:reset
	on:callback={(event) => {
		turnstileResponse = event.detail.token;
		turnstileStatus = 'verified';
		const verifiedToken = event.detail.token;
		setTimeout(() => {
			if (turnstileStatus === 'verified' && turnstileResponse === verifiedToken) {
				visible = false;
			}
		}, 950);
	}}
	on:error={() => {
		turnstileStatus = 'error';
	}}
	on:expired={() => {
		turnstileStatus = 'expired';
		turnstileResponse = undefined;
	}}
	on:timeout={() => {
		turnstileStatus = 'error';
	}}
/>
