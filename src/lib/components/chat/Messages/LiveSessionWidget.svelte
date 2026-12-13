<script lang="ts">
	// props are defined like this:
	export let text = 'placeholder';
	// export let content = '';
</script>

<!-- 
• font-normal: normal font weight.
• w-fit: make the element only as wide as its content.
• px-[0.3125rem]: add 0.3125rem of padding on the left and right. The brackets let you use a custom value.
• me-0.5: add a small margin at the end of the line—right in left-to-right layouts, left in right-to-left layouts -->

<div class="font-normal w-fit px-[0.3125rem] me-0.5 border border-blue-500">{text}</div>
