<script>
	import { toast } from 'svelte-sonner';
	import { Download, QrCode } from 'lucide-svelte';

	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Drawer from '$lib/components/ui/drawer/index.js';
	import { downloadQrImage } from '$lib/qr';

	let {
		qrUrl,
		shortIdDisplay,
		triggerClass = '',
		iconWidth = '24',
		imageClass = 'w-[200px] rounded-b-lg shadow-lg',
		skeletonClass = 'absolute left-0 top-0 h-[200px] w-[200px]',
		footerClass = 'flex w-full flex-col items-center justify-center gap-2 align-middle',
		downloadButtonClass = 'button-download-qr align-center mb-1 mt-1 flex w-[200px] flex-row items-center justify-center text-center transition-all',
		closeButtonClass = 'my-1 w-[200px] transition-all'
	} = $props();

	let qrDrawerOpen = $state(false);
	let isQrLoaded = $state(false);
	let qrReady = $derived(isQrLoaded || Boolean(qrUrl?.startsWith('data:')));

	async function downloadQRCode() {
		try {
			await downloadQrImage(qrUrl, `sptfyin_qr_${shortIdDisplay}`);
			toast.success('Download successful! 🥳', {
				description: 'The QR code has been saved to your device.'
			});
		} catch (error) {
			console.error('Download failed', error);
			toast.error('Download failed.');
		}
	}
</script>

<Button
	type="button"
	variant="ghost"
	class={triggerClass}
	disabled={!qrUrl}
	aria-label="open QR code"
	onclick={() => (qrDrawerOpen = true)}
>
	<QrCode style={`width: ${iconWidth}px; height: ${iconWidth}px;`} aria-hidden="true" />
</Button>

<Drawer.Root shouldScaleBackground bind:open={qrDrawerOpen}>
	<Drawer.Content>
		<Drawer.Header>
			<Drawer.Title class="my-2 text-center">QR Code</Drawer.Title>
			<Drawer.Description>
				<div class="align-center flex flex-col items-center text-center">
					<div class="relative inline-block">
						<img
							class={imageClass}
							onload={() => (isQrLoaded = true)}
							src={qrUrl}
							alt="QR Code"
							height="350"
							width="350"
						/>
						{#if !qrReady}
							<Skeleton class={skeletonClass} />
						{/if}
					</div>
				</div>
			</Drawer.Description>
		</Drawer.Header>
		<Drawer.Footer>
			<div class={footerClass}>
				{#if qrReady}
					<Button
						variant="default"
						onclick={(event) => {
							qrDrawerOpen = false;
							event.preventDefault();
							downloadQRCode();
						}}
						class={downloadButtonClass}
					>
						<Download class="mr-2 size-4" aria-hidden="true" />
						<span>Download</span>
					</Button>
				{/if}
				<Button
					type="button"
					variant="secondary"
					onclick={() => (qrDrawerOpen = false)}
					class={closeButtonClass}
				>
					Close
				</Button>
			</div>
		</Drawer.Footer>
	</Drawer.Content>
</Drawer.Root>
