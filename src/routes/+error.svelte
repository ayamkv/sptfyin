<script>
	import 'iconify-icon';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} - sptfy.in</title>
</svelte:head>

<div class="mx-auto flex min-h-full w-full max-w-lg flex-1 flex-col justify-center px-4 py-8">
	<section
		class="rd-squircle rd-shadow-panel flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center sm:p-7"
	>
		<h1 class="ss03 font-jak-display text-5xl font-black tracking-tight text-rd-yellow">
			{page.status}
		</h1>

		<p class="max-w-sm whitespace-pre-line text-sm text-rd-ink-soft">
			{page.error?.message || 'something went wrong.'}
		</p>

		<div class="rd-shadow-inset w-full max-w-sm overflow-hidden rounded-xl bg-background/50 p-1.5">
			<img
				src="https://http.cat/{page.status}"
				alt="HTTP status {page.status} cat"
				class="h-auto w-full max-w-full rounded-lg object-cover"
				width="600"
				height="400"
			/>
		</div>

		<div class="mt-1 flex w-full max-w-sm flex-wrap items-center justify-center gap-2">
			<a
				href="/"
				class="rd-squircle rd-shadow-submit inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-rd-on-accent no-underline transition hover:outline-none hover:brightness-105"
			>
				<iconify-icon icon="lucide:arrow-left" width="14"></iconify-icon>
				<span>back to home</span>
			</a>
			<a
				href="/@/recent"
				class="rd-squircle rd-shadow-raised hover:rd-shadow-inset inline-flex h-10 items-center justify-center rounded-xl bg-rd-chip px-4 text-xs font-semibold text-foreground no-underline transition hover:outline-none"
			>
				recent links
			</a>
		</div>
	</section>
</div>
