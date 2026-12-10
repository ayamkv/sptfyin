<script>
	import { Input } from '$lib/components/ui/input';
	import * as Select from '$lib/components/ui/select/index.js';

	let {
		variant = 'desktop',
		customizeExpanded = $bindable(false),
		selected = $bindable('sptfy.in'),
		customShortId = $bindable(''),
		domainList = [],
		selectedLabel = 'sptfy.in',
		shortIdDisplay = '****',
		slugInputClass = '',
		isCustomSlugProvided = false,
		sanitizedCustomShortId = '',
		reservedSlug = false,
		slugChecking = false,
		slugCheckError = '',
		slugAvailable = null,
		strings = {},
		updateCustomShortId = () => {}
	} = $props();

	let isMobile = $derived(variant === 'mobile');
	let selectName = $derived(isMobile ? 'mobileDomainSelect' : 'desktopDomainSelect');
	let inputId = $derived(isMobile ? 'short-id-mobile' : 'short-id-desktop-redesign');

	function toggleCustomize() {
		customizeExpanded = !customizeExpanded;
	}
</script>

<div
	role="button"
	tabindex="0"
	onkeydown={(e) => e.key === 'Enter' && toggleCustomize()}
	class={[
		'relative flex w-full items-center justify-between rounded-xl text-left text-foreground',
		isMobile
			? `mobile-home-main-box-customize-btn h-8 text-[0.625rem] ${customizeExpanded ? 'px-0' : 'px-1'}`
			: 'h-9 text-xs'
	]}
>
	{#if !customizeExpanded}
		<button
			type="button"
			onclick={() => (customizeExpanded = true)}
			class="absolute inset-0 z-10 cursor-pointer"
			aria-label="Expand customize options"
		></button>
	{/if}
	<div class="relative flex h-full w-full items-center overflow-hidden">
		<div
			class="absolute inset-0 flex items-center transition-all duration-300 ease-out {customizeExpanded
				? 'pointer-events-none -translate-x-full opacity-0'
				: 'translate-x-0 opacity-100'}"
		>
			<span>customize</span>
			<span class="ml-1 text-rd-muted">(optional)</span>
		</div>
		<div
			class="absolute inset-0 flex items-center gap-2 transition-all duration-300 ease-out {customizeExpanded
				? 'translate-x-0 opacity-100'
				: 'pointer-events-none translate-x-full opacity-0'}"
		>
			<Select.Root type="single" name={selectName} bind:value={selected}>
				<Select.Trigger
					class={isMobile
						? 'h-7 rounded-xl border-secondary/20 bg-rd-chip text-[0.625rem]'
						: 'h-9 w-[10rem] rounded-xl border-secondary/20 bg-rd-chip text-xs'}
				>
					{selectedLabel || 'sptfy.in'}
				</Select.Trigger>
				<Select.Portal>
					<Select.Content>
						<Select.Group>
							<Select.Label>select domain:</Select.Label>
							{#each domainList as domain (domain.value)}
								<Select.Item value={domain.value} label="{domain.label}/" disabled={domain.disabled}
									>{domain.label}</Select.Item
								>
							{/each}
						</Select.Group>
					</Select.Content>
				</Select.Portal>
			</Select.Root>
			<Input
				minlength="4"
				maxlength="80"
				type="text"
				id={inputId}
				placeholder={shortIdDisplay}
				bind:value={customShortId}
				oninput={(e) => updateCustomShortId(e.currentTarget.value)}
				class={[
					isMobile
						? 'h-7 rounded-xl border-secondary/20 bg-rd-chip text-[0.625rem] text-foreground placeholder:text-rd-muted'
						: 'h-9 flex-1 rounded-xl border-secondary/20 bg-rd-chip text-xs text-foreground placeholder:text-rd-muted',
					slugInputClass
				]}
			/>
		</div>
	</div>
	<button
		type="button"
		onclick={toggleCustomize}
		class={[
			'z-20 ml-2 flex shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors',
			isMobile ? 'h-6 w-6' : 'h-8 w-8'
		]}
		aria-label={customizeExpanded ? 'Collapse customize options' : 'Expand customize options'}
	>
		<iconify-icon
			icon="lucide:chevron-down"
			class={[
				'text-foreground transition-transform duration-300',
				isMobile ? 'h-3.5 w-3.5' : 'h-4 w-4',
				customizeExpanded ? 'rotate-180' : ''
			]}
		></iconify-icon>
	</button>
</div>

{#if customizeExpanded && isCustomSlugProvided}
	<p
		class={isMobile
			? 'mobile-home-main-box-slug-status h-3 text-[0.5625rem] leading-none'
			: 'h-4 text-xs leading-none'}
	>
		{#if sanitizedCustomShortId.length < 4}
			<span class="text-error">{strings.SlugMinChars}</span>
		{:else if reservedSlug}
			<span class="text-error">{strings.SlugReserved}</span>
		{:else if slugChecking}
			<span class="text-warning">{strings.SlugChecking}</span>
		{:else if slugCheckError}
			<span class="text-warning">{strings.SlugCheckFailed}</span>
		{:else if slugAvailable === true}
			<span class="text-success">{strings.SlugAvailable}</span>
		{:else if slugAvailable === false}
			<span class="text-error">{strings.SlugTaken}</span>
		{/if}
	</p>
{/if}
