<script>
	import { page } from '$app/state';
	// fetch from https://http.cat/status/ and
</script>

<svelte:head>
	<title>{page.status} - sptfy.in</title>
</svelte:head>

<div
	class="flex min-h-full flex-1 flex-col items-center justify-center px-4 py-8 text-center align-middle"
>
	<h1 class="m-2 font-jak-display text-4xl text-primary">{page.status}</h1>
	<img
		src="https://http.cat/{page.status}"
		alt="Error Cat {page.status}"
		class="m-4 rounded-sm"
		width="600"
		height="400"
	/>
	<p class="whitespace-pre-line text-lg">{page.error?.message || 'Something went wrong.'}</p>
</div>
