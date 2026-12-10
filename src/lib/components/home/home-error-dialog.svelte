<script>
	import * as AlertDialog from '$lib/components/ui/alert-dialog';

	let {
		open = $bindable(false),
		title = '',
		description = '',
		icon = 'fluent-emoji:crying-cat',
		errorMessage = null,
		errorCode = null
	} = $props();

	let structuredEntries = $derived(
		errorMessage && typeof errorMessage === 'object' ? Object.entries(errorMessage) : []
	);
</script>

<AlertDialog.Root bind:open class="transition-all">
	<AlertDialog.Content>
		<AlertDialog.Header>
			<div
				class="align-center m-auto flex min-h-[120px] w-[120px] flex-col justify-center text-center"
			>
				<iconify-icon {icon} class="m-auto block text-center" width="120" alt="emoji"
				></iconify-icon>
			</div>
			<AlertDialog.Title class="text-center">
				{#if structuredEntries.length > 0}
					{#each structuredEntries as [key, value] (key)}
						{value && typeof value === 'object' && value.message ? value.message : title}
					{/each}
				{:else}
					{title}
				{/if}
			</AlertDialog.Title>

			<AlertDialog.Description>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html description}
				{#if structuredEntries.length > 0 || errorCode}
					<p class="mt-2 text-xs text-foreground/60">
						{#each structuredEntries as [key, value] (key)}
							{#if value && typeof value === 'object'}
								{#if value.code}
									<b>error id: </b>{value.code}
									<br />
								{/if}
								{#if value.message}
									<b>error message: </b>{value.message}
									<br />
								{/if}
							{:else if value}
								<b>{key}: </b>{value}
								<br />
							{/if}
						{/each}
						{#if errorCode}
							<span><b>error code: </b>{errorCode}</span>
						{/if}
					</p>
				{/if}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Action class="min-w-full font-semibold" onclick={() => (open = false)}
				>okay, got it</AlertDialog.Action
			>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
