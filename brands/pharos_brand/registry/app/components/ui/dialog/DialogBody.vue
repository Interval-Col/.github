<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { cn } from "@/lib/utils"

const props = defineProps<{
  class?: HTMLAttributes["class"]
}>()
</script>

<template>
  <!-- El cuerpo que se desplaza cuando el diálogo no cabe. El -mx-1/px-1 deja aire al anillo de foco. -->
  <div
    data-slot="dialog-body"
    :class="cn('-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1', props.class)"
  >
    <slot />
  </div>
</template>
