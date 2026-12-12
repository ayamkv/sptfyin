<script>
	import Check from 'lucide-svelte/icons/check';
	import { Select as SelectPrimitive } from 'bits-ui';
	import { cn } from '$lib/utils.js';
	let {
		class: className = undefined,
		value,
		label = undefined,
		disabled = undefined,
		children: itemChildren,
		...rest
	} = $props();
</script>

<SelectPrimitive.Item
	{value}
	{disabled}
	{label}
	class={cn(
		'relative flex w-full cursor-pointer select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-secondary/80 data-[highlighted]:text-accent-foreground data-[disabled]:opacity-30',
		className
	)}
	{...rest}
>
	{#snippet children({ isSelected })}
		<span class="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
			{#if isSelected}
				<Check class="h-4 w-4" />
			{/if}
		</span>
		{@render itemChildren?.()}
		{#if !itemChildren}
			{label || value}
		{/if}
	{/snippet}
</SelectPrimitive.Item>
