<script>
	import { AreaChart } from 'layerchart';
	import { curveCatmullRom } from 'd3-shape';
	import { scaleTime } from 'd3-scale';

	const { data, secondary } = $props();
</script>

<AreaChart
	{data}
	x="date"
	y="count"
	xScale={scaleTime()}
	yDomain={[0, null]}
	yNice
	axis="x"
	props={{
		area: { curve: curveCatmullRom, class: secondary ? 'fill-secondary/30' : 'fill-primary/30' },
		line: { curve: curveCatmullRom, class: secondary ? 'stroke-secondary' : 'stroke-primary' }
	}}
	tooltip={{ snapToDataX: true }}
/>
