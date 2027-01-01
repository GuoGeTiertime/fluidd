<template>
  <nav
    class="tt-nav"
    :aria-label="labels.navigation"
    :inert="blocked ? '' : null"
    :class="{ 'tt-nav-blocked': blocked }"
  >
    <span
      v-if="offline"
      class="tt-logo"
      ><screen-icon :src="logo"
    /></span>
    <router-link
      v-else
      class="tt-logo"
      :to="{ name: 'home' }"
      :title="labels.fluidd"
      :aria-label="labels.fluidd"
    >
      <screen-icon :src="logo" />
    </router-link>
    <div class="tt-tabs">
      <button
        v-for="item in links"
        :key="item.name"
        type="button"
        :aria-current="
          (files
            ? 'file'
            : network
              ? 'network'
              : settings
                ? 'settings'
                : motion
                  ? 'manage'
                  : 'home') === item.name
            ? 'page'
            : undefined
        "
        :disabled="
          (offline && item.name !== 'home' && item.name !== 'network') ||
          (item.name === 'manage' && !motion && !canMaintain)
        "
        @click="$emit(item.name)"
      >
        <screen-icon :src="item.icon" />
        <span>{{ labels[item.name] }}</span>
      </button>
    </div>
  </nav>
</template>

<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import file from './icons/file.svg'
import home from './icons/home_on.svg'
import maintenance from './icons/maint.svg'
import network from './icons/network.svg'
import settings from './icons/settings.svg'
import logo from './icons/tiertime.svg'
import { screenLabels } from './labels'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class ScreenNavigation extends Vue {
  @Prop({ required: true, type: Boolean }) readonly motion!: boolean
  @Prop({ required: true, type: Boolean }) readonly canMaintain!: boolean
  @Prop(Boolean) readonly settings!: boolean
  @Prop(Boolean) readonly files!: boolean
  @Prop(Boolean) readonly network!: boolean
  @Prop(Boolean) readonly blocked!: boolean
  @Prop(Boolean) readonly offline!: boolean
  readonly logo = logo
  readonly links = [
    { name: 'home', icon: home },
    { name: 'file', icon: file },
    { name: 'manage', icon: maintenance },
    { name: 'settings', icon: settings },
    { name: 'network', icon: network }
  ] as const
  get labels() {
    return screenLabels(this.$i18n.locale)
  }
}
</script>

<style scoped lang="scss">
.tt-nav-blocked {
  pointer-events: none;
}
.tt-nav {
  grid-area: nav;
  background: var(--bar);
  min-height: 0;
  display: flex;
  flex-direction: column;
  .tt-logo {
    display: grid;
    place-items: center;
    height: 60px;
    background: var(--bg);
    color: var(--blue);
    .tt-symbol {
      width: 48px;
      height: 48px;
    }
  }
}
.tt-tabs {
  display: grid;
  grid-template-rows: repeat(5, minmax(0, 1fr));
  gap: 8px;
  padding: 8px;
  flex: 1;
  min-height: 0;
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    min-height: 0;
    align-self: center;
    height: 100%;
    max-height: 88px;
    line-height: 1.2;
    font-size: 16px;
    border-radius: 12px;
    border: 2px solid transparent;
    .tt-symbol {
      color: var(--muted);
    }
    &:enabled:hover {
      background: var(--raised);
    }
    &:disabled {
      opacity: 0.5;
    }
    &[aria-current='page'] {
      background: var(--selected);
      border-color: var(--blue);
      color: var(--blue);
      font-weight: 600;
      .tt-symbol {
        color: inherit;
      }
    }
  }
}
.tt-local-panel .tt-nav .tt-tabs button {
  font-weight: 500;
  transform: translateZ(0);
  will-change: transform;
  contain: strict;
}
.tt-portrait .tt-nav {
  .tt-logo {
    display: none;
  }
  .tt-tabs {
    padding: 6px 0;
    gap: 0;
    grid-template-rows: 1fr;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    button {
      font-size: clamp(12px, 3cqw, 18px);
      overflow-wrap: anywhere;
    }
  }
}
@container (max-width:519px) {
  .tt-tabs button .tt-symbol {
    width: 24px;
    height: 24px;
  }
  .tt-portrait .tt-nav .tt-tabs {
    padding: 3px 0;
  }
}
@container (max-width:390px) {
  .tt-portrait .tt-nav .tt-tabs button {
    font-size: 11px;
  }
}
.tt-landscape .tt-nav:lang(en) .tt-tabs button {
  font-size: clamp(11px, 1.29cqw, 14px);
}
.tt-portrait .tt-nav:lang(en) .tt-tabs button {
  font-size: clamp(10px, 2.42cqw, 14px);
}
@media (max-height: 598px) and (orientation: landscape) {
  .tt-phone.tt-landscape .tt-nav {
    .tt-logo {
      display: none;
    }
    .tt-tabs {
      gap: 2px;
      padding: 2px 4px;
      button {
        font-size: 12px;
        gap: 0;
      }
      .tt-symbol {
        width: 20px;
        height: 20px;
      }
    }
  }
}
@media (max-height: 340px) {
  .tt-phone.tt-landscape .tt-nav .tt-tabs button {
    font-size: 11px;
    .tt-symbol {
      width: 16px;
      height: 16px;
    }
  }
}
</style>
